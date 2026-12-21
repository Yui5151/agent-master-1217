# RBAC 授权功能 · 开发文档（总览）

> 读者：未参与本次开发的辰光 Agent 平台成员、后续维护人员。
> 分支：`rbac-v2`。本文档目录（`docs/implements/rbac/`）记录**代码实现现状**；
> 设计意图见 `docs/design/plans/`（permission-plan / role-plan / user-plan / auth-plan）与
> 需求依据 `docs/prd/PROJECT_SPEC_V2.md`（§1.2 / §4.1–4.4 / §5 权限码权威表 / §8 验收）。
> 内容以 `src/` 实际代码核对为准，与设计的差异在各分册「与设计文档的差异」一节列出。

## 1. 模块职责

RBAC（Role-Based Access Control）闭环由四个后端模块 + 一个门禁实现点 + 一处基础设施改动构成：

| 组成 | 位置 | 职责 |
|---|---|---|
| user 模块 | `src/modules/user/` | 用户账号 CRUD、用户—角色分配、编辑/删除的超管保护与自我保护 |
| role 模块 | `src/modules/role/` | 角色 CRUD、角色—权限分配（整体替换） |
| permission 模块 | `src/modules/permission/` | 权限项 CRUD + 权限码格式校验 |
| auth 模块 | `src/modules/auth/` | 登录签发 JWT、查询当前用户有效权限码 |
| 门禁 `guard.py` | `src/modules/permission/guard.py` | RBAC 授权的**唯一**实现点：D2 通配匹配、有效权限码展开、路由级 `require_permission` 依赖工厂 |
| 数据库外键开关 | `src/infra/database.py` | SQLite 连接级 `PRAGMA foreign_keys=ON`，使 DDL 声明的级联删除在运行时真正生效 |

数据模型（多对多授权链）：

```
users ──(user_roles)── roles ──(role_permissions)── permissions
```

请求侧：JWT（`Authorization: Bearer <token>`，HS256，30 分钟）→ `get_current_user`（`src/core/deps.py`）→
`require_permission("module:action")` 门禁 → 路由处理器。

## 2. 分层架构

五件套分层（api → service → repository → model）加门禁：

```
请求
 ├─ FastAPI 路由层  src/modules/*/api.py        声明式挂载 dependencies=[Depends(require_permission(code))]
 ├─ 门禁           src/modules/permission/guard.py
 │    ① get_current_user：401 语义（未登录 / token 过期 / 用户不存在 / 账号禁用）
 │    ② is_superuser → 直接放行（D3 超管绕过）
 │    ③ permission_granted：精确码 / 模块通配 module:* / 全量 *:*（D2 三规则）
 │    ④ 未命中 → BizException(403, "权限不足")（D4）
 ├─ 业务层         src/modules/*/service.py      资源不存在、重复、格式等校验，抛 BizException(业务码, 文案)
 ├─ 数据访问层     src/modules/*/repository.py   BaseRepository[T]（CRUD + get_page 分页搜索）
 └─ ORM 层         src/modules/*/model.py        users / roles / permissions + 两张关联表
```

**门禁判定顺序与优先级（实现要点）**：

1. FastAPI 依赖解析先执行 `get_current_user`：匿名 / token 失效 → 业务码 401（HTTP 200 + `{"code":401,...}`，401 归一，见 PRD V2 §4.4）；
2. `is_superuser` 绕过（D3），超管不查任何角色/权限；
3. 展开该用户全部角色的权限码并集（`effective_permission_codes`，`selectin` 已加载、无额外查询），按 D2 三规则匹配；
4. 未命中 → 403「权限不足」。

**门禁拒绝优先于参数校验**：路由级 `dependencies` 先于请求体解析执行，因此匿名或无权限请求携带非法 body 时，先返回 401/403，而不是 422 参数校验错误（PRD §4.1 Review 关注点，已由测试 `test_rbac.py` 覆盖）。

## 3. 基础设施改动：SQLite 外键开关（`src/infra/database.py`）

**背景缺口**：`user_roles` / `role_permissions` 两张关联表的外键在 DDL 中声明 `ON DELETE CASCADE`（见 `docs/design/db/DATABASE_DESIGN.md` §6.1），
但 SQLite 默认**不检查外键**，此前删除角色 / 权限 / 用户后关联行残留；SQLite 会复用自增主键，
新建记录可能拿到已删除记录的编号，使用户意外获得权限（`test_rbac_integrity.py` 的 `test_revoked_role_grants_nothing_when_id_is_reused` 即回归此场景）。

**现状修复**：`database.py` 对 SQLite 方言注册引擎连接事件，每个新连接执行 `PRAGMA foreign_keys = ON`：

- 事件仅当 `engine.dialect.name == "sqlite"` 时注册；**MySQL 路径不受影响**（MySQL 默认执行外键动作，无需 PRAGMA）；
- 此后删除用户 / 角色 / 权限时，`BaseRepository.delete_by_id`（Core DELETE）会由数据库级联清理关联行，
  与 `docs/design/db/DATABASE_DESIGN.md` §6.1 的删除规则一致；
- 验证方式：`test/test_rbac_integrity.py` 的 4 个完整性用例（删除角色清 `user_roles`+`role_permissions`、删除权限清 `role_permissions`、删除用户清 `user_roles`、主键复用不授权）。

> 维护提示：不要移除该 PRAGMA 注册；若切换 `DATABASE_URL` 到 MySQL，事件不会注册，行为也天然正确，无需改代码。

## 4. 401 归一（PRD V2 §4.4）

`src/utils/jwt_utils.py` 中 `oauth2_scheme = OAuth2PasswordBearer(..., auto_error=False)`：
缺 token 头不再走 FastAPI 原生 HTTP 401，而是由 `get_current_user`（`src/core/deps.py`）统一抛 `BizException(401)`，
归一为 **HTTP 200 + `{"code": 401, "message": "未登录或 token 已过期"}`** 单通道。
三种 401 文案：未登录/token 过期、用户不存在、账号已被禁用。

## 5. 文件清单

### 本次授权功能涉及的后端文件

| 文件 | 说明 |
|---|---|
| `src/modules/permission/guard.py` | 门禁唯一实现点：`permission_granted` / `effective_permission_codes` / `require_permission` / `is_valid_permission_code` / `STAR="*:*"` |
| `src/modules/permission/service.py` | 创建权限时格式校验（30002）；删除前查存在（40003） |
| `src/modules/permission/{api,model,schema,repository}.py` | 权限项 CRUD 五件套 |
| `src/modules/role/{api,model,schema,repository,service}.py` | 角色 CRUD + 分配权限；`role_permissions` / `user_roles` 关联表定义在 `role/model.py` |
| `src/modules/user/{api,model,schema,repository,service}.py` | 用户 CRUD + 分配角色；编辑/删除的 operator 注入与保护规则 |
| `src/modules/auth/{api,schema,service}.py` | 登录、`GET /auth/permissions` |
| `src/infra/database.py` | 引擎 + SQLite 外键 PRAGMA + `get_db` |
| `src/core/deps.py` | `get_current_user`（401 归一）、`PageParams` |
| `src/utils/jwt_utils.py` | `encode_jwt` / `verify_jwt` / `oauth2_scheme(auto_error=False)` |
| `src/core/exceptions.py` | `BizException` + 全局异常处理器（业务异常 → HTTP 200 + 业务 code） |

### 测试

| 文件 | 覆盖 |
|---|---|
| `test/test_rbac.py` | D2 三规则、多角色并集、401 归一、`/auth/permissions`、`PUT /users/{id}`、全模块门禁冒烟、通配放行、授权即时生效、agent 回滚门禁 |
| `test/test_rbac_integrity.py` | 删除后关联表零残留、主键复用不授权（外键 PRAGMA 修复的回归） |
| `test/test_permission_code_format.py` | 权限码格式校验：10 种非法码 → 30002、合法码通过、通配码合法 |
| `test/test_jwt.py` | JWT 编解码（基线） |

验证基线：`pytest test/ -q` → **42 passed, 1 skipped**（skip 为 MinIO 不可用用例）。

### 本目录文档分册

| 文件 | 内容 |
|---|---|
| [guard.md](guard.md) | 门禁实现：判定顺序、D2 规则、权限码格式正则、业务码 403 |
| [auth.md](auth.md) | 登录认证、`/auth/permissions`、401 归一 |
| [user.md](user.md) | 用户 CRUD、角色分配、operator 注入（超管保护 / 自我保护） |
| [role.md](role.md) | 角色 CRUD、分配权限、业务码 30001–30003 |
| [permission.md](permission.md) | 权限项 CRUD、权限码格式校验（30002）、权限码权威表 |

## 6. 权限码权威表（PRD V2 §5.1，与 `init_data.py:PERM_DEFS` 一致，共 24 行）

| 模块 | 权限码 |
|---|---|
| 用户 | `user:list`、`user:create`、`user:update`、`user:delete` |
| 角色 | `role:list`、`role:create`、`role:update`、`role:delete`、`role:assign` |
| 权限 | `permission:list`、`permission:manage` |
| 业务模块 | `agent:list/manage`、`model:list/manage`、`provider:list/manage`、`prompt:list/manage`、`knowledge:list/manage`、`tool:list/manage` |
| 全量 | `*:*`（虚拟码：超管 `/auth/permissions` 返回它；也可作为真实权限行授予管理型角色） |

内置角色授权矩阵（`init_data.py:ROLE_PERM_MATRIX`，与 PRD §5.2 一致）：
`admin` → `*:*`；
`operator` → `agent:list/manage`、`model:list`、`provider:list`、`prompt:list`、`knowledge:list/manage`、`tool:list/manage`（不含 user/role/permission 管理）；
`viewer` → 9 个 `:list` 码（user/role/permission/agent/model/provider/prompt/knowledge/tool）。
超管账号 `admin / 123456` 设 `is_superuser=True`，走 D3 绕过，不依赖角色授权。
