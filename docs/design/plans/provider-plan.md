# 模型供应商模块设计计划书（provider）

> **For agentic workers:** 本文件是设计计划书，只描述设计决策与验收点，不包含任何代码。

**Goal:** 管理 LLM 模型供应商（`model_providers`）的连接信息（类型、端点、API Key、状态），提供供应商 CRUD 与连接测试接口，模型管理页的「供应商管理」入口使用本模块。

**Architecture:** 前后端分离（非单体）。后端 `provider` 模块五件套（路由前缀 `/providers`），`ProviderRepository` 访问 `model_providers` 表；模型模块通过 `models.provider_id` 外键关联本表。前端为 PC Web 的 `/models/providers` 页面（`app/src/pages/model/Providers.tsx`），经 `app/src/services/api/model.ts` 的 `apiModelService` 调用。

**Tech Stack:** Python 3.13 + FastAPI + Pydantic v2 + SQLAlchemy 2.0（async）；前端 React 19 + TypeScript + Vite + React Router v7 + Tailwind CSS v4 + shadcn/ui。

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

- 供应商 CRUD：创建（名称唯一校验、默认状态 `disconnected`）、更新（`name / type / endpoint / api_key / description`）、删除、分页列表、详情。
- 连接测试：`POST /api/v1/providers/{provider_id}/test` —— 当前为模拟实现，成功时将 `status` 置 `connected` 并返回 `{success, message, latency_ms}`；异常时置 `error`。
- 提供 `ProviderRead` Schema（含 `model_count` 字段）给前端。

**不负责：**

- 模型条目管理（model 模块）；实际供应商 SDK 调用（当前 `test_connection` 为 TODO 模拟，后续替换为真实探测）。

## 二、架构设计

### 2.1 总体架构定位

前后端分离（非单体）：后端 `provider` 模块独立提供 `/api/v1/providers` REST API；前端 PC Web 页面位于 `app/src/pages/model/Providers.tsx`（路由 `/models/providers`，从模型管理页「供应商管理」按钮进入）。仅 PC 桌面端，无移动端与小程序端。

### 2.2 后端文件与职责

| 文件 | 职责 |
|---|---|
| `src/modules/provider/model.py` | `ModelProvider` ORM（表 `model_providers`） |
| `src/modules/provider/schema.py` | `ProviderCreate{name, type, endpoint, api_key?, description?}`、`ProviderUpdate{所有字段可选}`、`ProviderRead{id, name, type, status, endpoint, description, model_count=0}`（`model_count` 暂未由 Service 填充，恒为 0，见 README §6 #12） |
| `src/modules/provider/repository.py` | `ProviderRepository`：`get_by_name`、`search_page`（`SEARCH_FIELDS=["name", "type"]`）、继承 `BaseRepository` CRUD |
| `src/modules/provider/service.py` | `ProviderService(db)`：`create_provider`、`get_provider`、`list_providers`、`update_provider`、`delete_provider`、`test_connection` |
| `src/modules/provider/api.py` | 路由前缀 `/providers`，6 个端点，挂 `require_permission` 门禁 |

### 2.3 接口清单与权限

| 方法 | 路径 | 权限码 | 请求 | 响应 `data` | 说明 |
|---|---|---|---|---|---|
| POST | `/api/v1/providers` | `provider:manage` | `ProviderCreate` | `ProviderRead` | 创建供应商；同名 → 40001 |
| GET | `/api/v1/providers` | `provider:list` | query `page, page_size, keyword` | `PageResult<ProviderRead>` | 分页列表（按名称/类型搜索） |
| GET | `/api/v1/providers/{provider_id}` | `provider:list` | — | `ProviderRead` | 供应商详情 |
| PUT | `/api/v1/providers/{provider_id}` | `provider:manage` | `ProviderUpdate` | `ProviderRead` | 更新供应商（仅更新非 None 字段） |
| DELETE | `/api/v1/providers/{provider_id}` | `provider:manage` | — | `message="删除成功"` | 删除供应商（先确认存在） |
| POST | `/api/v1/providers/{provider_id}/test` | `provider:manage` | — | `{success, message, latency_ms}`（`latency_ms` 仅成功分支返回） | 测试连接（当前模拟实现） |

**业务错误码：**

| 业务码 | 文案 | 触发条件 |
|---|---|---|
| 40001 | `供应商 '{name}' 已存在` | 创建时名称重复 |
| 40002 | 供应商不存在 | 详情 / 更新 / 删除 / 测试目标不存在 |

### 2.4 关键流程

**创建供应商：** `get_by_name` 查重（40001）→ 构造 `ModelProvider(status="disconnected")` → `repo.create`。
**更新供应商：** `get_provider`（40002）→ 逐字段非 `None` 覆盖 `name / type / endpoint / api_key / description` → `repo.update`。
**删除供应商：** `get_provider`（40002）→ `repo.delete_by_id`（Core DELETE）。DDL 上 `models.provider_id` 声明了 `ON DELETE CASCADE`，但默认 SQLite 未开启 `PRAGMA foreign_keys=ON` 且 `delete_by_id` 不走 ORM 级联，**当前运行时不会删除关联模型**，会留下 `provider_id` 指向已删除供应商的孤儿 `models` 行（已知缺口，见 README §6 #9）。
**测试连接（模拟）：** 查供应商（40002）→ `status="connected"` 并更新 → 返回 `{"success": True, "message": "连接成功", "latency_ms": 128}`；异常分支置 `error` 并返回 `{"success": False, "message": "连接失败: …"}`（异常分支不含 `latency_ms`）。

### 2.5 前端架构

| 路由 | 页面 | 服务 | 说明 |
|---|---|---|---|
| `/models/providers` | `app/src/pages/model/Providers.tsx` | `app/src/services/api/model.ts`（`getProviders` / `getProvider` / `createProvider` / `updateProvider` / `deleteProvider` / `testProviderConnection`） | 供应商管理：列表 + 添加/编辑弹窗 + 测试连接 + 删除确认 |
| `/models` | `app/src/pages/model/List.tsx` | 同上（`getModels` / `getModel` / `createModel` / `updateModel` / `deleteModel`） | 模型管理页「供应商管理」按钮（无权限码门禁）跳转本页 |

### 2.6 模块依赖

- 上游：`core`（BaseModel、BizException、PageParams、BaseRepository）、`permission.guard.require_permission`。
- 被依赖：`model` 模块（`ProviderRepository.get_by_id` 校验、`LLMModel.provider` 关联、`ProviderRepository` 供创建模型时校验供应商存在）。DDL 上 `models.provider_id` 声明 `ON DELETE CASCADE`（意图删除供应商时级联删除 `models`），但当前默认 SQLite 运行时不生效（`delete_by_id` + 未开外键 PRAGMA，见 §2.4 / README §6 #9）。

## 三、UI 设计（页面设计）

- **静态原型**：`docs/ui/v3_models.html`（模型管理）——顶部操作区含「供应商管理」按钮；供应商列表/弹窗为该原型的延伸页面（`docs/ui/` 未单独出 HTML），以 `app/src/pages/model/Providers.tsx` 为准。
- **页面布局**（`app/src/pages/model/Providers.tsx`，PC Web）：

```
┌──────────────────────────────────────────────────────────────────┐
│ 供应商管理                                        [+ 添加供应商]   │
│ ┌────────────────────────────────────────────────────────────┐   │
│ │ 供应商名称 │ 类型 │ API端点 │ 模型数量 │ 状态 │ 操作          │   │
│ │ OpenAI     │ openai│ https://…│ 5       │ 已连接│ [测试][编辑][删除] │
│ └────────────────────────────────────────────────────────────┘   │
│ 弹窗「添加供应商 / 编辑供应商」：名称 / 类型 / API端点 / API Key / 描述 │
└──────────────────────────────────────────────────────────────────┘
```

- **组件与交互**：
  - 顶部：`h1`「供应商管理」+ 右侧「添加供应商」主按钮。
  - 表格列：`供应商名称`、`类型`、`API端点`、`模型数量`（`provider.model_count`）、`状态`（`connected` / `disconnected` / `error` 徽标）、`操作`（测试连接 ▶ 按钮加载时禁用、编辑、删除红色按钮）。
  - 弹窗「添加供应商 / 编辑供应商」：字段——名称（placeholder「如：OpenAI」）、类型（`openai` / `anthropic` / `aliyun` / `azure` / `local` / `custom`）、API 端点（placeholder `https://api.openai.com/v1`）、API Key（placeholder `sk-...`，带显示/隐藏切换）、描述（「可选描述」）；按钮 取消 / 保存。
  - 删除：`AlertDialog`「确认删除」。
  - 测试连接：点击后调用 `POST /providers/{id}/test`，成功/失败给出反馈并刷新状态。
- **权限显隐**：
  - 页面入口：模型管理页「供应商管理」按钮**未绑定权限码**（任何登录用户可见，进入后列表按 `provider:list` 由后端门禁；PRD §6）。
  - 前端当前未在 `Providers.tsx` 包 `<PermGate>`；写操作由后端 `provider:manage` 拦截（403 → `alert('权限不足')`）。`provider:list` 仅可查不可改 —— 按钮级隐藏列为后续对齐 PRD §7.3 的补齐项（见 Review Focus）。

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
        +str api_key
        +str description
        +list~LLMModel~ models
    }
    class LLMModel {
        +int id
        +str name
        +str model_id
        +int provider_id
        +str status
        +bool is_default
    }
    class ProviderService {
        +create_provider(data ProviderCreate) ModelProvider
        +update_provider(provider_id int, data ProviderUpdate) ModelProvider
        +test_connection(provider_id int) dict
    }
    ProviderService ..> ModelProvider : 管理
    ModelProvider "1" -- "0..*" LLMModel : 提供
```

### 4.2 物理模型（ER 模型）

```mermaid
erDiagram
    MODEL_PROVIDERS ||--o{ MODELS : "提供"

    MODEL_PROVIDERS {
        bigint id PK
        varchar name
        varchar type
        varchar status
        varchar endpoint
        text api_key
        varchar description
        datetime created_at
        datetime updated_at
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
```

### 4.3 表结构

#### model_providers

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|---|---|---|---|---|
| id | BIGINT（SQLite 为 INTEGER 变体） | PK，自增 | — | 主键 |
| name | VARCHAR(100) | NOT NULL | — | 供应商名称（服务层判重） |
| type | VARCHAR(50) | NOT NULL | — | 类型：`openai` / `anthropic` / `aliyun` / `azure` / `local` / `custom` |
| status | VARCHAR(50) | NOT NULL | `disconnected` | 连接状态：`connected` / `disconnected` / `error` |
| endpoint | VARCHAR(500) | NOT NULL | — | API 端点地址 |
| api_key | TEXT | NULL | NULL | API 密钥（字段注释：加密存储；当前直接落库） |
| description | VARCHAR(500) | NULL | NULL | 描述 |
| created_at | DATETIME | NOT NULL | now() | 创建时间 |
| updated_at | DATETIME | NOT NULL | now() | 更新时间 |

#### models（本模块关联引用）

字段见 `model-plan.md`；`models.provider_id` NOT NULL，`FK → model_providers.id ON DELETE CASCADE`。

### 4.4 索引与约束

- `model_providers.name`：无数据库唯一索引，由 `ProviderService.create_provider` 服务层查重（40001）。
- `models.provider_id` 外键 DDL 声明 `ON DELETE CASCADE`；**运行时说明**：默认 SQLite 未开启外键约束且删除供应商走 `delete_by_id`，当前不会级联删除其模型（已知缺口，见 README §6 #9）。
- `LLMModel.provider` 关系 `lazy="selectin"`，模型查询自动带出供应商名称。

## 五、Review Focus（验收关注点）

- 创建供应商同名 → 40001「供应商 `'{name}' 已存在`」；新建默认 `status="disconnected"`。
- 更新供应商时 `None` 字段不覆盖原值；`api_key` 可单独更新。
- 查询 / 更新 / 删除 / 测试不存在的供应商 → 40002「供应商不存在」；删除前先校验存在。
- 删除供应商只删 `model_providers` 行；DDL 意图级联删除其下 `models`（`ON DELETE CASCADE`），但默认 SQLite 未开启外键约束且走 `delete_by_id`，当前不级联，会残留孤儿 `models`（已知缺口，见 README §6 #9）。
- 连接测试入参：`POST /providers/{id}/test` 需 `provider:manage`（测试类接口归 `manage`，不设单独权限码）。
- `ProviderRead` 不返回 `api_key`（防泄露）。
- `model_count` 字段：Schema 预留并默认 0，**现状** Service 未计算填充（供应商列表/详情返回 0），属已知待实现项。
- 供应商列表 `keyword` 按 `name` / `type` 模糊搜索，分页默认 `page=1, page_size=10`。
- 前端「供应商管理」按钮未绑定权限码，页面写操作按钮未包 `<PermGate>`，为后续对齐 PRD §7.3 的已知补齐项。
