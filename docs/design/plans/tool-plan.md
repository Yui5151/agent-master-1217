# 工具模块设计计划书（tool）

> **For agentic workers:** 本文件是设计计划书，只描述设计决策与验收点，不包含任何代码。

**Goal:** 管理 Agent 可调用的工具（`tools`）：工具注册、更新、删除、启用/禁用、测试，以及 7 日调用量/成功率/延迟等运行统计字段。

**Architecture:** 前后端分离（非单体）。后端 `tool` 模块五件套（路由前缀 `/tools`），`ToolRepository` 访问 `tools` 表；前端为 PC Web 页面：`/tools`（列表）、`/tools/create`（注册工具）、`/tools/:id`（详情 + 参数测试），经 `app/src/services/api/tool.ts` 调用。

**Tech Stack:** Python 3.13 + FastAPI + Pydantic v2 + SQLAlchemy 2.0（async）；前端 React 19 + TypeScript + Vite + React Router v7 + Tailwind CSS v4 + shadcn/ui + Lucide。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（§5.1、§6、§7）；`docs/PROJECT_SPEC.md`（V1）

## Global Constraints

- 前后端分离（非单体）；前端 React 生态仅 PC Web，无移动端（鸿蒙 / Android / iOS）、无微信小程序；后端 Python + FastAPI + SQLAlchemy + Pydantic。
- 路由前缀 `/api/v1`；统一响应 `ResponseSchema{code, message, data}`；分页 `PageResult{items, total, page, page_size}`；业务异常 `BizException(code, message)` → HTTP 200 + 业务 code。
- 认证：JWT 放 `Authorization: Bearer <token>`，30 分钟过期；认证失败统一业务码 401。
- 授权：路由声明式 `Depends(require_permission("module:action"))`；D2 匹配语义（精确 / `module:*` / `*:*`）；超管 `is_superuser` 绕过（D3）；越权 403 `权限不足`（D4）；前端无权限隐藏（D5）。
- 数据模型：SQLAlchemy 2.0 类型化 ORM，继承 `BaseModel`（`id` / `created_at` / `updated_at`）。
- 不做：权限缓存、记录级数据权限、审计日志落地、API Key、多租户。
- 本阶段只产出设计文档，不写代码。

## 一、模块职责与范围

**负责：**

- 工具 CRUD：注册（`name` 唯一、默认 `status="disabled"`）、更新（`name / description / config / function_definition`）、删除、分页列表、详情。
- 启用 / 禁用：`POST /tools/{id}/enable` → `enabled`；`POST /tools/{id}/disable` → `disabled`。
- 工具测试：`POST /tools/{id}/test`（入参 `input: dict`）——当前为模拟实现，返回 `ToolTestResponse{success, output, error, latency_ms}`。
- 工具配置（`config` JSON，因类型而异）与 OpenAI Function Calling 定义（`function_definition` JSON：`name / description / parameters`）。

**不负责：**

- 真实 HTTP API / 自定义函数执行（测试逻辑为 TODO 模拟）；工具的真实调用计量统计（`call_count_7d / success_rate / avg_latency` 字段由后续执行链回填）。

## 二、架构设计

### 2.1 总体架构定位

前后端分离（非单体）：后端 `tool` 模块独立提供 `/api/v1/tools` REST API；前端 PC Web 页面位于 `app/src/pages/tool/List.tsx`、`Create.tsx`、`Detail.tsx`。仅 PC 桌面端，无移动端与小程序端。

### 2.2 后端文件与职责

| 文件 | 职责 |
|---|---|
| `src/modules/tool/model.py` | `Tool` ORM（表 `tools`） |
| `src/modules/tool/schema.py` | `FunctionDefinitionSchema{name, description, parameters}`、`ToolCreate{name, description?, type, config?, function_definition?}`、`ToolUpdate`（字段可选）、`ToolRead`、`ToolTestRequest{input}`、`ToolTestResponse{success, output?, error?, latency_ms}` |
| `src/modules/tool/repository.py` | `ToolRepository`：`get_by_name`、`search_page`（`SEARCH_FIELDS=["name", "description"]`）、继承 `BaseRepository` CRUD |
| `src/modules/tool/service.py` | `ToolService(db)`：`create_tool`、`get_tool`、`list_tools`、`update_tool`、`delete_tool`、`enable_tool`、`disable_tool`、`test_tool`、`_to_read` |
| `src/modules/tool/api.py` | 路由前缀 `/tools`，8 个端点，挂 `require_permission` 门禁 |

### 2.3 接口清单与权限

| 方法 | 路径 | 权限码 | 请求 | 响应 `data` | 说明 |
|---|---|---|---|---|---|
| POST | `/api/v1/tools` | `tool:manage` | `ToolCreate` | `ToolRead` | 注册工具；重名 → 44001；默认 `disabled` |
| GET | `/api/v1/tools` | `tool:list` | query `page, page_size, keyword` | `PageResult<ToolRead>` | 工具列表（按 name/description 搜索） |
| GET | `/api/v1/tools/{tool_id}` | `tool:list` | — | `ToolRead` | 工具详情 |
| PUT | `/api/v1/tools/{tool_id}` | `tool:manage` | `ToolUpdate` | `ToolRead` | 更新工具 |
| DELETE | `/api/v1/tools/{tool_id}` | `tool:manage` | — | `message="删除成功"` | 删除工具 |
| POST | `/api/v1/tools/{tool_id}/enable` | `tool:manage` | — | `ToolRead` | 启用工具 |
| POST | `/api/v1/tools/{tool_id}/disable` | `tool:manage` | — | `ToolRead` | 禁用工具 |
| POST | `/api/v1/tools/{tool_id}/test` | `tool:manage` | `ToolTestRequest{input}` | `ToolTestResponse` | 测试工具（当前模拟实现） |

**业务错误码：**

| 业务码 | 文案 | 触发条件 |
|---|---|---|
| 44001 | `工具 '{name}' 已存在` | 注册时名称重复 |
| 44002 | 工具不存在 | 详情 / 更新 / 删除 / 启用 / 禁用 / 测试目标不存在 |

### 2.4 关键流程

**注册工具：** `get_by_name` 查重（44001）→ 构造 `Tool(status="disabled", function_definition=data.function_definition.model_dump() if ... else None)` → `repo.create` → `_to_read`（`success_rate` 转 `float`）。

**更新工具：** 查工具（44002）→ 非 `None` 字段覆盖 `name / description / config / function_definition` → `repo.update`。

**启用 / 禁用：** 查工具（44002）→ 状态置 `enabled` / `disabled` → `repo.update` → 返回 `ToolRead`。

**测试工具（模拟）：** 查工具（44002）→ 计时 → TODO：按 `tool.type` 分派（`http_api` / `custom_function` 尚未实现）→ 返回 `success=True, output={"message": "测试成功", "input": data.input}, latency_ms`；异常返回 `success=False, error=str(e)`。

**工具类型枚举（后端约定）：** `builtin`（内置工具）/ `http_api`（HTTP API）/ `custom_function`（自定义函数）。

### 2.5 前端架构

| 路由 | 页面 | 服务 | 说明 |
|---|---|---|---|
| `/tools` | `app/src/pages/tool/List.tsx` | `app/src/services/api/tool.ts`（`apiToolService.getTools / getTool / createTool / updateTool / deleteTool / enableTool / disableTool / testTool`） | 工具列表：KPI + 搜索 + 表格 + 启停/删除 |
| `/tools/create` | `app/src/pages/tool/Create.tsx` | 同上（`createTool`） | 注册工具表单（基本信息 / HTTP API 配置 / 参数定义） |
| `/tools/:id` | `app/src/pages/tool/Detail.tsx` | 同上（`getTool` / `testTool`） | 工具详情：统计卡片 + 基本信息 + Function Definition + 配置信息 + 参数输入（JSON）+ 测试结果 |

**按钮门禁（现状）：** `List.tsx` 的「创建工具」（`tool:manage`）与行内操作（启停、编辑、删除，`tool:manage`）外包 `<PermGate code="tool:manage">`；`tool:list` 控制左侧「工具管理」菜单。详情页「测试」按钮未包 `PermGate`（属写操作，后端需 `tool:manage`，见 README §6 #17）。

**已知路由缺口：** `App.tsx` 未注册 `/tools/:id/edit` 路由（`List.tsx` / `Detail.tsx` 的编辑按钮会落入 `*` 兜底页「页面开发中...」），且 `Create.tsx` 仅调用 `createTool` 无编辑分支。

### 2.6 模块依赖

- 上游：`core`（BaseModel、BizException、PageParams、BaseRepository）、`permission.guard.require_permission`。
- 被依赖：`agent` 配置 `config.tools`（`toolIds`）逻辑引用工具（无外键）。

## 三、UI 设计（页面设计）

- **静态原型**：`docs/ui/v6_tools.html`（工具管理）——KPI 卡片、筛选栏（全部类型：内置工具 / HTTP API / 自定义函数；全部状态）、「注册工具」按钮、工具表格（名称 / 类型 / 状态 / 调用量(7天) / 成功率 / 平均延迟 / 关联Agent数 / 操作）。
- **列表页布局**（`app/src/pages/tool/List.tsx`，PC Web）：

```
┌──────────────────────────────────────────────────────────────────────┐
│ 工具管理                                              [+ 创建工具]    │
│ 管理Agent可用的工具和函数                                             │
│ ┌──────────────┐ ┌──────────────┐ ┌────────────────┐ ┌────────────┐ │
│ │ 工具总数      │ │ 启用工具      │ │ 总调用次数(7天) │ │ 平均成功率  │ │
│ └──────────────┘ └──────────────┘ └────────────────┘ └────────────┘ │
│ ┌────────────────────────────────────────────────────────────────┐  │
│ │ [🔍 搜索工具名称...]                                            │  │
│ │ 工具名称 │ 类型 │ 调用次数(7天) │ 成功率 │ 平均延迟 │ 状态 │ 操作 │  │
│ │ 天气查询 │HTTP API│ 1,234       │ 98.5%  │ 120ms   │ 启用 │ ⏻ ✎ 🗑│  │
│ └────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
```

- **页面与组件**：
  - **列表页**：`h1`「工具管理」+ 副标题「管理Agent可用的工具和函数」；KPI 卡片 工具总数 / 启用工具 / 总调用次数(7天) / 平均成功率；搜索框「搜索工具名称...」；表格列 工具名称、类型（`Badge outline`：`builtin`→内置、`http_api`→HTTP API、`custom_function`→自定义函数）、调用次数(7天)、成功率、平均延迟、状态（启用/停用徽标）、操作（启停切换 ⏻、编辑 ✎、删除 🗑）；删除 `AlertDialog`「确认删除」。
  - **注册页**：标题「注册工具」；分区卡片——`基本信息`（工具名称*「例如：天气查询」、工具描述*「描述工具的功能和用途」、工具类型*：HTTP API / 自定义函数 / 数据库）、`HTTP API 配置`（方法 GET/POST/PUT/DELETE、请求 URL*「https://api.example.com/endpoint」、超时(毫秒)、请求头键值增删）、`参数定义`（参数名 / 类型 string/number/boolean/object/array / 必填/可选 / 描述，添加参数）；底部 取消 / 创建工具。
  - **详情页**（`/tools/:id`）：返回 + 工具名称 + 状态/类型徽标 + 「编辑」按钮；KPI 卡片 7日调用量 / 成功率 / 平均延迟；`基本信息`、`Function Definition`（JSON 展示）、`配置信息`；右侧/下方 `参数输入 (JSON)`（textarea placeholder `{"param1": "value1"}` + 测试按钮）+ 测试结果卡片（成功/失败 Badge + 输出）。
- **权限显隐**：`tool:manage` 控制「注册工具 / 启停 / 编辑 / 删除」按钮显隐（D5，`PermGate`）；`tool:list` 控制左侧「工具管理」菜单；详情页与测试入口仅需 `tool:list` 只读，测试动作需 `tool:manage`。
- **原型与实现的差异（如实记录）**：`v6_tools.html` 含按类型/状态筛选栏、关联 Agent 数、平均延迟等列；当前 `List.tsx` 未提供类型/状态筛选与关联 Agent 数列（后端 `ToolRead` 亦无 `related_agent_count`）。列表页主按钮文案为「创建工具」（原型为「注册工具」），注册页标题为「注册工具」。注册页类型下拉选项值为 `api / function / database`，与后端枚举 `builtin / http_api / custom_function` 不一致（见 Review Focus）。

## 四、数据库设计

### 4.1 概念模型（类图）

```mermaid
classDiagram
    class Tool {
        +int id
        +str name
        +str description
        +str type
        +str status
        +dict config
        +dict function_definition
        +int call_count_7d
        +float success_rate
        +int avg_latency
        +str created_by
    }
    class Agent {
        +int id
        +str name
        +dict config
        +str status
    }
    class ToolService {
        +create_tool(data ToolCreate) ToolRead
        +update_tool(tool_id int, data ToolUpdate) ToolRead
        +enable_tool(tool_id int) ToolRead
        +disable_tool(tool_id int) ToolRead
        +test_tool(tool_id int, data ToolTestRequest) ToolTestResponse
    }
    ToolService ..> Tool : 管理
    Tool "0..*" .. "0..*" Agent : 逻辑引用（agents.config.tools.toolIds）
```

### 4.2 物理模型（ER 模型）

```mermaid
erDiagram
    TOOLS {
        bigint id PK
        varchar name UK
        text description
        varchar type
        varchar status
        json config
        json function_definition
        int call_count_7d
        decimal success_rate
        int avg_latency
        varchar created_by
        datetime created_at
        datetime updated_at
    }
    AGENTS {
        bigint id PK
        varchar name
        json config
    }
    AGENTS }o..o{ TOOLS : "逻辑引用（无外键）"
```

### 4.3 表结构

#### tools

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|---|---|---|---|---|
| id | BIGINT（SQLite 为 INTEGER 变体） | PK，自增 | — | 主键 |
| name | VARCHAR(200) | NOT NULL, UNIQUE | — | 工具名称 |
| description | TEXT | NULL | NULL | 工具描述 |
| type | VARCHAR(50) | NOT NULL | — | `builtin` / `http_api` / `custom_function` |
| status | VARCHAR(50) | NOT NULL | `disabled` | `enabled` / `disabled` / `error` |
| config | JSON | NULL | NULL | 工具配置（因类型而异；HTTP API 含 method / url / timeout / headers 等） |
| function_definition | JSON | NULL | NULL | Function Calling 定义（OpenAI 格式：`name / description / parameters`） |
| call_count_7d | INTEGER | NOT NULL | 0 | 近 7 天调用次数 |
| success_rate | NUMERIC(5,2) | NOT NULL | 0 | 成功率 % |
| avg_latency | INTEGER | NOT NULL | 0 | 平均延迟 ms |
| created_by | VARCHAR(100) | NULL | NULL | 创建者 |
| created_at | DATETIME | NOT NULL | now() | 创建时间 |
| updated_at | DATETIME | NOT NULL | now() | 更新时间 |

### 4.4 索引与约束

- `tools.name` 唯一约束 + 服务层 `get_by_name` 查重（44001）。
- `tools` 无外键；与 Agent 的关联经 `agents.config` JSON 逻辑引用。
- `success_rate` 使用 `Numeric(5,2)`，服务层 `_to_read` 转 `float` 输出。

## 五、Review Focus（验收关注点）

- 名称唯一：注册重名 → 44001「工具 `'{name}' 已存在`」；注册默认 `status="disabled"`。
- 不存在工具的任何操作（详情 / 更新 / 删除 / 启用 / 禁用 / 测试）→ 44002「工具不存在」。
- 启用 / 禁用幂等：已启用再启用应成功（不报错）；状态切换后立即反映在 `ToolRead.status`。
- 测试工具入参为 `{input: dict}`；当前返回 `success=True, output={"message": "测试成功", "input": …}`，`latency_ms` 为耗时；不存在工具 → 44002。
- `ToolUpdate` 不接受 `type` / `status`（类型不可改，状态走 enable/disable）；`function_definition` 为 `None` 时不覆盖。
- 权限：写操作与测试需 `tool:manage`，列表/详情需 `tool:list`；仅持 `tool:list` 调用写接口 → 403；列表页写按钮由 `<PermGate code="tool:manage">` 隐藏。
- 前端类型枚举不一致（已知待对齐）：创建页下拉值为 `api / function / database`，后端与列表标签约定为 `builtin / http_api / custom_function`；未对齐会导致列表类型标签原样回显。
- 前端 `/tools/:id/edit` 路由缺失（已知待补齐）：编辑按钮落入 `*` 兜底页；`Create.tsx` 无编辑分支。
- 原型 `v6_tools.html` 的类型/状态筛选、关联 Agent 数、平均延迟排序未在列表页实现（关联 Agent 数无后端字段）。
