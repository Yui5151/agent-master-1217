# 辰光 Agent 平台 · 模块设计计划书总览

> 依据文档：`docs/prd/PROJECT_SPEC_V2.md`（V2.1，RBAC 访问控制）、`docs/PROJECT_SPEC.md`（V1 平台总览）、`docs/design/ui/ChenguangAgentDesign.md`
> 目录：`docs/design/plans/`　命名规范：`[模块名称]-plan.md`
> 性质：设计计划书（**只含文档，不写任何代码**）
> 文档版本：v1.0　日期：2026-12-17　对应 PRD：`docs/prd/PROJECT_SPEC_V2.md`（V2.1）

---

## 1. 模块清单

| 计划书 | 模块 | 后端目录 | 核心数据表 | 主要权限码 |
|---|---|---|---|---|
| [auth-plan.md](auth-plan.md) | 认证 | `src/modules/auth` | 读/更新 `users` | 公开 / 仅登录 |
| [captcha-plan.md](captcha-plan.md) | 验证码 | `src/modules/captcha` | 无（Redis `captcha:{uuid}`） | 公开 |
| [user-plan.md](user-plan.md) | 用户 | `src/modules/user` | `users`、`user_roles` | `user:list/create/update/delete`、`role:assign` |
| [role-plan.md](role-plan.md) | 角色 | `src/modules/role` | `roles`、`user_roles`、`role_permissions` | `role:list/create/update/delete/assign` |
| [permission-plan.md](permission-plan.md) | 权限 | `src/modules/permission` | `permissions`、`role_permissions` | `permission:list/manage` |
| [provider-plan.md](provider-plan.md) | 模型供应商 | `src/modules/provider` | `model_providers` | `provider:list/manage` |
| [model-plan.md](model-plan.md) | 模型 | `src/modules/model` | `models` | `model:list/manage` |
| [prompt-plan.md](prompt-plan.md) | Prompt | `src/modules/prompt` | `prompts`、`prompt_versions` | `prompt:list/manage` |
| [knowledge-plan.md](knowledge-plan.md) | 知识库 | `src/modules/knowledge` | `knowledge_bases`、`documents`、`segments` | `knowledge:list/manage` |
| [tool-plan.md](tool-plan.md) | 工具 | `src/modules/tool` | `tools` | `tool:list/manage` |
| [agent-plan.md](agent-plan.md) | Agent | `src/modules/agent` | `agents`、`agent_versions` | `agent:list/manage` |

> 说明：`工作台`（`docs/ui/v1_dashboard.html`）、`对话日志`（v7）、`数据统计`（v8）为 V1 前端原型 / mock 页面，无独立后端模块，也不在 PRD V2 范围，故不单独成册，仅在本文 §4 原型总表中登记。

---

## 2. 总体架构设计（已确定方案）

### 2.1 架构选型

- **前后端分离，非单体应用**：前端独立 SPA 工程（`app/`），后端独立 API 服务（`src/` + `uvicorn`），通过 HTTP JSON 通信。
- **前端**：React 生态，**仅 PC Web**；不做移动端（鸿蒙 / Android / iOS）、不做微信小程序。
- **后端**：Python 3.13 + FastAPI + SQLAlchemy 2.0（async）+ Pydantic v2。

### 2.2 架构图

```mermaid
flowchart LR
    subgraph Browser["浏览器（PC Web）"]
        UI["React 19 SPA<br/>TypeScript + Vite<br/>React Router v7<br/>Tailwind CSS v4 + shadcn/ui"]
    end
    subgraph Backend["FastAPI 后端 :8080"]
        API["/api/v1 路由层<br/>api.py（声明式 require_permission）"]
        SVC["service.py 业务层"]
        REPO["repository.py 数据访问层"]
        AUTH["core/deps.py · get_current_user<br/>utils/jwt_utils.py · password_utils.py"]
        GUARD["permission/guard.py<br/>require_permission / permission_granted"]
    end
    DB[("SQLite / MySQL<br/>SQLAlchemy async")]
    REDIS[("Redis / fakeredis<br/>验证码")]
    MINIO[("MinIO<br/>知识库文档对象存储")]

    UI -->|"HTTP JSON · Authorization: Bearer JWT"| API
    API --> AUTH
    API --> GUARD
    API --> SVC --> REPO --> DB
    SVC --> REDIS
    SVC --> MINIO
```

### 2.3 技术栈与工程结构

| 层 | 技术 | 位置 |
|---|---|---|
| 前端框架 | React 19 + TypeScript（strict）+ Vite | `app/` |
| 路由 | React Router v7 | `app/src/App.tsx` |
| 样式 / 组件 | Tailwind CSS v4 + shadcn/ui（Radix）+ Lucide 图标 | `app/src/components/ui/` |
| 前端服务层 | `app/src/services/api/*.ts`（`apiClient` fetch 封装，自动解包 `data`） | `app/src/services/` |
| 前端权限 | `permission.ts`（`matchPermission` / `hasPermission` / `loadPermissions` / `resetPermissions` / `usePermissions`）+ `PermGate.tsx` | `app/src/services/`、`app/src/components/` |
| 后端框架 | FastAPI，全部路由挂 `/api/v1` | `src/main.py`、`src/modules/*/api.py` |
| ORM | SQLAlchemy 2.0 async；基类 `BaseModel`（`id` / `created_at` / `updated_at`） | `src/core/base_model.py` |
| 校验 | Pydantic v2（`schema.py`） | `src/modules/*/schema.py` |
| 认证 | JWT HS256，30 分钟；`oauth2_scheme` | `src/utils/jwt_utils.py`、`src/core/deps.py` |
| 存储 | 开发 SQLite（`sqlite+aiosqlite:///./chenguang.db`），可选 MySQL；Redis / fakeredis；MinIO | `src/infra/` |
| 迁移 | Alembic | `alembic/` |

### 2.4 后端统一约定

- 每个模块五件套：`model.py`（ORM）→ `schema.py`（Pydantic）→ `repository.py`（CRUD + `get_page`）→ `service.py`（业务）→ `api.py`（路由、权限门禁）；`auth` / `captcha` 无独立表，仅 `schema.py` / `service.py` / `api.py`。
- 响应包络：`ResponseSchema{code, message, data}`；分页 `PageResult{items, total, page, page_size}`（入参 `PageParams{page, page_size, keyword}`）。
- 业务异常：`BizException(code, message)` → HTTP 200 + `{code, message}`；认证失败统一业务码 `401`；越权 `403` 文案 `权限不足`。

### 2.5 RBAC 决策（PRD V2 三）

| 决策 | 内容 |
|---|---|
| D1 | 路由声明式门禁：`Depends(require_permission("module:action"))` |
| D2 | 匹配语义：精确 `a:b` / 模块通配 `a:*` / 全量 `*:*` 三者任一命中即放行（后端 `permission_granted` 与前端 `matchPermission` 逐条一致） |
| D3 | `is_superuser=True` 绕过所有权限校验；`/auth/permissions` 返回 `["*:*"]` |
| D4 | 越权统一 `BizException(403, "权限不足")` |
| D5 | 前端无权限隐藏（`<PermGate>` / `hasPermission`），不置灰 |
| D6 | 智能助手：V3 单独立项（PRD §九占位，本期不含设计） |

公开接口（无需登录）：`GET/POST /api/v1/captcha`、`POST /api/v1/auth/login`、`GET /health`；仅需登录：`GET /api/v1/users/me`、`GET /api/v1/auth/permissions`。

### 2.6 前端权限运行时

1. 登录成功 → `authService.login` → 存 `access_token` → `void loadPermissions()` 拉取 `GET /auth/permissions`（内存保存，V2 不做缓存）。
2. 菜单 / 按钮：`hasPermission(code)` 或 `<PermGate code="...">`；加载完成前 fail-closed 隐藏。
3. 401（HTTP 或业务码）→ 清 token → `/login`；403（业务码）→ `alert('权限不足')`，不跳登录。
4. 登出 → `resetPermissions()`。

---

## 3. 数据库设计总览

### 3.1 公共字段（BaseModel）

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|---|---|---|---|---|
| id | BIGINT（SQLite 下取 Integer 变体） | PK，自增 | — | 主键 |
| created_at | DATETIME | NOT NULL | now() | 创建时间 |
| updated_at | DATETIME | NOT NULL | now() | 更新时间 |

> SQLite 下 `id` 使用 `Integer` 变体（`BigInteger().with_variant(Integer, "sqlite")`），以支持自增主键。

### 3.2 全局概念模型（类图）

```mermaid
classDiagram
    class User {
        +int id
        +str username
        +str email
        +str hashed_password
        +bool is_active
        +bool is_superuser
        +datetime last_login
        +list~Role~ roles
    }
    class Role {
        +int id
        +str code
        +str name
        +str description
        +list~Permission~ permissions
    }
    class Permission {
        +int id
        +str code
        +str name
        +str description
    }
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
        +str status
        +bool is_default
    }
    class Prompt {
        +int id
        +str name
        +str category
        +str version
        +str status
    }
    class PromptVersion {
        +int id
        +int prompt_id
        +str version
        +bool is_current
    }
    class KnowledgeBase {
        +int id
        +str name
        +str status
        +int document_count
        +int segment_count
    }
    class Document {
        +int id
        +int knowledge_base_id
        +str file_name
        +str status
    }
    class Segment {
        +int id
        +int knowledge_base_id
        +int document_id
        +int position
        +str content
    }
    class Tool {
        +int id
        +str name
        +str type
        +str status
    }
    class Agent {
        +int id
        +str name
        +str type
        +str status
        +int model_id
        +str version
    }
    class AgentVersion {
        +int id
        +int agent_id
        +str version
        +bool is_current
    }

    User "0..*" -- "0..*" Role : user_roles
    Role "0..*" -- "0..*" Permission : role_permissions
    ModelProvider "1" -- "0..*" LLMModel : 提供
    LLMModel "0..1" -- "0..*" Agent : 被选用
    Prompt "1" *-- "0..*" PromptVersion : 版本
    KnowledgeBase "1" *-- "0..*" Document : 包含
    KnowledgeBase "1" *-- "0..*" Segment : 包含
    Document "1" *-- "0..*" Segment : 切分
    Agent "1" *-- "0..*" AgentVersion : 版本
```

### 3.3 全局物理模型（ER 模型）

```mermaid
erDiagram
    USERS ||--o{ USER_ROLES : "拥有"
    ROLES ||--o{ USER_ROLES : "被分配"
    ROLES ||--o{ ROLE_PERMISSIONS : "包含"
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : "被包含"
    MODEL_PROVIDERS ||--o{ MODELS : "提供"
    MODELS |o--o{ AGENTS : "被选用"
    PROMPTS ||--o{ PROMPT_VERSIONS : "版本"
    KNOWLEDGE_BASES ||--o{ DOCUMENTS : "包含"
    KNOWLEDGE_BASES ||--o{ SEGMENTS : "包含"
    DOCUMENTS ||--o{ SEGMENTS : "切分"
    AGENTS ||--o{ AGENT_VERSIONS : "版本"

    USERS {
        bigint id PK
        varchar username UK
        varchar email UK
        varchar hashed_password
        boolean is_active
        boolean is_superuser
        datetime last_login
        datetime created_at
        datetime updated_at
    }
    ROLES {
        bigint id PK
        varchar code UK
        varchar name
        varchar description
        datetime created_at
        datetime updated_at
    }
    PERMISSIONS {
        bigint id PK
        varchar code UK
        varchar name
        varchar description
        datetime created_at
        datetime updated_at
    }
    USER_ROLES {
        bigint user_id PK, FK
        bigint role_id PK, FK
    }
    ROLE_PERMISSIONS {
        bigint role_id PK, FK
        bigint permission_id PK, FK
    }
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
    PROMPTS {
        bigint id PK
        varchar name
        varchar description
        varchar category
        json tags
        text content
        json variables
        varchar version
        varchar status
        varchar created_by
        datetime created_at
        datetime updated_at
    }
    PROMPT_VERSIONS {
        bigint id PK
        bigint prompt_id FK
        varchar version
        text content
        varchar changelog
        boolean is_current
        varchar published_by
        datetime published_at
        datetime created_at
        datetime updated_at
    }
    KNOWLEDGE_BASES {
        bigint id PK
        varchar name
        varchar description
        varchar status
        int document_count
        int segment_count
        varchar embedding_model
        varchar chunk_method
        int chunk_size
        int chunk_overlap
        varchar retrieval_strategy
        int top_k
        float similarity_threshold
        varchar created_by
        datetime created_at
        datetime updated_at
    }
    DOCUMENTS {
        bigint id PK
        bigint knowledge_base_id FK
        varchar file_name
        varchar file_type
        varchar file_size
        varchar minio_path
        varchar status
        int segment_count
        int word_count
        text error_message
        varchar uploaded_by
        datetime processed_at
        datetime created_at
        datetime updated_at
    }
    SEGMENTS {
        bigint id PK
        bigint knowledge_base_id FK
        bigint document_id FK
        int position
        text content
        int word_count
        int token_count
        int hit_count
        datetime created_at
        datetime updated_at
    }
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

### 3.4 全局实体关系说明

- `users` ↔ `roles`：多对多，通过 `user_roles`（复合主键，双 `ON DELETE CASCADE`）。
- `roles` ↔ `permissions`：多对多，通过 `role_permissions`（复合主键，双 `ON DELETE CASCADE`）。
- `model_providers` 1 → N `models`：`models.provider_id` NOT NULL，`ON DELETE CASCADE`。
- `models` 0..1 → N `agents`：`agents.model_id` 可空，`ON DELETE SET NULL`。
- `prompts` 1 → N `prompt_versions`：`ON DELETE CASCADE`，`is_current` 标记当前版本。
- `knowledge_bases` 1 → N `documents` / `segments`，`documents` 1 → N `segments`：均 `ON DELETE CASCADE`。
- `agents` 1 → N `agent_versions`：`ON DELETE CASCADE`，`is_current` 标记当前版本。
- `tools` 为独立表，无外键；被 Agent 通过 `agents.config` JSON 引用（逻辑关联）。
- **运行时说明**：上述 `ON DELETE CASCADE` / `ON DELETE SET NULL` 为 DDL（ORM 外键声明）语义；当前默认数据库为 SQLite，`src/infra/database.py` 未执行 `PRAGMA foreign_keys=ON`（SQLite 默认关闭外键约束），且 user / role / provider / model / prompt 等删除走 `BaseRepository.delete_by_id`（Core DELETE，无 ORM 级联），因此这些级联在默认 SQLite 运行时**不会生效**，会残留孤儿行或旧 `model_id`（详见 §6 已知缺口 #9）。knowledge / agent 的删除走 ORM `delete`，由 `cascade="all, delete-orphan"` 在 ORM 层清理子行，不依赖外键 PRAGMA。

---

## 4. UI 设计总览（静态原型）

- **设计系统**：`docs/design/ui/ChenguangAgentDesign.md` —— 主色 `#2C3E50`（深蓝灰）、强调 `#EFA47F`（暖金）、辅助 `#1ABC9C`（薄荷绿）、中性 `#F5F5F5`、警示 `#D7393B`（余烬红）；字体 Inter（正文）+ Playfair Display（标题）；侧栏 240px；桌面 12 栅格；卡片圆角 4px、内边距 16px；表格固定表头、行交替/悬停；操作按钮 hover 出现。
- **静态原型（HTML + CSS + JavaScript）**：`docs/ui/` 下 9 个页面，另有 `docs/ui/ChenguangAgentPrototype.json`（JSON-DSL 结构描述）。

| 原型文件 | 页面 | 关联计划书 |
|---|---|---|
| `docs/ui/v1_dashboard.html` | 工作台 | 总览（V1 前端 mock 页） |
| `docs/ui/v2_agents.html` | Agent 管理 | [agent-plan.md](agent-plan.md) |
| `docs/ui/v3_models.html` | 模型管理 | [model-plan.md](model-plan.md)、[provider-plan.md](provider-plan.md) |
| `docs/ui/v4_prompts.html` | Prompt 管理 | [prompt-plan.md](prompt-plan.md) |
| `docs/ui/v5_kb.html` | 知识库管理 | [knowledge-plan.md](knowledge-plan.md) |
| `docs/ui/v6_tools.html` | 工具管理 | [tool-plan.md](tool-plan.md) |
| `docs/ui/v7_conversations.html` | 对话日志 | 总览（V1 前端 mock 页） |
| `docs/ui/v8_analytics.html` | 数据统计 | 总览（V1 前端 mock 页） |
| `docs/ui/v9_system.html` | 系统管理 | [user-plan.md](user-plan.md)、[role-plan.md](role-plan.md)、[permission-plan.md](permission-plan.md) |

- **原型与实现基线对照**（有 HTML 原型的以原型为视觉参考，无原型的以现有 React 页面为基线）：

| 页面 | 静态原型（`docs/ui/`） | 当前实现基线（`app/src/pages/`） |
|---|---|---|
| 登录 | 无原型 | `Login.tsx` |
| 工作台 | `v1_dashboard.html` | `Dashboard.tsx`（V1 mock） |
| Agent 管理 | `v2_agents.html` | `agent/List.tsx` 等（详情/创建/测试/版本/监控无独立原型） |
| 模型管理 | `v3_models.html` | `model/List.tsx`、`Create.tsx`、`Test.tsx` |
| 供应商管理 | 无独立原型（`v3_models.html` 仅入口按钮） | `model/Providers.tsx` |
| Prompt 管理 | `v4_prompts.html` | `prompt/List.tsx`、`Create.tsx`、`Versions.tsx` |
| 知识库管理 | `v5_kb.html` | `knowledge/List.tsx`、`Create.tsx`、`Detail.tsx`、`Documents.tsx`、`Segments.tsx`、`Test.tsx` |
| 工具管理 | `v6_tools.html` | `tool/List.tsx`、`Create.tsx`、`Detail.tsx` |
| 对话日志 | `v7_conversations.html` | `conversation/*`（V1 mock） |
| 数据统计 | `v8_analytics.html` | `analytics/*`（V1 mock） |
| 系统管理（入口） | `v9_system.html` | — |
| 用户 / 角色 / 权限管理 | 无独立原型（`v9_system.html` 仅卡片入口） | `system/Users.tsx`、`Roles.tsx`、`Permissions.tsx` |

- **导航与权限**（`app/src/layouts/DashboardLayout.tsx`）：菜单按权限码渲染——Agent→`agent:list`、模型→`model:list`、Prompt→`prompt:list`、知识库→`knowledge:list`、工具→`tool:list`；系统管理子菜单：用户→`user:list`、角色→`role:list`、权限→`permission:list`；API 密钥 / 审计日志 / 告警规则 / 系统配置为 `code: null`（无权限码）。**现状**：由于存在 4 个无权限码子项，`systemMenuItems` 永不为空，`showSystemMenu` 恒为 `true` —— 仅有 `user:list` 以外角色的用户（如 operator）仍会看到「系统管理」父菜单及其 4 个无权限码子项，与 PRD §8「operator 登录 → 系统管理菜单隐藏」存在差距（列为已知缺口，见 §6）。工作台 / 对话日志 / 数据统计无权限码。
- **平台定位**：PC 桌面，不设计移动端专属页面。
- **登录页**：原型目录无登录页 HTML，以 `app/src/pages/Login.tsx` 现状为准（见 [auth-plan.md](auth-plan.md) §三）。

---

## 5. 文档规范与自审

- 每份计划书固定顺序：文件头（Goal / Architecture / Tech Stack / Spec）→ Global Constraints → 模块职责与范围 → 架构设计 → UI 设计（页面设计）→ 数据库设计（概念模型类图 + 物理模型 ER + 字段表）→ Review Focus。
- **只写文档，不写代码**；接口、权限码、字段、默认值均与 `src/`、`app/src/`、`docs/prd/PROJECT_SPEC_V2.md` 现状一致。
- 验证方式：从代码库（`src/modules/*`、`app/src/App.tsx`、`docs/prd/PROJECT_SPEC_V2.md`）逐条溯源。

### 自审（Self-Review）

- [x] 覆盖 PRD V2 全部模块与权限码
- [x] 架构设计明确前后端分离、React PC（无移动端 / 小程序）、Python + FastAPI + SQLAlchemy + Pydantic
- [x] UI 设计引用已有静态原型 HTML + CSS + JS 并说明权限显隐
- [x] 数据库设计含概念模型（类图）与物理模型（ER）

---

## 6. 已知缺口与后续补齐清单（如实登记）

> 下列为文档编写时对照代码发现的实现与 PRD / 设计差距。本轮只写文档、不修改代码；供后续迭代跟踪。

| # | 缺口 | 位置 | 影响 | 优先级 | 是否影响 PRD V2 验收 |
|---|---|---|---|---|---|
| 1 | 系统管理页（Users / Roles / Permissions）写操作按钮未包 `<PermGate>` | `app/src/pages/system/*.tsx` | 仅做菜单级显隐，无码用户仍看到按钮，越权靠后端 403 `alert('权限不足')` | 中 | 部分（PRD §7.3 按钮级隐藏、§8「403 + 按钮隐藏」） |
| 2 | 供应商管理页按钮未包 `<PermGate>`；模型页「供应商管理」入口未绑权限码 | `model/Providers.tsx`、`model/List.tsx` | `provider:list` / `provider:manage` 无前端显隐，viewer 仍看到入口与写按钮 | 中 | 部分（PRD §8 viewer 写按钮隐藏） |
| 3 | 系统管理子菜单含 4 个 `code: null` 项，`showSystemMenu` 恒为 true | `app/src/layouts/DashboardLayout.tsx` | operator 仍看到「系统管理」父菜单及 4 个无权限码子项 | 中 | 是（PRD §8「operator 系统管理菜单隐藏」） |
| 4 | 知识库详情 / 文档 / 分段 / 检索测试页写按钮未包 `<PermGate>` | `app/src/pages/knowledge/Detail.tsx` 等 | viewer 仍看到上传 / 重试 / 删除 / 检索测试按钮（后端 403） | 中 | 是（PRD §8「viewer 检索测试按钮隐藏」） |
| 5 | 前端回滚参数与后端不匹配：`agent.ts:rollbackAgent` / `prompt.ts:rollbackPrompt` 发送 `{version}`，后端 `RollbackRequest` 需 `{version_id: int}` | `app/src/services/api/agent.ts`、`app/src/services/api/prompt.ts` | 版本回滚请求参数校验失败，回滚不可用 | 高 | 否（V2 验收未覆盖回滚前端交互） |
| 6 | 用户编辑接口无前端入口：`system.ts` 无 `updateUser`，用户管理页无编辑按钮 | `app/src/services/api/system.ts`、`system/Users.tsx` | `PUT /users/{id}` 仅后端可用 | 中 | 部分（PRD §2.4 / §8 #7 后端验收通过，前端无 UI） |
| 7 | PRD §2.4 要求 `PUT /users/{id}` 可修改用户名；当前 `UserUpdate` 仅含 `email / password / is_active`，不处理 `username` | `src/modules/user/schema.py`、`service.py` | 用户名无法通过编辑接口修改 | 中 | 是（PRD §2.4 差异） |
| 8 | 角色服务 `BizException("文案")` 位置参数误用：字符串被当作 `code`，`message` 为默认「业务异常」 | `src/modules/role/service.py` | 响应为 `{"code":"角色 ...","message":"业务异常"}`，非 `code=400` + 文案 | 低 | 否（但影响错误提示可读性） |
| 9 | 默认 SQLite 未开启 `PRAGMA foreign_keys=ON`；user / role / permission / provider / model / prompt 删除走 `BaseRepository.delete_by_id`（Core DELETE，无 ORM 级联） | `src/infra/database.py`、`src/core/base_repository.py` | DDL 声明的 `ON DELETE CASCADE` / `SET NULL` 运行时不生效：删除后残留孤儿行或旧 `model_id` | 中 | 否（V2 验收未覆盖级联行为） |
| 10 | 知识库检索测试 `retrieval_test` 为 TODO 桩，返回 `None`；文档切分 / 向量化后台任务同为 TODO | `src/modules/knowledge/service.py` | 检索测试无实际结果，上传文档停在 `pending` | 高 | 否（V2 验收到权限门禁为止） |
| 11 | 供应商连接测试、工具测试为模拟实现（TODO） | `provider/service.py`、`tool/service.py` | 返回固定成功结果 | 低 | 否 |
| 12 | `ProviderRead.model_count` 未计算，恒为 0 | `src/modules/provider/schema.py` / `service.py` | 供应商列表「模型数量」显示 0 | 低 | 否 |
| 13 | 删除知识库不清理 MinIO 对象（仅删除文档时调用 `delete_object`） | `src/modules/knowledge/service.py` | 对象存储可能残留文件 | 低 | 否 |
| 14 | 前端类型枚举与后端不一致：Tool 创建页 `api/function/database` vs 后端 `builtin/http_api/custom_function`；Agent 创建页 `conversational/analytical` vs 后端 `conversation/analysis` | `app/src/pages/tool/Create.tsx`、`agent/Create.tsx` | 列表类型标签原样回显 / 筛选失配 | 低 | 否 |
| 15 | 工具编辑路由 `/tools/:id/edit` 未在 `App.tsx` 注册，`Create.tsx` 无编辑分支 | `app/src/App.tsx`、`pages/tool/*` | 编辑按钮落入 `*` 兜底页「页面开发中...」 | 中 | 否 |
| 16 | 工作台 / 模型测试页 / Agent 测试 / 监控 / 对话日志 / 数据统计仅有前端 mock 实现，无对应后端模块（真实模式下部分页面会请求不存在的后端接口并 catch 降级，如模型测试页请求 `/api/v1/chat/stream`） | `app/src/pages/**` | 无后端模块 | — | 否（不在 V2 范围；知识库检索测试页调用真实后端但后端为 TODO 桩，见 #10） |
| 17 | Agent / Prompt / Tool 子页写按钮未包 `<PermGate>`：`agent/Detail.tsx` 编辑/启停、`agent/Versions.tsx` 回滚、`prompt/Versions.tsx` 回滚、`tool/Detail.tsx` 测试等 | `app/src/pages/{agent,prompt,tool}/*` | 子页写按钮对所有可见用户显示，越权靠后端 403 | 中 | 部分（PRD §7.3 / §8 按钮隐藏） |

> 注：各模块计划书接口表中的「级联删」措辞均指 DDL 声明意图；除 knowledge / agent 由 ORM 级联在运行时生效（见 §3.4）外，其余运行时行为以 #9 为准。
