# 模型模块设计计划书（model）

> **For agentic workers:** 本文件是设计计划书，只描述设计决策与验收点，不包含任何代码。

**Goal:** 管理平台可用的大语言模型（`models`），包括模型 CRUD、供应商归属、默认模型切换、能力标签与定价信息；为 Agent 配置提供可选模型。

**Architecture:** 前后端分离（非单体）。后端 `model` 模块五件套（路由前缀 `/models`），`ModelRepository` 访问 `models` 表，`LLMModel.provider` 关联 `model_providers`；前端为 PC Web 页面：`/models`（列表）、`/models/create`、`/models/:id/edit`、`/models/:id/test`（模型测试），经 `app/src/services/api/model.ts` 调用。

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

- 模型 CRUD：创建（`model_id` 唯一、校验供应商存在、`is_default` 唯一切换）、更新（支持 `status`、价格、默认模型切换等）、删除、分页列表（支持 `provider_id` 筛选与 `keyword` 搜索）、详情。
- 模型能力标签（`capabilities` 存逗号分隔字符串，读写时与 `list[str]` 互转）、上下文长度、定价信息（输入/输出价格 + 币种）。
- 模型测试页（`/models/:id/test`）所用模型数据读取（测试对话请求不存在的后端接口 `/api/v1/chat/stream`，失败后 catch 降级为固定回复，见 README §6 #16）。

**不负责：**

- 供应商管理（provider 模块）；真实模型推理调用（模型测试页请求不存在的后端接口并 catch 降级，无真实推理）。

## 二、架构设计

### 2.1 总体架构定位

前后端分离（非单体）：后端 `model` 模块独立提供 `/api/v1/models` REST API；前端 PC Web 页面为 `app/src/pages/model/List.tsx`、`Create.tsx`、`Test.tsx`、`Providers.tsx`（供应商管理，见 provider-plan.md）。仅 PC 桌面端，无移动端与小程序端。

### 2.2 后端文件与职责

| 文件 | 职责 |
|---|---|
| `src/modules/model/model.py` | `LLMModel` ORM（表 `models`）；`provider` 关系 `lazy="selectin"` |
| `src/modules/model/schema.py` | `ModelCreate{name, model_id, provider_id, capabilities[], context_length=4096, input_price=0, output_price=0, currency="USD", is_default=False, description?}`、`ModelUpdate`（字段可选）、`ModelRead{..., provider_name, capabilities: list[str], ...}` |
| `src/modules/model/repository.py` | `ModelRepository`：`get_by_model_id`、`get_by_provider`、`get_default_model`、`search_page`（`SEARCH_FIELDS=["name", "model_id"]`）、继承 `BaseRepository` CRUD |
| `src/modules/model/service.py` | `ModelService(db)`：`create_model`、`get_model`、`list_models`、`update_model`、`delete_model`、`_to_read` |
| `src/modules/model/api.py` | 路由前缀 `/models`，5 个端点，挂 `require_permission` 门禁 |

**协作依赖：** `src/modules/provider/repository.py:ProviderRepository.get_by_id`（创建模型时校验供应商存在）。

### 2.3 接口清单与权限

| 方法 | 路径 | 权限码 | 请求 | 响应 `data` | 说明 |
|---|---|---|---|---|---|
| POST | `/api/v1/models` | `model:manage` | `ModelCreate` | `ModelRead` | 添加模型；`model_id` 重复 → 41001；供应商不存在 → 41002 |
| GET | `/api/v1/models` | `model:list` | query `page, page_size, keyword, provider_id?` | `PageResult<ModelRead>` | 模型列表（按名称/Model ID 搜索；可按供应商筛选） |
| GET | `/api/v1/models/{model_id}` | `model:list` | — | `ModelRead` | 模型详情；不存在 → 41003 |
| PUT | `/api/v1/models/{model_id}` | `model:manage` | `ModelUpdate` | `ModelRead` | 更新模型；不存在 → 41003 |
| DELETE | `/api/v1/models/{model_id}` | `model:manage` | — | `message="删除成功"` | 删除模型；不存在 → 41003 |

**业务错误码：**

| 业务码 | 文案 | 触发条件 |
|---|---|---|
| 41001 | 模型 `'{model_id}'` 已存在 | 创建时 `model_id` 重复 |
| 41002 | 供应商不存在 | 创建时 `provider_id` 无对应供应商 |
| 41003 | 模型不存在 | 详情 / 更新 / 删除目标不存在 |

### 2.4 关键流程

**创建模型：** `get_by_model_id` 查重（41001）→ `ProviderRepository.get_by_id` 校验供应商（41002）→ 若 `is_default=True`，把当前默认模型 `is_default` 置 False → 构造 `LLMModel`（`capabilities` 以逗号拼接，空列表存 `NULL`）→ `repo.create` → `_to_read`（`provider_name` 取 `model.provider.name`，`capabilities` 拆分为列表）。

**更新模型：** 查模型（41003）→ 逐字段非 `None` 覆盖（`capabilities` 列表 ↔ 逗号字符串）→ 若 `is_default=True` 且当前存在其他默认模型，先取消对方默认 → `repo.update` → `_to_read`。

**列表：** 传 `provider_id` 时走 `get_by_provider` 全量返回（`page=1, page_size=len(items)`）；否则走 `search_page` 分页 + `keyword` 搜索。

**默认模型唯一性：** 由服务层保证同一时间至多一个 `is_default=True`（创建与更新两条路径都会先取消旧的默认）。

### 2.5 前端架构

| 路由 | 页面 | 服务 | 说明 |
|---|---|---|---|
| `/models` | `app/src/pages/model/List.tsx` | `app/src/services/api/model.ts`（`apiModelService.getModels / getModel / createModel / updateModel / deleteModel / getProviders / …`） | 模型管理列表：KPI + 搜索 + 表格 + 确认删除 |
| `/models/create`、`/models/:id/edit` | `app/src/pages/model/Create.tsx` | 同上 | 添加模型 / 编辑模型表单（分区卡片） |
| `/models/:id/test` | `app/src/pages/model/Test.tsx` | 同上（`getModel`） | 模型测试页：单个「与模型对话」卡片（模型信息块 + 消息列表 + 输入区），对话走不存在的 `/api/v1/chat/stream` 并 catch 降级 |
| `/models/providers` | `app/src/pages/model/Providers.tsx` | 同上 | 供应商管理（见 provider-plan.md） |

**按钮门禁（现状）：** `List.tsx` 中「添加模型」与行内「测试 / 编辑 / 删除」均由 `<PermGate code="model:manage">` 包裹；仅「供应商管理」按钮未绑权限码。

### 2.6 模块依赖

- 上游：`provider`（ProviderRepository、`LLMModel.provider` 关系）、`core`（BaseModel、BizException、PageParams、BaseRepository）、`permission.guard.require_permission`。
- 被依赖：`agent` 模块（`agents.model_id` 外键，DDL 声明 `ON DELETE SET NULL`；`AgentRead.model_id`）。**运行时说明**：删除模型走 `BaseRepository.delete_by_id`（Core DELETE）且默认 SQLite 未开启 `PRAGMA foreign_keys=ON`，当前不会自动把 `agents.model_id` 置空（已知缺口，见 README §6 #9）。

## 三、UI 设计（页面设计）

- **静态原型**：`docs/ui/v3_models.html`（模型管理）——KPI 卡片、顶部「供应商管理」「添加模型」按钮、模型表格（名称 / Model ID / 供应商 / 能力 / 上下文长度 / 价格 / 状态 / 操作）。
- **列表页布局**（`app/src/pages/model/List.tsx`，PC Web）：

```
┌────────────────────────────────────────────────────────────────────┐
│ 模型管理                               [供应商管理] [+ 添加模型]    │
│ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐               │
│ │ 总模型数      │ │ 可用模型      │ │ 供应商数      │               │
│ └──────────────┘ └──────────────┘ └──────────────┘               │
│ ┌──────────────────────────────────────────────────────────────┐ │
│ │ [🔍 搜索模型名称...]                                          │ │
│ │ 模型名称 │ Model ID │ 供应商 │ 能力 │ 上下文长度 │ 价格 │ 状态 │ 操作 │
│ │ GPT-4o   │ gpt-4o   │ OpenAI │ …    │ 128K       │ …    │ 可用 │ ▶ ✎ 🗑 │
│ └──────────────────────────────────────────────────────────────┘ │
└────────────────────────────────────────────────────────────────────┘
```

- **页面与组件**：
  - **列表页**：`h1`「模型管理」；右上「供应商管理」（outline，跳 `/models/providers`）与「添加模型」（主按钮，跳 `/models/create`）；KPI 卡片 总模型数 / 可用模型 / 供应商数；搜索框 placeholder「搜索模型名称...」；表格列 模型名称、Model ID、供应商、能力（徽标）、上下文长度、价格(输入/输出)、状态、操作（测试 ▶ / 编辑 / 删除）。删除弹窗 `AlertDialog`「确认删除」。
  - **表单页**（Create / Edit）：顶部返回按钮 + 标题「添加模型 / 编辑模型」+ 取消 / 保存；分区卡片：`基本信息`（供应商下拉 `选择供应商`、显示名称「如：GPT-4o」、Model ID「如：gpt-4o」、描述「模型简介」、设为默认模型）、`能力标签`、`参数配置`（上下文长度「4096」）、`定价信息`（输入/输出价格「0.0000」、币种）。
  - **测试页**（`/models/:id/test`）：标题「模型测试 - {model.name}」+「返回模型列表」按钮；单个 `Card`「与模型对话」，卡片内自上而下为：`模型信息` 边框块（模型ID / 供应商 / 状态 / 上下文长度等）、消息列表、输入框（placeholder「输入您的问题...」）+ 发送按钮（发送中禁用）；对话请求 `POST http://localhost:8080/api/v1/chat/stream`（后端无此路由），失败后 catch 追加固定错误/降级回复；模型不存在时显示「模型不存在」+ 返回按钮。
- **权限显隐**：`model:manage` 控制「添加模型 / 测试 / 编辑 / 删除」按钮显隐（D5，`PermGate`）；`model:list` 控制左侧「模型管理」菜单显示；仅「供应商管理」入口不绑权限码；越权调用后端 → 403 `alert('权限不足')`。

## 四、数据库设计

### 4.1 概念模型（类图）

```mermaid
classDiagram
    class ModelProvider {
        +int id
        +str name
        +str type
        +str status
        +str endpoint
    }
    class LLMModel {
        +int id
        +str name
        +str model_id
        +int provider_id
        +str capabilities
        +int context_length
        +str status
        +decimal input_price
        +decimal output_price
        +str currency
        +bool is_default
        +str description
    }
    class Agent {
        +int id
        +str name
        +int model_id
        +str status
    }
    class ModelService {
        +create_model(data ModelCreate) ModelRead
        +update_model(model_id int, data ModelUpdate) ModelRead
        +list_models(params PageParams, provider_id int) PageResult
        +delete_model(model_id int) None
    }
    ModelService ..> LLMModel : 管理
    ModelProvider "1" -- "0..*" LLMModel : 提供
    LLMModel "0..1" -- "0..*" Agent : 被选用
```

### 4.2 物理模型（ER 模型）

```mermaid
erDiagram
    MODEL_PROVIDERS ||--o{ MODELS : "提供"
    MODELS |o--o{ AGENTS : "被选用"

    MODEL_PROVIDERS {
        bigint id PK
        varchar name
        varchar type
        varchar status
        varchar endpoint
    }
    MODELS {
        bigint id PK
        varchar name
        varchar model_id UK
        bigint provider_id FK
        varchar capabilities
        int context_length
        varchar status
        decimal input_price
        decimal output_price
        varchar currency
        boolean is_default
        text description
        datetime created_at
        datetime updated_at
    }
    AGENTS {
        bigint id PK
        varchar name
        varchar type
        varchar status
        bigint model_id FK
        json config
        varchar version
    }
```

> 图注：本图仅列关键字段，完整字段见 §4.3 字段表及 provider-plan.md / agent-plan.md。

### 4.3 表结构

#### models

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|---|---|---|---|---|
| id | BIGINT（SQLite 为 INTEGER 变体） | PK，自增 | — | 主键 |
| name | VARCHAR(100) | NOT NULL | — | 模型显示名称 |
| model_id | VARCHAR(100) | NOT NULL, UNIQUE | — | 模型标识符，如 `gpt-4o` |
| provider_id | BIGINT | NOT NULL, FK → `model_providers.id` ON DELETE CASCADE | — | 所属供应商 ID |
| capabilities | VARCHAR(500) | NULL | NULL | 能力标签，逗号分隔：`function_call,vision,streaming` |
| context_length | INTEGER | NOT NULL | 4096 | 上下文窗口大小（tokens） |
| status | VARCHAR(50) | NOT NULL | `available` | `available` / `unavailable` / `rate_limited` |
| input_price | NUMERIC(10,6) | NOT NULL | 0 | 输入价格（每 1K tokens） |
| output_price | NUMERIC(10,6) | NOT NULL | 0 | 输出价格（每 1K tokens） |
| currency | VARCHAR(10) | NOT NULL | `USD` | 货币单位 |
| is_default | BOOLEAN | NOT NULL | FALSE | 是否为默认模型（全局至多一个） |
| description | TEXT | NULL | NULL | 模型描述 |
| created_at | DATETIME | NOT NULL | now() | 创建时间 |
| updated_at | DATETIME | NOT NULL | now() | 更新时间 |

#### model_providers（关联引用）

字段见 `provider-plan.md`。

### 4.4 索引与约束

- `models.model_id` 唯一约束；`models.provider_id` 外键 DDL 声明 `ON DELETE CASCADE`。
- `is_default` 无数据库唯一约束，由 `ModelService` 在创建 / 更新时保证唯一。
- `capabilities` 以逗号分隔字符串存储，`ModelRead` 与 `ModelCreate/Update` 使用 `list[str]`。
- `agents.model_id` DDL 声明 `ON DELETE SET NULL`；**运行时说明**：默认 SQLite 未开启外键约束且删除模型走 `delete_by_id`，当前不会级联 / 置空（已知缺口，见 README §6 #9）。

## 五、Review Focus（验收关注点）

- `model_id` 唯一：重复创建 → 41001；`ModelUpdate` 不接受 `model_id` / `provider_id`（不可改归属与标识）。
- 创建时 `provider_id` 不存在 → 41002；更新 / 详情 / 删除不存在模型 → 41003。
- 默认模型唯一：创建或更新 `is_default=True` 时旧默认为 False；同一模型重复设默认幂等。
- `capabilities` 空数组存储为 `NULL`，读取时返回 `[]`；`input_price` / `output_price` 以 `float` 输出。
- 按 `provider_id` 筛选时返回结构仍为 `PageResult`，`page=1, page_size=len(items)`。
- 删除模型只删 `models` 行，不删供应商；DDL 上 `models.provider_id` 为 `ON DELETE CASCADE`（删除供应商时意图级联删模型），但默认 SQLite 未开启外键约束且删除走 `delete_by_id`，当前两类级联均不生效，会残留孤儿 `models` / 旧 `agents.model_id`（已知缺口，见 README §6 #9）。
- `ModelRead.provider_name` 在供应商存在时正确填充；`provider` 关系 `selectin` 避免 N+1。
- 写接口需 `model:manage`，读接口需 `model:list`；仅持 `model:list` 调用写接口 → 403；前端「添加模型 / 测试 / 编辑 / 删除」按钮由 `<PermGate code="model:manage">` 隐藏，「供应商管理」按钮未绑权限码。
- 模型测试页当前请求不存在的后端接口 `/api/v1/chat/stream` 并 catch 降级（无后端推理接口），不作为后端验收项（见 README §6 #16）。
