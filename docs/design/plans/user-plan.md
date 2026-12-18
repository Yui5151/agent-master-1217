# 用户模块设计计划书（user）

> **For agentic workers:** 本文件是设计计划书，只描述设计决策与验收点，不包含任何代码。

**Goal:** 提供用户账号（`users`）与「用户—角色」关系的管理 API，以及当前登录用户信息查询（`GET /users/me`），支撑系统管理中的用户管理页面。

**Architecture:** 前后端分离（非单体）。后端 `user` 模块五件套（`model.py` / `schema.py` / `repository.py` / `service.py` / `api.py`，路由前缀 `/users`），经 `UserRepository` 访问 `users` 表，角色分配经 `RoleRepository` 读写 `user_roles`；前端为 PC Web 的 `/system/users` 页面（`app/src/pages/system/Users.tsx`）与 `/profile`、`/settings` 页面，经 `app/src/services/api/system.ts` 调用。

**Tech Stack:** Python 3.13 + FastAPI + Pydantic v2 + SQLAlchemy 2.0（async）+ bcrypt；前端 React 19 + TypeScript + Vite + React Router v7 + Tailwind CSS v4 + shadcn/ui + Lucide。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（§2.4、§5、§6、§7）；`docs/PROJECT_SPEC.md`（V1）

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

- 用户 CRUD：创建（用户名/邮箱唯一校验、bcrypt 哈希密码）、编辑（`email` / `password` / `is_active`；PRD V2 §2.4 要求同时支持修改用户名，当前实现 `UserUpdate` 未含 `username`，属 PRD 与实现的差异/待补齐项）、删除、列表、分页搜索、详情（含角色）。
- 当前登录用户信息：`GET /api/v1/users/me`（仅需登录）。
- 用户—角色关系：`PUT /api/v1/users/{user_id}/roles`（整体替换角色，需 `role:assign`）；`GET /api/v1/users/{user_id}/roles`（查看用户角色列表，需 `user:list`）。

**不负责：**

- 登录认证与 token 签发（auth 模块）、角色与权限定义（role / permission 模块）、菜单/按钮权限码匹配（permission/guard.py 与前端 `permission.ts`）。

## 二、架构设计

### 2.1 总体架构定位

前后端分离（非单体）：后端 `user` 模块独立提供 `/api/v1/users` REST API；前端 PC Web 页面位于 `app/src/pages/system/Users.tsx`（路由 `/system/users`）与 `app/src/pages/Profile.tsx`、`Settings.tsx`。仅 PC 桌面端，无移动端与小程序端。

### 2.2 后端文件与职责

| 文件 | 职责 |
|---|---|
| `src/modules/user/model.py` | `User` ORM（表 `users`）；`roles` 经 `role.model.user_roles` 多对多关联，`lazy="selectin"` |
| `src/modules/user/schema.py` | `UserCreate{username, email, password}`、`UserUpdate{email?, password?, is_active?}`、`UserRead{id, username, email, is_active}`、`UserWithRolesRead{...+roles}`、`UserAssignRoles{role_ids}` |
| `src/modules/user/repository.py` | `UserRepository`：`get_by_username`、`get_by_email`、`get_by_id`、`create`、`update`、`delete_by_id`、`search_page` |
| `src/modules/user/service.py` | `UserService(db)`：`create_user`、`get_user`、`update_user`、`list_users`、`assign_roles`、`get_user_with_roles`、`search_page`、`delete_user` |
| `src/modules/user/api.py` | 路由前缀 `/users`，9 个端点，挂 `require_permission` 门禁 |

**协作依赖：** `src/modules/role/repository.py:RoleRepository.get_by_ids`、`src/modules/role/schema.py:RoleRead`、`src/modules/user/model.py` 引用 `role.model.user_roles`；`auth` 模块调用 `UserRepository.get_by_username / update`。

### 2.3 接口清单与权限

> 路由声明顺序：`/search`、`/me` 在 `/{user_id}` 之前声明，避免被路径参数吞掉。

| 方法 | 路径 | 权限码 | 请求 | 响应 `data` | 说明 |
|---|---|---|---|---|---|
| POST | `/api/v1/users` | `user:create` | `UserCreate` | `UserRead` | 创建用户；用户名/邮箱重复 → 400 |
| GET | `/api/v1/users/search` | `user:list` | query `page, page_size, keyword` | `PageResult<UserRead>` | 分页搜索用户 |
| GET | `/api/v1/users/me` | 仅登录 | — | `UserRead` | 当前登录用户 |
| GET | `/api/v1/users/{user_id}` | `user:list` | — | `UserWithRolesRead` | 用户详情（含角色） |
| GET | `/api/v1/users` | `user:list` | query `offset, limit` | `UserRead[]` | 用户列表 |
| PUT | `/api/v1/users/{user_id}/roles` | `role:assign` | `UserAssignRoles{role_ids}` | `UserWithRolesRead` | 给用户分配角色（整体替换） |
| GET | `/api/v1/users/{user_id}/roles` | `user:list` | — | `RoleRead[]` | 用户的角色列表 |
| PUT | `/api/v1/users/{user_id}` | `user:update` | `UserUpdate` | `UserRead` | 编辑用户（email / password / is_active） |
| DELETE | `/api/v1/users/{user_id}` | `user:delete` | — | 声明为 `ResponseSchema[bool]`，实际返回 `ResponseSchema()`（`data` 为 `null`） | 删除用户 |

**业务错误码：**

| 业务码 | 文案 | 触发条件 |
|---|---|---|
| 400 | 用户名已存在 | 创建时 `username` 重复 |
| 400 | 邮箱已存在 | 创建 / 编辑时 `email` 与其他用户重复 |
| 404 | 用户不存在 | 详情 / 编辑目标不存在 |
| 30001 | 用户不存在 | 分配角色时目标用户不存在 |
| 30002 | 有部分角色不存在 | `role_ids` 中存在无效角色 ID |

### 2.4 关键流程

**创建用户：** `POST /users` → `UserService.create_user`：`get_by_username` 查重 → `get_by_email` 查重 → `hash_password` → `UserRepository.create`；返回 `UserRead`（不含 `hashed_password`）。

**编辑用户（PRD §2.4）：** `PUT /users/{id}` → `update_user`：查用户（404）→ 若 `email` 非空：查重（排除自身 id，否则 400「邮箱已存在」）→ 若 `password` 非空：`hash_password` 覆盖 `hashed_password` → 若 `is_active` 非空：更新启用状态。**差异说明**：PRD §2.4 原文要求支持「修改用户名/邮箱/密码/启用状态」，当前 `UserUpdate` 仅含 `email / password / is_active`，`update_user` 不处理 `username`，用户名暂不可改（已知缺口，见 README §6 #7）。

**分配角色：** `PUT /users/{id}/roles` → `assign_roles`：查用户（30001）→ `RoleRepository.get_by_ids(role_ids)` 批量查角色 → 数量不匹配抛 30002 → `user.roles = role_list` 整体替换 → `repo.update` → 返回 `UserWithRolesRead`。

### 2.5 前端架构

| 路由 | 页面 | 服务 | 说明 |
|---|---|---|---|
| `/system/users` | `app/src/pages/system/Users.tsx` | `app/src/services/api/system.ts`（`getUsers` / `getUser` / `createUser` / `deleteUser` / `assignUserRoles` / `getCurrentUser`） | 用户管理：KPI + 搜索 + 表格 + 添加/分配角色/删除弹窗 |
| `/system/roles` | `app/src/pages/system/Roles.tsx` | 同上（`getRoles` / `searchRoles` / `getRole` / `createRole` / `updateRole` / `deleteRole` / `assignRolePermissions`） | 角色管理（见 role-plan.md） |
| `/system/permissions` | `app/src/pages/system/Permissions.tsx` | 同上（`getPermissions` / `searchPermissions` / `createPermission` / `updatePermission` / `deletePermission`） | 权限管理（见 permission-plan.md） |
| `/profile` | `app/src/pages/Profile.tsx` | —（保存逻辑为占位，当前未调用后端接口） | 个人资料展示页 |
| `/settings` | `app/src/pages/Settings.tsx` | —（保存逻辑为占位，当前未调用后端接口） | 系统配置占位页 |
| 侧边栏 | `app/src/layouts/DashboardLayout.tsx` | `matchPermission(owned, 'user:list')` | 系统管理 → 用户管理菜单按 `user:list` 显隐 |

**已知缺口：** `app/src/services/api/system.ts` 无 `updateUser` 方法，用户管理页无编辑入口；`PUT /users/{id}` 目前仅后端可用（见 README §6 #6）。

### 2.6 模块依赖

- 上游：`role`（RoleRepository、`RoleRead`、`user_roles` 关联表）、`core`（`BaseModel`、`BizException`、`PageParams`、`ResponseSchema`、`PageResult`）、`permission.guard.require_permission`、`utils/password_utils.hash_password`。
- 被依赖：`auth` 模块（`UserRepository`、`User` 模型、`deps.get_current_user`）；`permission` 模块 `effective_permission_codes(user, db)` 读取 `user.roles`。

## 三、UI 设计（页面设计）

- **静态原型**：`docs/ui/v9_system.html`（系统管理）——卡片入口「用户管理 / 角色权限 / API 密钥 / 审计日志 / 告警规则 / 系统配置」；用户管理入口对应本模块。
- **页面布局**（`app/src/pages/system/Users.tsx`，PC Web）：

```
┌──────────────────────────────────────────────────────────────┐
│ 用户管理                                      [+ 添加用户]     │
│ 管理系统用户账号                                               │
│ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐           │
│ │ 总用户数      │ │ 活跃用户      │ │ 停用用户      │           │
│ └──────────────┘ └──────────────┘ └──────────────┘           │
│ ┌────────────────────────────────────────────────────────┐   │
│ │ [🔍 搜索用户名、邮箱...]                                │   │
│ │ ID │ 用户名 │ 邮箱 │ 状态 │ 操作                        │   │
│ │ .. │ admin  │ ..   │ 活跃 │ [分配角色] [删除]           │   │
│ │ 分页：< 1 2 3 >                                         │   │
│ └────────────────────────────────────────────────────────┘   │
└──────────────────────────────────────────────────────────────┘
```

- **组件与交互**：
  - 顶部：`h1`「用户管理」+ 副标题「管理系统用户账号」；右侧主按钮「添加用户」（Plus 图标）。
  - 统计卡片（`md:grid-cols-3`）：总用户数、活跃用户（绿色）、停用用户（灰色）。
  - 搜索框：`placeholder="搜索用户名、邮箱..."`，输入防抖后触发搜索并回到第 1 页。
  - 表格列：`ID`、`用户名`、`邮箱`、`状态`（`Badge`：活跃 `default` / 停用 `secondary`）、`操作`（ghost 图标按钮：「分配角色」ShieldCheck、「删除」红色 Trash2；真实模式显示「分配角色」）。加载中显示「加载中...」行，空态显示「暂无数据」行；底部分页 `Pagination`。
  - 弹窗：`添加用户`（username / email / password，取消 / 创建，提交中禁用）、`分配角色`（勾选角色，取消 / 保存）、`确认删除`（`AlertDialog`，确认按钮亮红）。
- **权限显隐**：
  - 菜单入口：`user:list` 控制「系统管理 → 用户管理」是否显示；所有系统管理子项被隐藏时父菜单隐藏（`DashboardLayout.tsx`）。
  - 写操作按钮：设计按 PRD §7.3 以权限码隐藏（`user:create` / `role:assign` / `user:delete`）；**现状**系统管理页面按钮未包 `<PermGate>`，越权由后端 403 → `alert('权限不足')` 拦截，按钮级隐藏列为后续补齐项（见 Review Focus）。
  - 列表查询/展示按 `user:list` 控制。

## 四、数据库设计

### 4.1 概念模型（类图）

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
    }
    class UserService {
        +create_user(data UserCreate) User
        +update_user(user_id int, data UserUpdate) User
        +assign_roles(user_id int, role_ids list) User
        +delete_user(user_id int) None
    }
    UserService ..> User : 管理
    User "0..*" -- "0..*" Role : user_roles
    Role "0..*" -- "0..*" Permission : role_permissions
```

### 4.2 物理模型（ER 模型）

```mermaid
erDiagram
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
    USERS ||--o{ USER_ROLES : "拥有"
    ROLES ||--o{ USER_ROLES : "被分配"
    ROLES ||--o{ ROLE_PERMISSIONS : "包含"
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : "被包含"
```

### 4.3 表结构

#### users

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|---|---|---|---|---|
| id | BIGINT（SQLite 为 INTEGER 变体） | PK，自增 | — | 主键 |
| username | VARCHAR(50) | NOT NULL, UNIQUE, INDEX | — | 用户名（PRD §2.4 要求编辑接口可改；当前 `UserUpdate` 未含该字段，见 README §6 #7） |
| email | VARCHAR(100) | NOT NULL, UNIQUE, INDEX | — | 邮箱 |
| hashed_password | VARCHAR(255) | NOT NULL | — | bcrypt 密码哈希 |
| is_active | BOOLEAN | NOT NULL | TRUE | 是否启用 |
| is_superuser | BOOLEAN | NOT NULL | FALSE | 是否超级管理员（绕过全部权限校验） |
| last_login | DATETIME | NULL | NULL | 最后登录时间（auth 登录时更新） |
| created_at | DATETIME | NOT NULL | now() | 创建时间 |
| updated_at | DATETIME | NOT NULL | now() | 更新时间 |

#### user_roles

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|---|---|---|---|---|
| user_id | BIGINT | PK, FK → `users.id` ON DELETE CASCADE | — | 用户 ID |
| role_id | BIGINT | PK, FK → `roles.id` ON DELETE CASCADE | — | 角色 ID |

> 复合主键 `(user_id, role_id)` 天然防重复；`User.roles` 关系 `lazy="selectin"`。

#### roles / permissions / role_permissions

字段见 `role-plan.md` 与 `permission-plan.md`（本模块只读用于角色分配与 `RoleRead` 返回）。

### 4.4 索引与约束

- `users.username`：唯一 + 索引；`users.email`：唯一 + 索引。
- `user_roles` 外键 DDL 声明 `ON DELETE CASCADE`；**运行时说明**：`UserService.delete_user` 调用 `BaseRepository.delete_by_id`（Core DELETE，无 ORM 级联）且默认 SQLite 未开启 `PRAGMA foreign_keys=ON`，当前删除用户不会清理 `user_roles` 行（已知缺口，见 README §6 #9）。
- `User.roles` 使用 `selectin` 立即加载，列表/详情返回时避免 N+1。

## 五、Review Focus（验收关注点）

- 创建用户：用户名重复 → 400「用户名已存在」；邮箱重复 → 400「邮箱已存在」；响应不带 `hashed_password`。
- 编辑用户：`email` 改成自己当前的邮箱应允许；改成他人邮箱 → 400「邮箱已存在」；`username` 当前不可通过 `UserUpdate` 修改（PRD §2.4 要求可改，属已知差异 / 待补齐，见 README §6 #7）；`password` 为 `None` 时不覆盖原密码。
- 删除用户走 `delete_by_id`，当前不会级联清理 `user_roles`（DDL 声明 CASCADE 但运行时未生效，已知缺口，见 README §6 #9）。
- 分配角色传入不存在的 `role_ids` → 30002「有部分角色不存在」；传空数组 `[]` 应清空该用户角色并成功。
- `PUT /users/{id}/roles` 需 `role:assign`（不是 `user:update`）；`GET /users/{id}/roles` 需 `user:list`。
- `/users/me` 仅需登录：无 `user:list` 的 viewer 也能拿到自己的 `UserRead`。
- `/users/search` 与 `/users/me` 路由不能被 `/{user_id}` 抢先匹配；`user_id` 非整数返回参数校验错误。
- `is_active` 置 false 后，该用户已有 token 再次访问应返回 401「账号已被禁用」。
- 系统管理页面写操作按钮的按钮级 `<PermGate>` 隐藏（PRD §7.3）为已知待补齐项；当前越权由后端 403 + `alert('权限不足')` 拦截。
