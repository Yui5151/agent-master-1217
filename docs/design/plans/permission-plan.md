# 权限模块设计计划书（permission）

> **For agentic workers:** 本文件是设计计划书，只描述设计决策与验收点，不包含任何代码。

**Goal:** 提供权限项（`permissions`）管理 API，并作为 RBAC 门禁的唯一实现点（`permission/guard.py`）与前端权限匹配（`app/src/services/permission.ts`）的规则基准。

**Architecture:** 前后端分离（非单体）。后端 `permission` 模块五件套 + `guard.py`（路由前缀 `/permissions`）：`guard.py` 提供 `permission_granted`（D2 三规则的唯一实现点）、`effective_permission_codes`、`require_permission` 依赖工厂；前端 `permission.ts` 以 `matchPermission` / `hasPermission` / `loadPermissions` / `resetPermissions` / `usePermissions` 与 `PermGate.tsx` 镜像实现 D2 规则（fail-closed）。PC Web 页面 `/system/permissions`（`app/src/pages/system/Permissions.tsx`）。

**Tech Stack:** Python 3.13 + FastAPI + Pydantic v2 + SQLAlchemy 2.0（async）；前端 React 19 + TypeScript + Vite + React Router v7 + Tailwind CSS v4 + shadcn/ui。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（§4.1、§5.1 权限码表、§5.2 角色矩阵、§7）；`docs/PROJECT_SPEC.md`（V1）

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

- 权限项 CRUD：创建（`code` 唯一）、更新（仅 `name` / `description`，`code` 不可改）、删除、列表、分页搜索、详情。
- **权限门禁实现（`src/modules/permission/guard.py`）**：
  - `permission_granted(owned: set[str], code: str) -> bool`：D2 规则 `code in owned or "*:*" in owned or f"{module}:*" in owned`。
  - `effective_permission_codes(user, db) -> set[str]`：展开用户全部角色持有的权限码并集（`selectin` 已加载，无额外查询）。
  - `require_permission(code)`：返回 FastAPI 依赖；未登录 401（由 `get_current_user` 抛出）→ `is_superuser` 放行（D3）→ D2 命中放行 → 否则 `BizException(403, "权限不足")`（D4）。
- **权限码表（PRD §5.1，24 个）** 与前端匹配规则的唯一口径。

**不负责：**

- 角色权限分配（role 模块 `PUT /roles/{id}/permissions`、user 模块 `PUT /users/{id}/roles`）；菜单/按钮渲染逻辑（`DashboardLayout.tsx`、`PermGate.tsx` 使用方）。

## 二、架构设计

### 2.1 总体架构定位

前后端分离（非单体）：后端 `permission` 模块同时承载「权限项管理 API」与「跨模块门禁依赖（`guard.py`）」；前端 `permission.ts` 为与后端 D2 逐条一致的客户端匹配器，附带 `PermGate` 组件。仅 PC Web。

### 2.2 后端文件与职责

| 文件 | 职责 |
|---|---|
| `src/modules/permission/model.py` | `Permission` ORM（表 `permissions`） |
| `src/modules/permission/schema.py` | `PermissionCreate{code, name, description?}`、`PermissionUpdate{name?, description?}`、`PermissionRead{id, code, name, description}` |
| `src/modules/permission/repository.py` | `PermissionRepository`：`get_by_code`、`get_by_ids`、`get_by_id`、`get_all`、`create`、`update`、`delete_by_id`、`search_page` |
| `src/modules/permission/service.py` | `PermissionService(db)`：`create_permission`、`get_permission`、`list_permissions`、`update_permission`、`delete_permission`、`search_page` |
| `src/modules/permission/api.py` | 路由前缀 `/permissions`，6 个端点，挂 `require_permission` |
| `src/modules/permission/guard.py` | `STAR="*:*"`、`permission_granted`、`effective_permission_codes`、`require_permission` |

### 2.3 接口清单与权限

> 路由声明顺序：`/search` 在 `/{permission_id}` 之前声明。

| 方法 | 路径 | 权限码 | 请求 | 响应 `data` | 说明 |
|---|---|---|---|---|---|
| GET | `/api/v1/permissions/search` | `permission:list` | query `page, page_size, keyword` | `PageResult<PermissionRead>` | 分页搜索权限 |
| GET | `/api/v1/permissions/{permission_id}` | `permission:list` | — | `PermissionRead` | 权限详情 |
| GET | `/api/v1/permissions/` | `permission:list` | — | `PermissionRead[]` | 全部权限列表 |
| POST | `/api/v1/permissions` | `permission:manage` | `PermissionCreate` | `PermissionRead` | 创建权限 |
| PUT | `/api/v1/permissions/{permission_id}` | `permission:manage` | `PermissionUpdate` | `PermissionRead` | 更新权限 |
| DELETE | `/api/v1/permissions/{permission_id}` | `permission:manage` | — | `message="permission 删除成功"` | 删除权限 |

**业务错误码：**

| 业务码 | 文案 | 触发条件 |
|---|---|---|
| 30001 | 权限码已存在 | 创建时 `code` 重复 |
| 40003 | 权限不存在 | 详情 / 更新目标不存在 |
| 403 | 权限不足 | 门禁不通过（`require_permission`） |

### 2.4 权限码表（PRD §5.1）

| 模块 | list | create | update | delete | 其他 |
|---|---|---|---|---|---|
| 用户 `user` | `user:list` | `user:create` | `user:update` | `user:delete` | — |
| 角色 `role` | `role:list` | `role:create` | `role:update` | `role:delete` | `role:assign` |
| 权限 `permission` | `permission:list` | — | — | — | `permission:manage` |
| Agent `agent` | `agent:list` | — | — | — | `agent:manage` |
| 模型 `model` | `model:list` | — | — | — | `model:manage` |
| 供应商 `provider` | `provider:list` | — | — | — | `provider:manage` |
| Prompt `prompt` | `prompt:list` | — | — | — | `prompt:manage` |
| 知识库 `knowledge` | `knowledge:list` | — | — | — | `knowledge:manage` |
| 工具 `tool` | `tool:list` | — | — | — | `tool:manage` |
| 全量 | — | — | — | — | `*:*` |

> 说明：业务模块（agent 等）使用 `list` / `manage` 两档；用户侧管理模块（user / role / permission）保留细粒度多档；「测试」类接口（tool:test / provider:test / knowledge retrieval-test）统一归所属模块 `manage` 档，不设单独权限码。`*:*` 为虚拟全量码：超管 `GET /auth/permissions` 返回 `["*:*"]`，也可作为真实权限行授予管理型角色。

### 2.5 门禁决策流程（D2 / D3 / D4）

```mermaid
flowchart TD
    A["请求受保护路由<br/>Depends(require_permission(code))"] --> B{"get_current_user<br/>token 有效？"}
    B -- "否" --> C["BizException 401"]
    B -- "是" --> D{"user.is_superuser？"}
    D -- "是（D3）" --> OK["放行"]
    D -- "否" --> E["owned = effective_permission_codes(user, db)"]
    E --> F{"permission_granted(owned, code)<br/>D2：精确 / module:* / *:*"}
    F -- "命中" --> OK
    F -- "未命中" --> G["BizException 403 权限不足"]
```

### 2.6 前端架构

| 文件 | 职责 |
|---|---|
| `app/src/services/permission.ts` | 内存态权限码；`matchPermission(owned, code)` 与后端 D2 逐条一致；`hasPermission(code)` 命令式判断（未加载 fail-closed）；`loadPermissions()` 经 `apiClient` 请求 `GET /auth/permissions`（`USE_MOCK` 直接 `['*:*']`；拉取失败 → 空集合）；`resetPermissions()`；`usePermissions()`（`useSyncExternalStore`，加载完成后重渲染） |
| `app/src/components/PermGate.tsx` | `<PermGate code="agent:manage">`：无权限返回 `null`（隐藏，不置灰） |
| `app/src/pages/system/Permissions.tsx` | `/system/permissions` 权限管理页面 |
| `app/src/layouts/DashboardLayout.tsx` | 菜单按 `matchPermission(owned, code)` 过滤；系统管理子菜单全隐藏时父菜单隐藏；挂载时 `loadPermissions()` |
| `app/src/services/api/client.ts` | 401（HTTP 或业务码）→ 清 token 跳 `/login`；业务码 403 → `alert('权限不足')` + 抛错 |

### 2.7 模块依赖

- 上游：`core`（BaseModel、BizException、`core.deps.get_current_user`）、`user.model.User`。
- 被依赖：**所有业务模块**（`api.py` 导入 `require_permission`）；`auth`（`effective_permission_codes`）；`role`（`PermissionRepository`、`PermissionRead`）；前端所有列表页（`PermGate`）。

## 三、UI 设计（页面设计）

- **静态原型**：`docs/ui/v9_system.html`（系统管理）——卡片入口「角色权限」对应本模块页面。
- **页面布局**（`app/src/pages/system/Permissions.tsx`，PC Web）：

```
┌──────────────────────────────────────────────────────────────────┐
│ 权限管理                                           [+ 创建权限]    │
│ 管理系统权限项，分配给角色使用                                     │
│ ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌────────────┐     │
│ │ 权限总数    │ │ Agent 模块  │ │ 模型 模块   │ │ … 模块      │     │
│ └────────────┘ └────────────┘ └────────────┘ └────────────┘     │
│ ┌────────────────────────────────────────────────────────────┐   │
│ │ [🔍 搜索权限编码、名称...]                                  │   │
│ │ ID │ 模块 │ 权限编码 │ 权限名称 │ 描述 │ 操作               │   │
│ │ .. │ Agent│ agent:list│ 查看Agent│ ..  │ [编辑][删除]       │   │
│ │ 分页：< 1 2 3 >                                             │   │
│ └────────────────────────────────────────────────────────────┘   │
└──────────────────────────────────────────────────────────────────┘
```

- **组件与交互**：
  - 顶部：`h1`「权限管理」+ 副标题「管理系统权限项，分配给角色使用」；右侧主按钮「创建权限」。
  - 统计卡片（`md:grid-cols-4`）：权限总数 + 按模块统计（取前 3 个模块，模块名由 `getModuleTag` 映射标签）。
  - 搜索框：`placeholder="搜索权限编码、名称..."`，防抖搜索并重置页码。
  - 表格列：`ID`、`模块`（`ModuleBadge`）、`权限编码`（`<code>` 样式：`text-xs bg-muted px-1.5 py-0.5 rounded`）、`权限名称`、`描述`（空显示 `-`）、`操作`（编辑 Edit、删除红色 Trash2）。
  - 弹窗：创建 / 编辑权限（字段：权限编码，如 `agent:read（模块:操作）`，编辑时不可改；权限名称，如 `Agent查看`；描述可选；取消 / 保存）、`确认删除`（`AlertDialog`）。
  - 加载态「加载中...」、空态「暂无数据」、底部分页 `Pagination`。
- **权限显隐**：
  - 菜单入口：`permission:list` 控制「系统管理 → 权限管理」显隐（注：由于系统管理子菜单含 4 个无权限码项，父菜单当前恒显示，见 README §4 / §6 #3）。
  - 写操作按钮：设计按 PRD §7.3 以 `permission:manage` 隐藏；**现状**页面按钮未包 `<PermGate>`，越权由后端 403 → `alert('权限不足')` 拦截（后续补齐，见 Review Focus）。
  - 前端权限匹配规则展示意义：权限码 `module:action` 约定（如 `agent:manage`），模块标签用于分组展示。

## 四、数据库设计

### 4.1 概念模型（类图）

```mermaid
classDiagram
    class Permission {
        +int id
        +str code
        +str name
        +str description
    }
    class Role {
        +int id
        +str code
        +str name
        +list~Permission~ permissions
    }
    class PermissionGuard {
        +permission_granted(owned set, code str) bool
        +effective_permission_codes(user User, db) set
        +require_permission(code str) checker
    }
    class PermissionService {
        +create_permission(data PermissionCreate) Permission
        +update_permission(permission_id int, data PermissionUpdate) Permission
        +delete_permission(permission_id int) None
    }
    PermissionService ..> Permission : 管理
    Role "0..*" -- "0..*" Permission : role_permissions
    PermissionGuard ..> Role : 聚合 user.roles.permissions
```

### 4.2 物理模型（ER 模型）

```mermaid
erDiagram
    ROLES ||--o{ ROLE_PERMISSIONS : "包含"
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : "被包含"
    USERS ||--o{ USER_ROLES : "拥有"
    ROLES ||--o{ USER_ROLES : "被分配"

    PERMISSIONS {
        bigint id PK
        varchar code UK
        varchar name
        varchar description
        datetime created_at
        datetime updated_at
    }
    ROLE_PERMISSIONS {
        bigint role_id PK, FK
        bigint permission_id PK, FK
    }
    ROLES {
        bigint id PK
        varchar code UK
        varchar name
        datetime created_at
        datetime updated_at
    }
    USERS {
        bigint id PK
        varchar username UK
        boolean is_superuser
    }
    USER_ROLES {
        bigint user_id PK, FK
        bigint role_id PK, FK
    }
```

> 图注：本图仅列关键字段（ROLES / USERS 省略部分非关键列），完整字段见 §4.3 字段表及 user-plan.md / role-plan.md。

### 4.3 表结构

#### permissions

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|---|---|---|---|---|
| id | BIGINT（SQLite 为 INTEGER 变体） | PK，自增 | — | 主键 |
| code | VARCHAR(100) | NOT NULL, UNIQUE | — | 权限编码，格式 `模块:操作`，如 `agent:manage`、`*:*` |
| name | VARCHAR(100) | NOT NULL | — | 权限名称 |
| description | VARCHAR(200) | NULL | NULL | 权限描述 |
| created_at | DATETIME | NOT NULL | now() | 创建时间 |
| updated_at | DATETIME | NOT NULL | now() | 更新时间 |

#### role_permissions

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|---|---|---|---|---|
| role_id | BIGINT | PK, FK → `roles.id` ON DELETE CASCADE | — | 角色 ID |
| permission_id | BIGINT | PK, FK → `permissions.id` ON DELETE CASCADE | — | 权限 ID |

#### users / roles / user_roles

字段见 `user-plan.md`、`role-plan.md`；本模块门禁只读。

### 4.4 索引与约束

- `permissions.code` 唯一约束。
- `role_permissions` 复合主键 `(role_id, permission_id)` 天然防重复；双外键 DDL 声明 `ON DELETE CASCADE`。**运行时说明（2026-12 已修复）**：`src/infra/database.py` 已对 SQLite 方言注册连接事件，每个连接执行 `PRAGMA foreign_keys=ON`（仅注册于 sqlite 方言，MySQL 路径不受影响），DDL 声明的 `ON DELETE CASCADE` 现已在运行时生效——删除权限经 `BaseRepository.delete_by_id` 会级联清理 `role_permissions` 行（回归测试：`test/test_rbac_integrity.py`）。此前「SQLite 未开启外键开关导致级联不生效」属已知缺口（README §6 #9），现已关闭。
- V2 不做权限缓存：每次请求 `effective_permission_codes` 直接从 `selectin` 已加载的 ORM 关系聚合。

## 五、Review Focus（验收关注点）

- D2 通配：持 `agent:*` 的用户请求 `POST /agents` 应放行；持 `*:*` 的非超管用户也应放行；仅持 `agent:manage` **不满足** `agent:list`（两者不互相包含）。
- D3：`is_superuser=True` 用户不查角色直接放行；`GET /auth/permissions` 返回 `["*:*"]`（虚拟码，不要求数据库存在该权限行）。
- D4：越权统一 `{"code":403,"message":"权限不足"}`，HTTP 状态 200；前端 `alert('权限不足')` 且不跳登录。
- 门禁拒绝优先于参数校验：匿名 / 无权限请求非法 body 也应先 401 / 403。
- 权限码不可修改（`PermissionUpdate` 无 `code`）；创建重复 `code` → 30001；查询不存在 → 40003。
- 删除权限走 `delete_by_id`，DDL 声明的 `ON DELETE CASCADE` 现已在运行时生效（`src/infra/database.py` 对 SQLite 注册 `PRAGMA foreign_keys=ON`），会级联清理 `role_permissions` 行；回归测试 `test/test_rbac_integrity.py::test_delete_permission_removes_role_links`（原「级联不生效」缺口已于 2026-12 关闭）。
- `permission:list` 可查不可改：仅持 `permission:list` 调用创建/更新/删除 → 403。
- 前端 `hasPermission` / `matchPermission` 与后端 `permission_granted` 对同一输入必须给出一致结果；权限拉取失败或未加载时 fail-closed 隐藏。
- 系统管理页面写操作按钮的按钮级 `<PermGate>` 隐藏（PRD §7.3）为已知待补齐项；当前越权由后端 403 拦截。
