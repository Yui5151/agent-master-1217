# 角色模块设计计划书（role）

> **For agentic workers:** 本文件是设计计划书，只描述设计决策与验收点，不包含任何代码。

**Goal:** 提供角色（`roles`）管理 API 与「角色—权限」关系维护，支撑系统管理中的角色管理页面，是 RBAC 授权的核心载体。

**Architecture:** 前后端分离（非单体）。后端 `role` 模块五件套（路由前缀 `/roles`），经 `RoleRepository` 访问 `roles` 表，经 `role_permissions` 关联表替换角色权限；角色与用户的多对多经 `user_roles`（由 `user` 模块维护用户侧）；前端为 PC Web 的 `/system/roles` 页面（`app/src/pages/system/Roles.tsx`），经 `app/src/services/api/system.ts` 调用。

**Tech Stack:** Python 3.13 + FastAPI + Pydantic v2 + SQLAlchemy 2.0（async）；前端 React 19 + TypeScript + Vite + React Router v7 + Tailwind CSS v4 + shadcn/ui。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（§5.2 角色矩阵、§6 接口映射、§7）；`docs/PROJECT_SPEC.md`（V1）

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

- 角色 CRUD：创建（`code` 唯一）、更新（`name` / `description`）、删除、列表、分页搜索、详情（含 `permissions` 嵌套列表）。
- 角色权限分配：`PUT /api/v1/roles/{role_id}/permissions`（整体替换 `role.permissions`，需 `role:assign`）。
- 提供 `RoleRead` 等 Schema 给 `user` / `auth` 模块复用。

**不负责：**

- 权限项本身的定义（permission 模块）；用户—角色绑定（user 模块 `PUT /users/{id}/roles`，需 `role:assign`）；权限码匹配规则（permission/guard.py）。

## 二、架构设计

### 2.1 总体架构定位

前后端分离（非单体）：后端 `role` 模块独立提供 `/api/v1/roles` REST API；前端 PC Web 页面位于 `app/src/pages/system/Roles.tsx`（路由 `/system/roles`）。仅 PC 桌面端，无移动端与小程序端。

### 2.2 后端文件与职责

| 文件 | 职责 |
|---|---|
| `src/modules/role/model.py` | `Role` ORM（表 `roles`）；`role_permissions` 关联表；`user_roles` 关联表；`permissions` 关系 `lazy="selectin"` |
| `src/modules/role/schema.py` | `RoleCreate{code, name, description?}`、`RoleUpdate{name?, description?}`、`RoleRead{id, code, name, description, permissions: PermissionRead[]}`、`RoleAssignPermissions{permission_ids}` |
| `src/modules/role/repository.py` | `RoleRepository`：`get_by_code`、`get_by_id`、`get_all`、`get_by_ids`、`create`、`update`、`delete_by_id`、`search_page` |
| `src/modules/role/service.py` | `RoleService(db)`：`create_role`、`get_role`、`list_roles`、`update_role`、`delete_role`、`assign_permissions`、`search_page` |
| `src/modules/role/api.py` | 路由前缀 `/roles`，7 个端点，挂 `require_permission` 门禁 |

**协作依赖：** `src/modules/permission/repository.py:PermissionRepository.get_by_ids`（分配权限时批量校验）、`src/modules/permission/schema.py:PermissionRead`。

### 2.3 接口清单与权限

> 路由声明顺序：`/search` 在 `/{role_id}` 之前声明。

| 方法 | 路径 | 权限码 | 请求 | 响应 `data` | 说明 |
|---|---|---|---|---|---|
| GET | `/api/v1/roles/search` | `role:list` | query `page, page_size, keyword` | `PageResult<RoleRead>` | 分页搜索角色 |
| POST | `/api/v1/roles` | `role:create` | `RoleCreate` | `RoleRead` | 创建角色；`code` 重复抛异常 |
| GET | `/api/v1/roles/{role_id}` | `role:list` | — | `RoleRead`（含 `permissions`） | 角色详情 |
| GET | `/api/v1/roles/` | `role:list` | — | `RoleRead[]` | 角色列表 |
| PUT | `/api/v1/roles/{role_id}` | `role:update` | `RoleUpdate` | `RoleRead` | 更新名称 / 描述 |
| DELETE | `/api/v1/roles/{role_id}` | `role:delete` | — | `null` | 删除角色 |
| PUT | `/api/v1/roles/{role_id}/permissions` | `role:assign` | `RoleAssignPermissions{permission_ids}` | `RoleRead` | 给角色分配权限（整体替换） |

**业务错误码 / 异常（现状如实记录）：**

> `src/modules/role/service.py` 以位置参数形式调用 `BizException("文案")`；而 `BizException.__init__(self, code: int = 400, message: str = "业务异常")` 会把该字符串赋给 `code`，`message` 保持默认值。因此实际响应为 `{"code": "<文案字符串>", "message": "业务异常", "data": null}`，而非 `code=400` + 文案（已知缺陷，见 README §6 #8；本轮只写文档不改代码）。

| 触发条件 | 服务层调用 | 实际响应 `code` 字段 |
|---|---|---|
| 创建时 `code` 重复 | `BizException(f"角色 {code}-{name} 已经存在")` | `"角色 {code}-{name} 已经存在"`（`message` = `"业务异常"`） |
| 详情 / 更新 / 分配权限目标不存在 | `BizException(f"角色 {role_id} 不存在")` | `"角色 {role_id} 不存在"`（`message` = `"业务异常"`） |
| `permission_ids` 中部分 ID 不存在 | `BizException("权限 ID 列表中包含无效 ID")` | `"权限 ID 列表中包含无效 ID"`（`message` = `"业务异常"`） |

### 2.4 关键流程

**分配权限：** `PUT /roles/{id}/permissions` → `RoleService.assign_permissions`：查角色（不存在抛异常）→ `PermissionRepository.get_by_ids(permission_ids)` → 数量不匹配抛「权限 ID 列表中包含无效 ID」→ `role.permissions = permission_list` 整体替换 → `repo.update` → 返回带 `permissions` 的 `RoleRead`。

**内置角色与权限矩阵（`init_data.py:ROLE_PERM_MATRIX`）：**

| 角色 code | 名称 | 权限码 |
|---|---|---|
| admin | 管理员 | `*:*` |
| operator | 运营人员 | `agent:list`、`agent:manage`、`model:list`、`provider:list`、`prompt:list`、`knowledge:list`、`knowledge:manage`、`tool:list`、`tool:manage` |
| viewer | 只读观察者 | 9 个 `:list` 码：`user:list`、`role:list`、`permission:list`、`agent:list`、`model:list`、`provider:list`、`prompt:list`、`knowledge:list`、`tool:list` |

> 角色名称取自 `init_data.py:ROLE_DEFS`（PRD §5.2 写作 operator（运营人员）、viewer（只读）；`ROLE_DEFS` 中 viewer 全称为「只读观察者」）。

> 超管账号 `admin / 123456` 设 `is_superuser=True`，绕过全部权限校验（D3）；`init_data.py` 为幂等种子脚本，修改矩阵后需重建数据库才能同步（PRD §5.2）。

### 2.5 前端架构

| 路由 | 页面 | 服务 | 说明 |
|---|---|---|---|
| `/system/roles` | `app/src/pages/system/Roles.tsx` | `app/src/services/api/system.ts`（`getRoles` / `searchRoles` / `getRole` / `createRole` / `updateRole` / `deleteRole` / `assignRolePermissions`） | 角色管理：KPI + 搜索 + 表格 + 创建/编辑/分配权限弹窗 + 删除确认 |
| 侧边栏 | `app/src/layouts/DashboardLayout.tsx` | `matchPermission(owned, 'role:list')` | 系统管理 → 角色管理菜单按 `role:list` 显隐 |

### 2.6 模块依赖

- 上游：`permission`（PermissionRepository、PermissionRead）、`core`（BaseModel、BizException、PageParams）、`permission.guard.require_permission`。
- 被依赖：`user` 模块（`RoleRepository`、`user_roles`、`RoleRead`）、`permission.guard.effective_permission_codes`（遍历 `user.roles` → 读取 `role.permissions`）、`init_data.py` 角色授权种子。

## 三、UI 设计（页面设计）

- **静态原型**：`docs/ui/v9_system.html`（系统管理）——卡片入口「角色权限」对应本模块与权限管理页面。
- **页面布局**（`app/src/pages/system/Roles.tsx`，PC Web）：

```
┌────────────────────────────────────────────────────────────────┐
│ 角色管理                                         [+ 创建角色]    │
│ 管理系统角色和权限分配                                           │
│ ┌──────────────┐ ┌────────────────────┐                        │
│ │ 角色总数      │ │ 当前页权限总数      │                        │
│ └──────────────┘ └────────────────────┘                        │
│ ┌──────────────────────────────────────────────────────────┐   │
│ │ [🔍 搜索角色名称、编码...]                                │   │
│ │ ID │ 编码 │ 名称 │ 描述 │ 权限数 │ 操作                    │   │
│ │ .. │ admin│ 管理员│ ..  │ 24    │ [编辑][分配权限][删除]    │   │
│ │ 分页：< 1 2 3 >                                           │   │
│ └──────────────────────────────────────────────────────────┘   │
└────────────────────────────────────────────────────────────────┘
```

- **组件与交互**：
  - 顶部：`h1`「角色管理」+ 副标题「管理系统角色和权限分配」；右侧主按钮「创建角色」（Plus 图标）。
  - 统计卡片（`md:grid-cols-2`）：角色总数、当前页权限总数（当前页各角色 `permissions.length` 求和）。
  - 搜索框：`placeholder="搜索角色名称、编码..."`，防抖搜索并重置页码。
  - 表格列：`ID`、`编码`（`Badge variant="outline"`）、`名称`、`描述`（空显示 `-`）、`权限数`、`操作`（编辑 Edit、分配权限 ShieldCheck、删除红色 Trash2）。
  - 弹窗：`创建角色 / 编辑角色`（角色编码如 `admin`，编辑时禁用；角色名称如 `管理员`；描述可选）、`分配权限 — {role.name}`（勾选权限项，取消 / 保存）、`确认删除`（`AlertDialog`）。
  - 加载态「加载中...」、空态「暂无数据」、底部分页 `Pagination`。
- **权限显隐**：
  - 菜单入口：`role:list` 控制「系统管理 → 角色管理」显隐。
  - 写操作按钮：设计按 PRD §7.3 以 `role:create` / `role:update` / `role:assign` / `role:delete` 隐藏；**现状**系统管理页面按钮未包 `<PermGate>`，越权由后端 403 → `alert('权限不足')` 拦截（后续补齐，见 Review Focus）。

## 四、数据库设计

### 4.1 概念模型（类图）

```mermaid
classDiagram
    class User {
        +int id
        +str username
        +str email
        +bool is_active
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
    class RoleService {
        +create_role(data RoleCreate) Role
        +update_role(role_id int, data RoleUpdate) Role
        +assign_permissions(role_id int, permission_ids list) Role
        +delete_role(role_id int) None
    }
    RoleService ..> Role : 管理
    User "0..*" -- "0..*" Role : user_roles
    Role "0..*" -- "0..*" Permission : role_permissions
```

### 4.2 物理模型（ER 模型）

```mermaid
erDiagram
    USERS ||--o{ USER_ROLES : "拥有"
    ROLES ||--o{ USER_ROLES : "被分配"
    ROLES ||--o{ ROLE_PERMISSIONS : "包含"
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : "被包含"

    USERS {
        bigint id PK
        varchar username UK
        varchar email UK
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
    }
    USER_ROLES {
        bigint user_id PK, FK
        bigint role_id PK, FK
    }
    ROLE_PERMISSIONS {
        bigint role_id PK, FK
        bigint permission_id PK, FK
    }
```

> 图注：本图仅列关键字段（关联表 USERS 等省略部分非关键列），完整字段见 §4.3 字段表。

### 4.3 表结构

#### roles

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|---|---|---|---|---|
| id | BIGINT（SQLite 为 INTEGER 变体） | PK，自增 | — | 主键 |
| code | VARCHAR(100) | NOT NULL, UNIQUE | — | 角色编码，如 `admin` / `operator` / `viewer` |
| name | VARCHAR(100) | NOT NULL | — | 角色名称 |
| description | VARCHAR(200) | NULL | NULL | 角色描述 |
| created_at | DATETIME | NOT NULL | now() | 创建时间 |
| updated_at | DATETIME | NOT NULL | now() | 更新时间 |

#### role_permissions

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|---|---|---|---|---|
| role_id | BIGINT | PK, FK → `roles.id` ON DELETE CASCADE | — | 角色 ID |
| permission_id | BIGINT | PK, FK → `permissions.id` ON DELETE CASCADE | — | 权限 ID |

#### user_roles

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|---|---|---|---|---|
| user_id | BIGINT | PK, FK → `users.id` ON DELETE CASCADE | — | 用户 ID |
| role_id | BIGINT | PK, FK → `roles.id` ON DELETE CASCADE | — | 角色 ID |

#### permissions

字段见 `permission-plan.md`（本模块读取并嵌套返回 `PermissionRead[]`）。

### 4.4 索引与约束

- `roles.code` 唯一约束；`role_permissions` 复合主键 `(role_id, permission_id)` 天然防重复。
- `role_permissions` / `user_roles` 外键 DDL 声明 `ON DELETE CASCADE`；**运行时说明**：`RoleService.delete_role` 调用 `BaseRepository.delete_by_id`（Core DELETE，无 ORM 级联）且默认 SQLite 未开启 `PRAGMA foreign_keys=ON`，当前删除角色不会清理这两张关联表（已知缺口，见 README §6 #9）。
- `Role.permissions` `lazy="selectin"`，列表/详情自动带出权限列表。

## 五、Review Focus（验收关注点）

- `code` 唯一：重复创建抛出 `BizException`，实际 `code` 字段为文案字符串「角色 … 已经存在」、`message` 为「业务异常」（缺陷见 §2.3 说明 / README §6 #8）；更新接口 `RoleUpdate` 不接受 `code`，编码不可修改。
- 分配权限传无效 `permission_ids`（含不存在 ID）→ 抛出 `BizException`，实际 `code` 字段为「权限 ID 列表中包含无效 ID」、`message` 为「业务异常」；传空数组 `[]` 应清空角色权限并成功。
- 分配权限使用 `role:assign`，不是 `role:update`；`GET /roles/{id}` 嵌套返回权限列表。
- 角色 / 权限变更后请求即时按新授权判定（V2 无缓存，天然生效）。
- 权限码 `role:list` 可查不可改：仅持 `role:list` 的角色调用创建/更新/删除/分配接口应 403。
- 删除角色走 `delete_by_id`，当前不会级联清理其 `user_roles` / `role_permissions` 行，会残留孤儿关联行（DDL 声明 CASCADE 但运行时未生效，已知缺口，见 README §6 #9）。
- `/roles/search` 路由不能被 `/{role_id}` 抢先匹配。
- 系统管理页面写操作按钮的按钮级 `<PermGate>` 隐藏（PRD §7.3）为已知待补齐项；当前越权由后端 403 拦截。
