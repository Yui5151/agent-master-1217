# 认证模块设计计划书（auth）

> **For agentic workers:** 本文件是设计计划书，只描述设计决策与验收点，不包含任何代码。

**Goal:** 为辰光 Agent 平台提供统一登录认证（验证码 + 用户名 + 密码 → JWT）与「当前登录用户有效权限码」查询，并作为所有受保护接口的 401 认证入口。

**Architecture:** 前后端分离（非单体）。前端 React SPA 调用 `POST /api/v1/auth/login` 获取 JWT Bearer token；后端 FastAPI 由 `src/core/deps.py:get_current_user` 校验 token；`auth` 模块无独立数据表，复用 `user` 模块 Repository 与 `captcha` 模块 Service；`GET /api/v1/auth/permissions` 经 `permission/guard.py:effective_permission_codes` 聚合角色权限码。

**Tech Stack:** Python 3.13 + FastAPI + Pydantic v2 + SQLAlchemy 2.0（async）+ Redis（开发 fakeredis）+ JWT（HS256）+ bcrypt；前端 React 19 + TypeScript + Vite + React Router v7 + Tailwind CSS v4 + shadcn/ui。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（§1.1、§4.2、§4.3、§4.4）；`docs/PROJECT_SPEC.md`（V1）

## Global Constraints

- 前后端分离（非单体）；前端 React 生态仅 PC Web，无移动端（鸿蒙 / Android / iOS）、无微信小程序；后端 Python + FastAPI + SQLAlchemy + Pydantic。
- 路由前缀 `/api/v1`；统一响应 `ResponseSchema{code, message, data}`；业务异常 `BizException(code, message)` → HTTP 200 + 业务 code。
- 认证：JWT 放 `Authorization: Bearer <token>`，30 分钟过期；认证失败统一业务码 401。
- 授权：路由声明式 `Depends(require_permission("module:action"))`；D2 匹配语义（精确 / `module:*` / `*:*`）；超管 `is_superuser` 绕过（D3）；越权 403 `权限不足`（D4）；前端无权限隐藏（D5）。
- 数据模型：SQLAlchemy 2.0 类型化 ORM，继承 `BaseModel`（`id` / `created_at` / `updated_at`）。
- 不做：权限缓存、记录级数据权限、审计日志落地、API Key、多租户。
- 本阶段只产出设计文档，不写代码。

## 一、模块职责与范围

**负责：**

- 登录用例编排：校验验证码（委托 captcha 模块）→ 按用户名查用户 → 校验 `is_active` → 校验密码 → 更新 `last_login` → 签发 JWT（payload `{sub: str(user.id), username, email}`，HS256，30 分钟）。
- `GET /api/v1/auth/permissions`：返回当前登录用户的有效权限码；超管返回 `["*:*"]`，普通用户返回去重排序后的角色权限码并集。
- 承载 `get_current_user` 的 401 语义（未登录 / token 过期 / 用户不存在 / 账号被禁用）。

**不负责：**

- 验证码的生成与 Redis 存储（captcha 模块）、用户 CRUD（user 模块）、权限码匹配与依赖工厂（permission/guard.py）、角色/权限分配（role / user 模块）。
- 不建独立数据表：登录信息由 `users` 表承载。

## 二、架构设计

### 2.1 总体架构定位

前后端分离（非单体）：本模块只提供后端 JSON API；前端由 `/login` 页面（`app/src/pages/Login.tsx`）经服务层 `app/src/services/api/auth.ts` 调用。仅 PC Web，无移动端、无小程序端。

### 2.2 后端文件与职责

| 文件 | 职责 |
|---|---|
| `src/modules/auth/api.py` | 路由前缀 `/auth`：`POST /login`（公开）、`GET /permissions`（仅登录）；依赖注入 `AuthService`（`get_db` + `get_redis_client`） |
| `src/modules/auth/schema.py` | `LoginRequest{username, password, captcha_key, captcha_code}`、`TokenResponse{access_token, token_type="bearer"}` |
| `src/modules/auth/service.py` | `AuthService(db, redis).login(data)` 编排登录流程；校验顺序与业务错误码 |
| `src/core/deps.py` | `get_current_user`：从 `Authorization: Bearer` 解析 JWT → `db.get(User, user_id)` → 校验存在与 `is_active` |
| `src/utils/jwt_utils.py` | `encode_jwt` / `verify_jwt` / `oauth2_scheme`（`OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)`） |
| `src/utils/password_utils.py` | `verify_password`（bcrypt 校验） |

**协作依赖：**

- `src/modules/captcha/service.py:CaptchaService.verify_captcha`
- `src/modules/user/repository.py:UserRepository.get_by_username / update`
- `src/modules/permission/guard.py:effective_permission_codes`

### 2.3 接口清单与权限

| 方法 | 路径 | 权限 | 请求体 | 响应 `data` | 说明 |
|---|---|---|---|---|---|
| POST | `/api/v1/auth/login` | 公开 | `LoginRequest` | `TokenResponse` | 登录并签发 token |
| GET | `/api/v1/auth/permissions` | 仅需登录（`get_current_user`，不挂权限码） | — | `string[]` | 超管 `["*:*"]`；普通用户排序后的权限码并集 |

> 公开路由（PRD §4.2）：`POST /auth/login` 是唯一不挂 `require_permission` 的业务写接口；`GET /auth/permissions` 仅校验登录态。

### 2.4 登录时序

```mermaid
sequenceDiagram
    participant B as 浏览器（Login.tsx）
    participant API as FastAPI /auth/login
    participant CS as CaptchaService
    participant R as Redis
    participant US as UserRepository
    participant DB as users 表
    participant J as jwt_utils

    B->>API: POST /auth/login {username, password, captcha_key, captcha_code}
    API->>CS: verify_captcha(key, code)
    CS->>R: GET captcha:{key}
    alt 不存在 / 过期
        CS-->>API: BizException 10001 验证码不存在或已过期
    else 不一致
        CS-->>API: BizException 10002 验证码错误
    else 通过
        CS->>R: DEL captcha:{key}
    end
    API->>US: get_by_username(username)
    US->>DB: SELECT ... WHERE username = ?
    alt 用户不存在
        API-->>B: 10002 用户不存在
    else is_active = false
        API-->>B: 10004 用户已被禁用
    else 密码错误
        API-->>B: 10003 密码错误
    end
    API->>DB: UPDATE users SET last_login = now()
    API->>J: encode_jwt({sub: str(id), username, email})
    J-->>API: access_token（HS256，30 分钟）
    API-->>B: ResponseSchema{code:200, data:{access_token, token_type:"bearer"}}
```

### 2.5 认证依赖（get_current_user）流程

- 缺少 Authorization 头 / token 解析失败 / 过期 → `BizException(401, "未登录或 token 已过期")`。
- token 指向用户不存在 → `BizException(401, "用户不存在")`。
- 用户 `is_active=false` → `BizException(401, "账号已被禁用")`。
- 备注：`oauth2_scheme` 设 `auto_error=False`，缺 token 头时也走上述统一业务码 401（PRD §4.4）。

### 2.6 前端架构

| 路由 | 页面 | 服务 | 说明 |
|---|---|---|---|
| `/login` | `app/src/pages/Login.tsx` | `app/src/services/api/auth.ts`（`apiAuthService.getCaptcha / login / logout / isLoggedIn`） | 居中卡片式登录；已登录自动跳 `/`；表单字段：用户名 / 密码 / 验证码；验证码图片点击刷新；错误提示区；提交中禁用 |
| 受保护路由 | `app/src/components/AuthGuard.tsx` | `authService.isLoggedIn()` | 无 token 跳 `/login` |
| 全局 | `app/src/services/permission.ts` | `loadPermissions()` / `resetPermissions()` | 登录成功 `void loadPermissions()`；登出 `resetPermissions()` |
| 全局 | `app/src/services/api/client.ts` | `apiClient` | HTTP 401 或业务码 401 → 移除 token → `window.location.href = '/login'`；业务码 403 → `alert('权限不足')` 不跳登录 |

### 2.7 模块依赖

- 上游依赖：captcha、user（Repository）、permission（`guard.effective_permission_codes`）。
- 被依赖：所有需要认证的模块都经 `deps.get_current_user` / `guard.require_permission` 间接依赖认证语义；前端 `DashboardLayout` 依赖 `GET /auth/permissions`。
- 无循环依赖：`auth → permission.guard`；`guard → core.deps / user.model`，不反向 import auth。

## 三、UI 设计（页面设计）

- 静态原型：`docs/ui/` 下 9 个 HTML 原型未包含登录页，登录页以 `app/src/pages/Login.tsx` 现有实现为准，视觉沿用 `docs/design/ui/ChenguangAgentDesign.md` 设计系统（主色 `#2C3E50`、强调 `#EFA47F`、辅助 `#1ABC9C`、卡片圆角 4px、Inter 字体）。
- 布局（PC Web）：

```
┌──────────────────────────────────────────────┐
│              [Logo] 辰光 Agent                │
│          企业级智能Agent管理平台               │
│   ┌──────────────────────────────────────┐   │
│   │ 登录                                  │   │
│   │ 使用您的账户登录平台                   │   │
│   │ 用户名  [输入框]（User 图标）          │   │
│   │ 密码    [输入框]（Lock 图标）          │   │
│   │ 验证码  [输入框] [验证码图片] [刷新]   │   │
│   │ [错误提示区]                          │   │
│   │ [ 登录 / 登录中... ]                  │   │
│   └──────────────────────────────────────┘   │
│        © 2025 辰光 Agent. All rights reserved │
└──────────────────────────────────────────────┘
```

- 组件与交互：
  - 卡片容器：`Card`（shadow-xl），标题「登录」，描述「使用您的账户登录平台」。
  - 用户名 / 密码输入框：左侧图标（User / Lock），`autoComplete` 分别为 `username` / `current-password`，提交中禁用。
  - 验证码：4 位输入（`maxLength=4`）；右侧 112×40 验证码图（点击刷新）+ 刷新图标按钮（加载时旋转）；下方提示「点击验证码图片可刷新」；`USE_MOCK` 模式下显示前端生成的 mock 验证码（划线样式）。
  - 提交校验：用户名 / 密码为空 → 「请输入用户名和密码」；验证码为空 → 「请输入验证码」。
  - 登录失败：错误信息显示在表单红色提示区（`bg-red-50`），并自动刷新验证码。
  - 已登录访问 `/login` 直接 `navigate('/', { replace: true })`；登录成功同样跳转 `/`。
- 权限显隐：登录页对未登录用户公开，无权限门禁；登录后菜单显隐见 `README.md §4` 与各业务模块计划书。

## 四、数据库设计

### 4.1 概念模型（类图）

本模块无自有实体；读取 `User` 并更新其 `last_login`，经 `Role` / `Permission` 聚合出有效权限码。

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
        +list~Permission~ permissions
    }
    class Permission {
        +int id
        +str code
        +str name
    }
    class AuthService {
        +login(data LoginRequest) TokenResponse
    }
    AuthService ..> User : 查询 / 更新 last_login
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

### 4.3 涉及表字段（本模块相关）

#### users

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|---|---|---|---|---|
| id | BIGINT（SQLite 为 INTEGER 变体） | PK，自增 | — | 主键 |
| username | VARCHAR(50) | NOT NULL, UNIQUE, INDEX | — | 登录名 |
| email | VARCHAR(100) | NOT NULL, UNIQUE, INDEX | — | 邮箱 |
| hashed_password | VARCHAR(255) | NOT NULL | — | bcrypt 密码哈希 |
| is_active | BOOLEAN | NOT NULL | TRUE | 是否启用；false 禁止登录 |
| is_superuser | BOOLEAN | NOT NULL | FALSE | 超管，绕过所有权限码（D3） |
| last_login | DATETIME | NULL | NULL | 登录成功时更新为 `datetime.now()` |
| created_at | DATETIME | NOT NULL | now() | 创建时间 |
| updated_at | DATETIME | NOT NULL | now() | 更新时间 |

> `roles` 关系为 `lazy="selectin"`，经 `user_roles` 多对多加载；`Role.permissions` 同样 `selectin`。

#### roles / permissions / user_roles / role_permissions

字段定义见 `user-plan.md`、`role-plan.md`、`permission-plan.md`；本模块只读。

### 4.4 其他持久化（非关系表）

- Redis 验证码键（由 captcha 模块写入、登录时消费）：`captcha:{uuid}` → 4 位验证码，TTL 300s，校验成功即删除（详见 `captcha-plan.md`）。
- JWT 无服务端存储（无状态）：payload `sub`（用户 id 字符串）、`username`、`email`；HS256；过期 30 分钟。

## 五、Review Focus（验收关注点）

- 验证码一次性：同一 `captcha_key` 校验成功后立即删除；重放应返回 10001「验证码不存在或已过期」。
- 验证码比较大小写不敏感（`stored_code.lower() != code.lower()`）。
- 用户被禁用（`is_active=false`）时即使口令正确也不签发 token（业务码 10004）；已签发 token 再访问应返回 401「账号已被禁用」。
- 登录失败语义区分：用户不存在 10002 / 密码错误 10003 / 用户已被禁用 10004 / 验证码错误 10002（captcha 域）。
- 登录响应不得泄露 `hashed_password`；`UserRead` 仅含 `id / username / email / is_active`。
- `GET /auth/permissions`：超管返回 `["*:*"]`；普通用户返回去重排序后的有效权限码集合；未登录返回 401。
- JWT `sub` 必须为字符串；过期或签名错误统一 401「未登录或 token 已过期」；缺少 Authorization 头同样 401。
- 登录成功更新 `last_login`；密码 / 权限变更立即生效（V2 不做缓存）。
- 前端：401（HTTP 或业务码）清 token 跳 `/login`；登录失败自动刷新验证码；已登录访问 `/login` 重定向 `/`。
