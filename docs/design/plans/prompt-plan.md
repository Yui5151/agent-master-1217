# Prompt 模块设计计划书（prompt）

> **For agentic workers:** 本文件是设计计划书，只描述设计决策与验收点，不包含任何代码。

**Goal:** 管理 Prompt 模板（`prompts`）及其版本快照（`prompt_versions`），提供 Prompt CRUD、变量定义、发布新版本与回滚到历史版本的能力。

**Architecture:** 前后端分离（非单体）。后端 `prompt` 模块五件套（路由前缀 `/prompts`），`PromptRepository` 访问 `prompts` 表，`PromptVersionRepository` 访问 `prompt_versions` 表；前端为 PC Web 页面：`/prompts`（列表）、`/prompts/create`、`/prompts/:id/edit`、`/prompts/:id/versions`（版本管理），经 `app/src/services/api/prompt.ts` 调用。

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

- Prompt CRUD：创建（默认 `version="v0.1"`、`status="draft"`）、更新、删除、分页列表、详情。
- 版本管理：发布新版本（`POST /{id}/publish`）——版本号递增、旧版本 `is_current` 清零、写入当前内容快照、主表 `version` 更新、状态置 `published`；回滚（`POST /{id}/rollback`）——用目标版本内容覆盖主表内容、`version` 改为目标版本、`is_current` 切换到目标版本。
- 变量定义（`variables`：`PromptVariableSchema{name, type, description, default_value, required}`）、标签（`tags: list[str]`）的 JSON 存取。

**不负责：**

- Prompt 内容在 Agent 中的实际渲染/执行（后续 V3）；版本的真实调用方统计。

## 二、架构设计

### 2.1 总体架构定位

前后端分离（非单体）：后端 `prompt` 模块独立提供 `/api/v1/prompts` REST API；前端 PC Web 页面位于 `app/src/pages/prompt/List.tsx`、`Create.tsx`、`Versions.tsx`。仅 PC 桌面端，无移动端与小程序端。

### 2.2 后端文件与职责

| 文件 | 职责 |
|---|---|
| `src/modules/prompt/model.py` | `Prompt` ORM（表 `prompts`）；`PromptVersion` ORM（表 `prompt_versions`）；`Prompt.versions` 关系 `order_by="PromptVersion.id.desc()"`、`lazy="selectin"` |
| `src/modules/prompt/schema.py` | `PromptVariableSchema`、`PromptCreate`、`PromptUpdate`、`PromptRead`、`PromptVersionRead`、`PublishRequest{changelog=""}`、`RollbackRequest{version_id}` |
| `src/modules/prompt/repository.py` | `PromptRepository`（`get_by_name`、`search_page`，`SEARCH_FIELDS=["name", "category"]`）；`PromptVersionRepository`（`get_versions_by_prompt` 倒序、`clear_current`） |
| `src/modules/prompt/service.py` | `PromptService(db)`：`create_prompt`、`get_prompt`、`list_prompts`、`update_prompt`、`delete_prompt`、`publish`、`get_versions`、`rollback`、`_next_version`、`_to_read` |
| `src/modules/prompt/api.py` | 路由前缀 `/prompts`，8 个端点，挂 `require_permission` 门禁 |

### 2.3 接口清单与权限

| 方法 | 路径 | 权限码 | 请求 | 响应 `data` | 说明 |
|---|---|---|---|---|---|
| POST | `/api/v1/prompts` | `prompt:manage` | `PromptCreate` | `PromptRead` | 创建 Prompt（初始 `v0.1` / `draft`） |
| GET | `/api/v1/prompts` | `prompt:list` | query `page, page_size, keyword` | `PageResult<PromptRead>` | 分页列表（按名称/分类搜索） |
| GET | `/api/v1/prompts/{prompt_id}` | `prompt:list` | — | `PromptRead` | Prompt 详情 |
| PUT | `/api/v1/prompts/{prompt_id}` | `prompt:manage` | `PromptUpdate` | `PromptRead` | 更新 Prompt（不自动生成版本） |
| DELETE | `/api/v1/prompts/{prompt_id}` | `prompt:manage` | — | `message="删除成功"` | 删除 Prompt（DDL 声明级联删版本；默认 SQLite 运行时当前不生效，见 §4.4 / README §6 #9） |
| POST | `/api/v1/prompts/{prompt_id}/publish` | `prompt:manage` | `PublishRequest{changelog}` | `PromptRead` | 发布新版本快照 |
| GET | `/api/v1/prompts/{prompt_id}/versions` | `prompt:list` | — | `PromptVersionRead[]` | 版本列表（按 id 倒序） |
| POST | `/api/v1/prompts/{prompt_id}/rollback` | `prompt:manage` | `RollbackRequest{version_id}` | `PromptRead` | 回滚到指定版本 |

**业务错误码：**

| 业务码 | 文案 | 触发条件 |
|---|---|---|
| 42001 | Prompt 不存在 | 详情 / 更新 / 删除 / 发布 / 回滚目标不存在 |
| 42002 | 版本不存在 | 回滚时 `version_id` 不存在或不属于该 Prompt |

### 2.4 关键流程

**发布新版本：** 查 Prompt（42001）→ `_next_version(prompt.version)`（`v{major}.{minor}` → `v{major}.{minor+1}`，异常回退 `v1.0`）→ `version_repo.clear_current(prompt_id)` → 新建 `PromptVersion(version=new_version, content=prompt.content, changelog, is_current=True, published_by, published_at=datetime.now())` → 更新主表 `prompt.version = new_version`、`prompt.status = "published"`。

**回滚：** 查 Prompt（42001）→ `version_repo.get_by_id(version_id)` 且校验 `prompt_id` 一致（42002）→ 用目标版本 `content` 覆盖 `prompt.content`、`prompt.version = target.version` → `clear_current` → `target.is_current = True` 并 `update` → 更新主表。

**版本号规则：** 默认版本 `v0.1`，小版本号递增；非法格式回退 `v1.0`。

### 2.5 前端架构

| 路由 | 页面 | 服务 | 说明 |
|---|---|---|---|
| `/prompts` | `app/src/pages/prompt/List.tsx` | `app/src/services/api/prompt.ts`（`apiPromptService.getPrompts / getPrompt / createPrompt / updatePrompt / deletePrompt / publishPrompt / getPromptVersions / rollbackPrompt`） | 列表：KPI「总Prompt数 / 已发布 / 草稿」+ 搜索 + 表格（名称/分类/版本/变量数/标签/状态/操作）；操作：发布、编辑、版本、删除 |
| `/prompts/create`、`/prompts/:id/edit` | `app/src/pages/prompt/Create.tsx` | 同上 | 创建/编辑表单：基本信息（名称*、描述、分类、标签）、Prompt 内容、变量定义、预览/测试；操作：版本历史、保存草稿、发布（弹出变更说明对话框） |
| `/prompts/:id/versions` | `app/src/pages/prompt/Versions.tsx` | 同上（`getPromptVersions` / `rollbackPrompt`） | 标题「Prompt版本管理」；版本列表表（版本 / 发布时间 / 状态 / 操作：回滚）+ 版本详情卡片 |

**按钮门禁（现状）：** `List.tsx` 的「创建 Prompt」（`prompt:manage`）、行内「发布 / 编辑 / 删除」（`prompt:manage`）外包 `<PermGate code="prompt:manage">`；「版本」入口不绑权限码；`prompt:list` 控制左侧「Prompt管理」菜单。版本页「回滚」按钮未包 `PermGate`（属写操作，后端需 `prompt:manage`；且前端参数与后端不匹配，见 §三 / README §6 #5、#17）。

### 2.6 模块依赖

- 上游：`core`（BaseModel、BizException、PageParams、BaseRepository）、`permission.guard.require_permission`。
- 被依赖：`agent` 配置通过 `AgentConfigSchema.prompt` 逻辑引用（无外键）。

## 三、UI 设计（页面设计）

- **静态原型**：`docs/ui/v4_prompts.html`（Prompt 管理）——KPI 卡片、搜索栏、「创建Prompt」按钮、Prompt 表格（名称 / 分类 / 标签 / 当前版本 / 使用次数 / 关联Agent / 创建人 / 最后更新 / 操作）。
- **列表页布局**（`app/src/pages/prompt/List.tsx`，PC Web）：

```
┌────────────────────────────────────────────────────────────────────┐
│ Prompt管理                                       [+ 创建Prompt]   │
│ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐               │
│ │ 总Prompt数    │ │ 已发布        │ │ 草稿          │               │
│ └──────────────┘ └──────────────┘ └──────────────┘               │
│ ┌──────────────────────────────────────────────────────────────┐ │
│ │ [🔍 搜索Prompt名称...]                                        │ │
│ │ 名称 │ 分类 │ 版本 │ 变量数 │ 标签 │ 状态 │ 操作               │ │
│ │ …    │ 客服 │ v1.2 │ 3      │ #…   │ 已发布│ 发布 ✎ 版本 🗑      │ │
│ └──────────────────────────────────────────────────────────────┘ │
└────────────────────────────────────────────────────────────────────┘
```

- **页面与组件**：
  - **列表页**：`h1`「Prompt管理」；KPI 卡片 总Prompt数 / 已发布 / 草稿；搜索框 placeholder「搜索Prompt名称...」；表格列 名称、分类、版本、变量数、标签、状态、操作（发布、编辑、版本/历史、删除）。删除弹窗 `AlertDialog`「确认删除」。
  - **创建 / 编辑页**：顶部返回按钮 + 标题「创建 Prompt / 编辑 Prompt」+（编辑态）版本历史入口 + 「保存草稿」「发布」按钮；分区卡片：`基本信息`（名称*「客服对话模板」、描述「简要描述此 Prompt 的用途」、分类、标签——回车添加）、`Prompt 内容`（大文本域「在此输入 Prompt 内容...」）、`变量定义`（变量名 / 类型 / 描述必填 / 默认值、新增/移除变量）、`预览 / 测试`（按变量渲染输入预览）。「发布 Prompt」对话框含变更说明（可选，placeholder「描述本次修改内容，如：优化回复语气」）。
  - **版本管理页**：返回按钮 + 标题「Prompt版本管理」；「版本列表」卡片表格（版本、发布时间、状态、操作——当前版本标识 / 回滚按钮）；右侧或下方版本详情卡片展示所选版本内容。
- **权限显隐**：`prompt:manage` 控制「创建 / 发布 / 编辑 / 删除」按钮显隐（D5，`PermGate`）；`prompt:list` 控制左侧「Prompt管理」菜单显示；「版本」入口与版本列表仅需 `prompt:list`（只读），但版本页「回滚」按钮属写操作（后端需 `prompt:manage`），当前未包 `PermGate` 且前端发送 `{version}` 与后端 `{version_id}` 不匹配（已知缺口，见 README §6 #5、#17）；越权调用后端 → 403 `alert('权限不足')`。

## 四、数据库设计

### 4.1 概念模型（类图）

```mermaid
classDiagram
    class Prompt {
        +int id
        +str name
        +str description
        +str category
        +list~str~ tags
        +str content
        +list~PromptVariable~ variables
        +str version
        +str status
        +str created_by
        +list~PromptVersion~ versions
    }
    class PromptVersion {
        +int id
        +int prompt_id
        +str version
        +str content
        +str changelog
        +bool is_current
        +str published_by
        +datetime published_at
    }
    class PromptService {
        +create_prompt(data PromptCreate) PromptRead
        +update_prompt(prompt_id int, data PromptUpdate) PromptRead
        +publish(prompt_id int, data PublishRequest) PromptRead
        +rollback(prompt_id int, data RollbackRequest) PromptRead
    }
    PromptService ..> Prompt : 管理
    Prompt "1" *-- "0..*" PromptVersion : 版本
```

### 4.2 物理模型（ER 模型）

```mermaid
erDiagram
    PROMPTS ||--o{ PROMPT_VERSIONS : "版本"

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
```

### 4.3 表结构

#### prompts

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|---|---|---|---|---|
| id | BIGINT（SQLite 为 INTEGER 变体） | PK，自增 | — | 主键 |
| name | VARCHAR(200) | NOT NULL | — | Prompt 名称 |
| description | VARCHAR(500) | NULL | NULL | 描述 |
| category | VARCHAR(50) | NOT NULL | `general` | 分类 |
| tags | JSON | NULL | NULL | 标签列表（JSON 数组） |
| content | TEXT | NOT NULL | — | Prompt 正文内容 |
| variables | JSON | NULL | NULL | 变量定义（JSON 数组：`{name, type, description, default_value, required}`） |
| version | VARCHAR(50) | NOT NULL | `v0.1` | 当前版本号 |
| status | VARCHAR(50) | NOT NULL | `draft` | `draft` / `published` |
| created_by | VARCHAR(100) | NULL | NULL | 创建者 |
| created_at | DATETIME | NOT NULL | now() | 创建时间 |
| updated_at | DATETIME | NOT NULL | now() | 更新时间 |

#### prompt_versions

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|---|---|---|---|---|
| id | BIGINT（SQLite 为 INTEGER 变体） | PK，自增 | — | 主键 |
| prompt_id | BIGINT | NOT NULL, FK → `prompts.id` ON DELETE CASCADE | — | 所属 Prompt ID |
| version | VARCHAR(50) | NOT NULL | — | 版本号 |
| content | TEXT | NOT NULL | — | 该版本的内容快照 |
| changelog | VARCHAR(500) | NULL | NULL | 变更说明 |
| is_current | BOOLEAN | NOT NULL | FALSE | 是否为当前版本 |
| published_by | VARCHAR(100) | NULL | NULL | 发布者 |
| published_at | DATETIME | NULL | NULL | 发布时间 |
| created_at | DATETIME | NOT NULL | now() | 创建时间 |
| updated_at | DATETIME | NOT NULL | now() | 更新时间 |

### 4.4 索引与约束

- `prompt_versions.prompt_id` 外键 DDL 声明 `ON DELETE CASCADE`；**运行时说明**：`PromptService.delete_prompt` 调用 `BaseRepository.delete_by_id`（Core DELETE，无 ORM 级联）且默认 SQLite 未开启 `PRAGMA foreign_keys=ON`，当前删除 Prompt 不会删除其版本行（已知缺口，见 README §6 #9）。
- 版本列表固定按 `id DESC` 排序；`Prompt.versions` 关系 `lazy="selectin"`。
- `is_current` 无数据库唯一约束：由 `publish / rollback` 先 `clear_current(prompt_id)` 再置当前版本，保证同一 Prompt 至多一个当前版本。
- `tags` / `variables` 使用 JSON 列存储列表结构；`PromptService._to_read` 对 `None` 回退为 `[]`。

## 五、Review Focus（验收关注点）

- 发布版本：版本号按 `v{major}.{minor+1}` 递增；`v0.1` → `v0.2`；旧版 `is_current` 全部清零；新快照写入当前 `prompt.content`；主表 `status` 变 `published`、`version` 同步。
- 回滚：`version_id` 不存在或不属于当前 Prompt → 42002「版本不存在」；回滚后主表 `content` 与 `version` 等于目标版本，且仅目标版本 `is_current=True`。
- 更新 Prompt（`PUT`）不会自动生成版本快照；只有 `publish` 才生成。
- 删除 Prompt 只删 `prompts` 行；DDL 声明 `ON DELETE CASCADE` 但默认 SQLite 未开启外键约束且走 `delete_by_id`，当前不会级联删除 `prompt_versions`，残留版本行仍可被 `/versions` 按 `prompt_id` 查出（`get_versions` 对不存在 Prompt 当前不抛 42001，返回这些残留行；已知缺口，见 README §6 #9）。
- 前端回滚参数不匹配（已知缺口，见 README §6 #5）：`app/src/services/api/prompt.ts:rollbackPrompt` 发送 `{ version }`，而后端 `RollbackRequest` 需要 `{ version_id: int }`，回滚请求会校验失败。
- `tags` / `variables` 为 `None` 时 `PromptRead` 返回 `[]` 而非 `null`；`PromptUpdate` 中 `None` 字段不覆盖。
- 列表 `keyword` 按 `name` / `category` 模糊搜索；分页默认 `page=1, page_size=10`。
- 写接口（创建/更新/删除/发布/回滚）需 `prompt:manage`，读接口（列表/详情/版本列表）需 `prompt:list`；仅持 `prompt:list` 调用写接口 → 403；前端「创建 / 发布 / 编辑 / 删除」按钮由 `<PermGate code="prompt:manage">` 隐藏；版本页「回滚」按钮未包 `PermGate`（见 README §6 #17）。
