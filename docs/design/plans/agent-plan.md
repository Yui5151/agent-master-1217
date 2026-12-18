# Agent 模块设计计划书（agent）

> **For agentic workers:** 本文件是设计计划书，只描述设计决策与验收点，不包含任何代码。

**Goal:** 管理智能 Agent（`agents`）及其版本快照（`agent_versions`）：Agent CRUD、启停生命周期、配置（模型 / 提示词 / RAG / 工具 / 高级参数）、语义化版本发布与回滚、运行统计字段；使用户可在 PC 端创建并管理 Agent。

**Architecture:** 前后端分离（非单体）。后端 `agent` 模块五件套（路由前缀 `/agents`），`AgentRepository` 访问 `agents` 表，`AgentVersionRepository` 访问 `agent_versions` 表；`agents.model_id` 外键关联 `models`（`SET NULL`）；前端为 PC Web 页面：`/agents`（列表）、`/agents/create`、`/agents/:id`（详情）、`/agents/:id/edit`、`/agents/:id/test`、`/agents/:id/versions`、`/agents/:id/monitor`，经 `app/src/services/api/agent.ts` 调用。

**Tech Stack:** Python 3.13 + FastAPI + Pydantic v2 + SQLAlchemy 2.0（async）；前端 React 19 + TypeScript + Vite + React Router v7 + Tailwind CSS v4 + shadcn/ui + Lucide。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（§5.1、§6、§7）；`docs/PROJECT_SPEC.md`（V1）

## Global Constraints

- 前后端分离（非单体）；前端 React 生态仅 PC Web，无移动端（鸿蒙 / Android / iOS）、无微信小程序；后端 Python + FastAPI + SQLAlchemy + Pydantic。
- 路由前缀 `/api/v1`；统一响应 `ResponseSchema{code, message, data}`；分页 `PageResult{items, total, page, page_size}`；业务异常 `BizException(code, message)` → HTTP 200 + 业务 code。
- 认证：JWT 放 `Authorization: Bearer <token>`，30 分钟过期；认证失败统一业务码 401。
- 授权：路由声明式 `Depends(require_permission("module:action"))`；D2 匹配语义（精确 / `module:*` / `*:*`）；超管 `is_superuser` 绕过（D3）；越权 403 `权限不足`（D4）；前端无权限隐藏（D5）。
- 数据模型：SQLAlchemy 2.0 类型化 ORM，继承 `BaseModel`（`id` / `created_at` / `updated_at`）。
- 不做：权限缓存、记录级数据权限、审计日志落地、API Key、多租户；智能助手为 V3 占位（D6）。
- 本阶段只产出设计文档，不写代码。

## 一、模块职责与范围

**负责：**

- Agent CRUD：创建（默认 `status="draft"`、`version="v0.1"`）、更新（`name / description / type / model_id / config`）、删除（级联删版本）、分页列表（按 name/description 搜索）、详情。
- 生命周期：`POST /{id}/start`（`status→active`；已 active → 45002）、`POST /{id}/stop`（`status→inactive`；已 inactive → 45003）。启动/停止业务逻辑当前为占位（TODO 加载模型/初始化连接）。
- 版本管理：`POST /{id}/publish`（`v{major}.{minor+1}` 递增、旧版本 `is_current` 清零、以当前 `config` 写快照、主表 `version` 更新、`status→inactive`）；`POST /{id}/rollback`（校验 `version_id` 归属、`config` 与 `version` 还原、`is_current` 切换）。
- 配置结构 `AgentConfigSchema`：`model{modelId, temperature, maxTokens, topP}`、`prompt{systemPrompt, promptTemplateId}`、`rag{enabled, knowledgeBaseIds, ...}`、`tools{enabled, toolIds}`、`advanced{welcomeMessage, suggestedQuestions, ...}`（均为 `dict | None`，JSON 落库）。

**不负责：**

- 真实 Agent 运行时执行 / 推理调用（测试页为前端模拟对话）；对话日志与数据统计（前端 mock 页面，无后端模块）；智能助手（V3 占位，D6）。

## 二、架构设计

### 2.1 总体架构定位

前后端分离（非单体）：后端 `agent` 模块独立提供 `/api/v1/agents` REST API；前端 PC Web 页面位于 `app/src/pages/agent/`（`List / Create / Detail / Test / Versions / Monitor`）。Agent 通过 `model_id` 引用模型、通过 `config` 逻辑引用 Prompt / 知识库 / 工具。仅 PC 桌面端，无移动端与小程序端。

### 2.2 后端文件与职责

| 文件 | 职责 |
|---|---|
| `src/modules/agent/model.py` | `Agent` ORM（表 `agents`，`versions` 关系 `order_by="AgentVersion.id.desc()"`、`cascade="all, delete-orphan"`）；`AgentVersion` ORM（表 `agent_versions`） |
| `src/modules/agent/schema.py` | `AgentConfigSchema{model, prompt, rag, tools, advanced}`、`AgentCreate`、`AgentUpdate`、`AgentRead`、`AgentVersionRead`、`PublishRequest{changelog=""}`、`RollbackRequest{version_id}` |
| `src/modules/agent/repository.py` | `AgentRepository`（`SEARCH_FIELDS=["name", "description"]`、`search_page`）；`AgentVersionRepository`（`get_versions_by_agent` 倒序、`clear_current`） |
| `src/modules/agent/service.py` | `AgentService(db)`：`create_agent`、`get_agent`、`list_agents`、`update_agent`、`delete_agent`、`start_agent`、`stop_agent`、`publish`、`get_versions`、`rollback`、`_next_version`、`_to_read` |
| `src/modules/agent/api.py` | 路由前缀 `/agents`，10 个端点，挂 `require_permission` 门禁 |

**协作依赖：** 外键 `agents.model_id → models.id`（DDL 声明 `ON DELETE SET NULL`，运行时说明见 §2.6）；`config` 内引用 Prompt / 知识库 / 工具无外键。

### 2.3 接口清单与权限

| 方法 | 路径 | 权限码 | 请求 | 响应 `data` | 说明 |
|---|---|---|---|---|---|
| POST | `/api/v1/agents` | `agent:manage` | `AgentCreate` | `AgentRead` | 创建 Agent（`draft` / `v0.1`） |
| GET | `/api/v1/agents` | `agent:list` | query `page, page_size, keyword` | `PageResult<AgentRead>` | Agent 列表（按 name/description 搜索） |
| GET | `/api/v1/agents/{agent_id}` | `agent:list` | — | `AgentRead` | Agent 详情；不存在 → 45001 |
| PUT | `/api/v1/agents/{agent_id}` | `agent:manage` | `AgentUpdate` | `AgentRead` | 更新 Agent |
| DELETE | `/api/v1/agents/{agent_id}` | `agent:manage` | — | `message="删除成功"` | 删除 Agent（级联删版本） |
| POST | `/api/v1/agents/{agent_id}/start` | `agent:manage` | — | `AgentRead` | 启动 Agent（active） |
| POST | `/api/v1/agents/{agent_id}/stop` | `agent:manage` | — | `AgentRead` | 停止 Agent（inactive） |
| POST | `/api/v1/agents/{agent_id}/publish` | `agent:manage` | `PublishRequest{changelog}` | `AgentRead` | 发布版本快照 |
| GET | `/api/v1/agents/{agent_id}/versions` | `agent:list` | — | `AgentVersionRead[]` | 版本列表（id 倒序） |
| POST | `/api/v1/agents/{agent_id}/rollback` | `agent:manage` | `RollbackRequest{version_id}` | `AgentRead` | 回滚到指定版本 |

> 门禁口径（PRD §6，回归用例 `test/test_rbac.py::test_agent_rollback_requires_manage_code`）：`/rollback` 与 `/start`、`/stop`、`/publish` 一样属写操作，挂 `agent:manage`。

**业务错误码：**

| 业务码 | 文案 | 触发条件 |
|---|---|---|
| 45001 | Agent 不存在 | 除创建与版本列表外，所有按 id 操作目标不存在（版本列表 `GET /{id}/versions` 不校验 Agent 存在，返回 `[]`） |
| 45002 | Agent 已在运行中 | `start` 时 `status == "active"` |
| 45003 | Agent 已停止 | `stop` 时 `status == "inactive"` |
| 45004 | 版本不存在 | `rollback` 时 `version_id` 不存在或不属于该 Agent |

### 2.4 关键流程

**创建 Agent：** `Agent(name, description, type, model_id, config=data.config.model_dump() if data.config else None, status="draft", version="v0.1")` → `repo.create` → `_to_read`。

**发布版本：** 查 Agent（45001）→ `_next_version(agent.version)`（`v{major}.{minor}` → `v{major}.{minor+1}`，异常回退 `v1.0`）→ `version_repo.clear_current(agent_id)` → 新建 `AgentVersion(version=new_version, config=agent.config, changelog, is_current=True, published_by, published_at=datetime.now())` → 更新主表 `agent.version = new_version`、`agent.status = "inactive"`（发布后默认停止，需手动启动）。

**回滚：** 查 Agent（45001）→ 查 `version_id` 且 `agent_id` 归属一致（45004）→ `agent.config = target.config`、`agent.version = target.version` → `clear_current` → `target.is_current=True` 更新 → 更新主表。

**启动 / 停止：** 查 Agent（45001）→ 状态前置校验（45002 / 45003）→ 切换 `status` → `repo.update`。

### 2.5 前端架构

| 路由 | 页面 | 服务 | 说明 |
|---|---|---|---|
| `/agents` | `app/src/pages/agent/List.tsx` | `app/src/services/api/agent.ts`（`apiAgentService.getAgents / getAgent / createAgent / updateAgent / deleteAgent / startAgent / stopAgent / publishAgent / getAgentVersions / rollbackAgent`） | 列表：KPI + 搜索 + 表格 + 启停 / 编辑 / 删除 |
| `/agents/create`、`/agents/:id/edit` | `app/src/pages/agent/Create.tsx` | 同上 | 创建/编辑 Agent：基本信息、高级配置、模型配置、知识库配置（RAG）、工具配置 |
| `/agents/:id` | `app/src/pages/agent/Detail.tsx` | 同上（`getAgent` / `getAgentVersions` / `startAgent` / `stopAgent`） | 详情：基本信息 + 模型配置 + 统计卡片 + 版本历史入口 |
| `/agents/:id/test` | `app/src/pages/agent/Test.tsx` | 前端 mock | 「测试: …」对话窗口 + 调试面板 + 参数覆盖（Temperature / Top K / Model） |
| `/agents/:id/versions` | `app/src/pages/agent/Versions.tsx` | 同上（`getAgentVersions` / `rollbackAgent`） | 版本管理：版本列表（版本 / 发布时间 / 发布人 / 状态 / 变更说明 / 操作：回滚） |
| `/agents/:id/monitor` | `app/src/pages/agent/Monitor.tsx` | 前端 mock | Agent 监控：调用量 / 成功率 / 平均延迟 / Token 消耗 + 趋势卡片与错误分布 |

**按钮门禁（现状）：** `List.tsx` 的「新建Agent」、行内启停/编辑/删除均由 `<PermGate code="agent:manage">` 包裹；`agent:list` 控制左侧「Agent管理」菜单。编辑/详情/测试/版本/监控等子页面未单独包 `PermGate`（`Detail.tsx` 的「编辑」「启动/停止」、`Versions.tsx` 的「回滚」等写按钮均未隐藏，越权由后端 403 兜底，见 README §6 #17）。

### 2.6 模块依赖

- 上游：`core`（BaseModel、BizException、PageParams、BaseRepository）、`permission.guard.require_permission`；数据库外键引用 `models`。
- 被依赖：`Model` 删除时 `agents.model_id` 的 DDL 语义为 `ON DELETE SET NULL`；**运行时说明**：删除模型走 `BaseRepository.delete_by_id` 且默认 SQLite 未开启 `PRAGMA foreign_keys=ON`，当前 `model_id` 不会被置空（已知缺口，见 README §6 #9）；`init_data.py` 可写入演示 Agent。

## 三、UI 设计（页面设计）

- **静态原型**：`docs/ui/v2_agents.html`（Agent 管理）——KPI 卡片「Agent总数 / 运行中 / 已停止 / 异常」、右上「创建 Agent」按钮、表格（名称 / 类型 / 状态 / 成功率 / 调用量(7天) / 版本 / 操作）。
- **列表页布局**（`app/src/pages/agent/List.tsx`，PC Web）：

```
┌──────────────────────────────────────────────────────────────────────┐
│ Agent管理                                             [+ 新建Agent]  │
│ 创建和管理智能Agent                                                   │
│ ┌──────────────┐ ┌──────────────┐ ┌──────────────────┐             │
│ │ 总Agent数     │ │ 运行中        │ │ 总执行次数(7天)   │             │
│ └──────────────┘ └──────────────┘ └──────────────────┘             │
│ ┌────────────────────────────────────────────────────────────────┐  │
│ │ Agent列表                      [🔍 搜索Agent...]                │  │
│ │ 名称 │ 类型 │ 状态 │ 成功率 │ 调用量(7天) │ 版本 │ 操作          │  │
│ │ 客服 │ 对话型│ 运行中│ 98.2% │ 1,234      │ v1.2 │ ⏻ ✎ 🗑       │  │
│ └────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
```

- **页面与组件**：
  - **列表页**：`h2`「Agent管理」+ 副标题「创建和管理智能Agent」；KPI 卡片 总Agent数 / 运行中 / 总执行次数(7天)；「Agent列表」卡片 + 搜索框「搜索Agent...」；表格列 名称、类型（对话型/工具型/分析型/创作型/工作流）、状态徽标（运行中/已停止/错误/草稿）、成功率、调用量(7天)、版本、操作（启停切换、编辑、删除）；整行点击进详情；删除 `AlertDialog`「确认删除」。
  - **创建 / 编辑页**：标题「创建 Agent / 编辑 Agent」；分区卡片——`基本信息`（Agent 名称*「例如：智能客服助手」、描述「描述 Agent 的功能和用途」、Agent 类型*）、`高级配置`（开场白「Agent 的第一句话」、对话轮数限制、超时时间(秒)）、`模型配置`（系统提示词「定义 Agent 的角色、任务和约束条件」、Temperature、Max Tokens、Top P）、`知识库配置 (RAG)`（启用知识库检索开关、检索策略、Top K）、`工具配置`（启用工具调用开关）；底部 取消 / 「创建 Agent」（编辑态为「保存修改」）。
  - **详情页**：返回 + Agent 名称 + 状态徽标 + 「编辑」「启动/停止」按钮；KPI 卡片 7日调用量 / 成功率 / 当前版本；`基本信息`、`模型配置`、`版本历史`（入口按钮跳 `/agents/:id/versions`）。
  - **版本页**：标题「版本管理」；「版本列表」表格（版本 / 发布时间 / 发布人 / 状态 / 变更说明 / 操作——回滚）。
  - **测试页**：标题「测试: …」；`对话窗口`（消息列表 + 输入框「输入消息...」+ 发送按钮）、`调试面板`、`参数覆盖`（Temperature / Top K / Model、重置参数）；当前为前端 mock。
  - **监控页**：标题「Agent监控」；KPI 卡片 调用量 / 成功率 / 平均延迟 / Token消耗；图表卡片 调用量趋势 / 成功率趋势 / 延迟分布 / 错误分布（当前为前端 mock 数据）。
- **权限显隐**：`agent:manage` 控制**列表页**「新建Agent / 启停 / 编辑 / 删除」按钮显隐（D5，`PermGate`）；`agent:list` 控制左侧「Agent管理」菜单；`agent:list` 可看列表/详情/版本，`agent:manage` 才能写。子页面写按钮（`Detail.tsx` 编辑/启停、`Versions.tsx` 回滚等）当前未包 `PermGate`，仅靠后端 403 拦截，列为待补齐项（README §6 #17）；故 v2 验收中 operator 全功能可用，viewer 在列表页看不到写按钮，但在子页面仍可见写按钮、点击返回 403。

## 四、数据库设计

### 4.1 概念模型（类图）

```mermaid
classDiagram
    class Agent {
        +int id
        +str name
        +str description
        +str type
        +str status
        +int model_id
        +dict config
        +float success_rate
        +int call_count_7d
        +str version
        +str created_by
        +list~AgentVersion~ versions
    }
    class AgentVersion {
        +int id
        +int agent_id
        +str version
        +dict config
        +str changelog
        +bool is_current
        +str published_by
        +datetime published_at
    }
    class LLMModel {
        +int id
        +str name
        +str model_id
        +str status
    }
    class AgentService {
        +create_agent(data AgentCreate) AgentRead
        +update_agent(agent_id int, data AgentUpdate) AgentRead
        +start_agent(agent_id int) AgentRead
        +stop_agent(agent_id int) AgentRead
        +publish(agent_id int, data PublishRequest) AgentRead
        +rollback(agent_id int, data RollbackRequest) AgentRead
    }
    AgentService ..> Agent : 管理
    LLMModel "0..1" -- "0..*" Agent : 被选用
    Agent "1" *-- "0..*" AgentVersion : 版本
```

### 4.2 物理模型（ER 模型）

```mermaid
erDiagram
    MODELS |o--o{ AGENTS : "被选用"
    AGENTS ||--o{ AGENT_VERSIONS : "版本"

    MODELS {
        bigint id PK
        varchar name
        varchar model_id UK
    }
    AGENTS {
        bigint id PK
        varchar name
        text description
        varchar type
        varchar status
        bigint model_id FK
        json config
        decimal success_rate
        int call_count_7d
        varchar version
        varchar created_by
        datetime created_at
        datetime updated_at
    }
    AGENT_VERSIONS {
        bigint id PK
        bigint agent_id FK
        varchar version
        json config
        varchar changelog
        boolean is_current
        varchar published_by
        datetime published_at
        datetime created_at
        datetime updated_at
    }
```

> 图注：本图仅列关键字段（`MODELS` 仅列部分列），完整字段见 §4.3 字段表及 model-plan.md。

### 4.3 表结构

#### agents

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|---|---|---|---|---|
| id | BIGINT（SQLite 为 INTEGER 变体） | PK，自增 | — | 主键 |
| name | VARCHAR(200) | NOT NULL | — | Agent 名称 |
| description | TEXT | NULL | NULL | 描述 |
| type | VARCHAR(50) | NOT NULL | — | `conversation` / `tool` / `analysis` / `creative` / `workflow` |
| status | VARCHAR(50) | NOT NULL | `draft` | `active` / `inactive` / `error` / `draft` |
| model_id | BIGINT | NULL, FK → `models.id` ON DELETE SET NULL | NULL | 关联模型 ID |
| config | JSON | NULL | NULL | 完整配置：`{model, prompt, rag, tools, advanced}` |
| success_rate | NUMERIC(5,2) | NOT NULL | 0 | 成功率 % |
| call_count_7d | INTEGER | NOT NULL | 0 | 近 7 天调用次数 |
| version | VARCHAR(50) | NOT NULL | `v0.1` | 当前版本号 |
| created_by | VARCHAR(100) | NULL | NULL | 创建者 |
| created_at | DATETIME | NOT NULL | now() | 创建时间 |
| updated_at | DATETIME | NOT NULL | now() | 更新时间 |

#### agent_versions

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|---|---|---|---|---|
| id | BIGINT（SQLite 为 INTEGER 变体） | PK，自增 | — | 主键 |
| agent_id | BIGINT | NOT NULL, FK → `agents.id` ON DELETE CASCADE | — | 所属 Agent ID |
| version | VARCHAR(50) | NOT NULL | — | 版本号 |
| config | JSON | NULL | NULL | 该版本的配置快照 |
| changelog | VARCHAR(500) | NULL | NULL | 变更说明 |
| is_current | BOOLEAN | NOT NULL | FALSE | 是否为当前版本 |
| published_by | VARCHAR(100) | NULL | NULL | 发布者 |
| published_at | DATETIME | NULL | NULL | 发布时间 |
| created_at | DATETIME | NOT NULL | now() | 创建时间 |
| updated_at | DATETIME | NOT NULL | now() | 更新时间 |

#### models（关联引用）

字段见 `model-plan.md`；`agents.model_id` 外键 DDL 声明 `ON DELETE SET NULL`（运行时说明见 §4.4）。

### 4.4 索引与约束

- `agent_versions.agent_id` 外键 DDL 声明 `ON DELETE CASCADE`；`Agent.versions` 关系 `cascade="all, delete-orphan"`、`order_by="AgentVersion.id.desc()"`。`delete_agent` 走 ORM `repo.delete(agent)`，由 ORM 级联删除版本行（不依赖 SQLite 外键 PRAGMA）。
- `is_current` 无数据库唯一约束：由 `publish / rollback` 先 `clear_current(agent_id)` 再置当前版本，保证同一 Agent 至多一个当前版本。
- `model_id` 可空且 DDL 声明 `ON DELETE SET NULL`；**运行时说明**：默认 SQLite 未开启外键约束且删除模型走 `delete_by_id`，当前删除模型不会把 `agents.model_id` 置空（已知缺口，见 README §6 #9）。
- 版本列表按 `id DESC`；`config` 以 JSON 存储，`AgentRead.config` 原样返回 dict。

## 五、Review Focus（验收关注点）

- 发布版本：版本号 `v{major}.{minor+1}` 递增（`v0.1 → v0.2`）；旧版 `is_current` 清零；新快照保存当前 `config`；主表 `version` 同步且 `status` 置 `inactive`（发布后需手动启动）。
- 回滚：`version_id` 不存在或不属于该 Agent → 45004「版本不存在」；回滚后主表 `config` 与 `version` 等于目标版本，且仅目标版本 `is_current=True`。
- 启动 / 停止状态机：`active` 再 start → 45002；`inactive` 再 stop → 45003；`draft` / `error` 可 start 变 `active`、可 stop 变 `inactive`。
- 所有按 id 操作不存在的 Agent → 45001「Agent 不存在」；例外：`GET /agents/{id}/versions` 不校验 Agent 存在，返回空列表 `[]`。
- 权限：`/start`、`/stop`、`/publish`、`/rollback` 及创建/更新/删除均需 `agent:manage`；列表/详情/版本列表需 `agent:list`；`/rollback` 漏挂门禁的回归用例 `test_agent_rollback_requires_manage_code` 必须保持通过。
- 更新接口 `AgentUpdate` 不接受 `status` / `version`（状态走启停、版本走 publish/rollback）；`config` 为 `None` 时不覆盖；`model_id` 为 `None` 时不覆盖（当前实现只更新非 None 字段）。
- 删除 Agent 走 ORM `delete`，由 `cascade="all, delete-orphan"` 删除 `agent_versions`；删除模型走 `delete_by_id` 且默认 SQLite 未开启外键约束，当前 `agents.model_id` 不会被置空（会保留指向已删除模型的旧 id；已知缺口，见 README §6 #9）。
- 前端回滚参数不匹配（已知缺口，见 README §6 #5）：`app/src/services/api/agent.ts:rollbackAgent` 发送 `{ version }`，而后端 `RollbackRequest` 需要 `{ version_id: int }`，回滚请求会校验失败。
- 前端类型枚举不一致（已知待对齐）：创建页下拉值为 `conversational / tool / analytical / creative / workflow`，后端/列表标签约定为 `conversation / tool / analysis / creative / workflow`（`conversational` 与 `analytical` 会导致列表类型标签原样回显）。
- 子页面写按钮（`Detail.tsx` 编辑/启停、`Versions.tsx` 回滚等）未包 `<PermGate>`，viewer 仍可见、由后端 403 拦截（已知缺口，见 README §6 #17）。
- 测试页 / 监控页 / 详情页统计为前端 mock 数据；当前后端无 Agent 推理与监控聚合接口。
