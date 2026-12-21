# 权限模块（permission）

> 位置：`src/modules/permission/`。职责：权限项（`permissions` 表）CRUD、权限码格式校验；
> 本模块另承载 RBAC 门禁实现点 `guard.py`（详见 [guard.md](guard.md)），
> 以及权限码权威表与前端匹配规则的口径。

## 1. 接口清单

> 路由声明顺序：`/search` 在 `/{permission_id}` 之前声明。

| 方法 | 路径 | 权限码 | 请求 | 响应 `data` | 说明 |
|---|---|---|---|---|---|
| GET | `/api/v1/permissions/search` | `permission:list` | query `page, page_size, keyword` | `PageResult<PermissionRead>` | 分页搜索（搜 `code`、`name`） |
| GET | `/api/v1/permissions/{permission_id}` | `permission:list` | — | `PermissionRead` | 权限详情；不存在 → 40003 |
| GET | `/api/v1/permissions/` | `permission:list` | — | `PermissionRead[]` | 全部权限列表 |
| POST | `/api/v1/permissions` | `permission:manage` | `PermissionCreate{code, name, description?}` | `PermissionRead` | 创建权限；先格式校验（30002），再查重（30001） |
| PUT | `/api/v1/permissions/{permission_id}` | `permission:manage` | `PermissionUpdate{name?, description?}` | `PermissionRead` | 更新；`code` 不可改（Schema 无该字段） |
| DELETE | `/api/v1/permissions/{permission_id}` | `permission:manage` | — | `message="permission 删除成功"` | 删除；级联清理 `role_permissions` |

## 2. 关键实现说明

### 2.1 创建权限的校验顺序（`create_permission`）

1. **格式校验**：`is_valid_permission_code(data.code)`（正则见 [guard.md §4](guard.md)），
   不合法 → 30002「权限码格式不正确，应为『模块:操作』，如 user:list」；
2. **唯一性**：`get_by_code` 命中 → 30001「权限码已存在」；
3. 入库。

先格式后唯一性的顺序使非法码永远不会进入库（避免入库后永远无法被通配码命中的死数据）。

### 2.2 删除权限与级联

`delete_permission` 先 `get_permission`（不存在 → 40003「权限不存在」，错误码常量
`ERR_PERM_NOT_FOUND`/`ERR_PERM_NOT_FOUND_MSG` 定义于 `src/core/exceptions.py`）再 `delete_by_id`。
删除后 `role_permissions` 指向该权限的行由数据库级联清理
（`src/infra/database.py` 对 SQLite 注册 `PRAGMA foreign_keys=ON`，回归测试
`test_rbac_integrity.py::test_delete_permission_removes_role_links`）。

### 2.3 权限码权威表

权限码共 24 行（17 精确码 + 各模块通配形态由 D2 规则承接 + `*:*`），
权威定义在 `docs/prd/PROJECT_SPEC_V2.md` §5.1，种子数据 `init_data.py:PERM_DEFS` 与之逐行一致。
`*:*` 为**虚拟全量码**：超管 `GET /auth/permissions` 直接返回它，不要求数据库存在该权限行；
也可作为真实权限行授予管理型角色（D2 规则下命中所有码）。

分权口径：用户侧管理模块（user/role/permission）保留细粒度多档（如 `permission:list`
可查不可改——仅持 `permission:list` 调用创建/更新/删除 → 403），
业务模块（agent 等）用 `list/manage` 两档；「测试」类接口归所属模块 `manage` 档。

## 3. 业务错误码

| 业务码 | 文案 | 触发条件 |
|---|---|---|
| 30001 | 权限码已存在 | 创建时 `code` 重复 |
| 30002 | 权限码格式不正确 | 创建时 `code` 不符合「模块:操作」格式 |
| 40003 | 权限不存在 | 详情 / 更新 / 删除目标不存在 |
| 403 | 权限不足 | 门禁不通过（见 guard.md） |

## 4. 与设计文档的差异

| 项 | 设计（permission-plan.md） | 现状 | 说明 |
|---|---|---|---|
| 权限码格式校验 | 设计计划书未定义 `is_valid_permission_code`；§2.3 业务码表无 30002 | 已实现：创建时正则校验，30002；测试 `test_permission_code_format.py`（10 种非法码 + 合法码 + 通配码共 14 例） | 实现新增的入库约束，方向与 D2「冒号前为模块名」语义一致 |
| 级联删除 | §4.4 与 §5 曾描述「删除权限不会级联清理 role_permissions（运行时未开启外键，已知缺口 README §6 #9）」 | 两处描述已同步更新为已修复现状：`database.py` 对 SQLite 注册 `PRAGMA foreign_keys=ON`（仅 sqlite 方言注册，MySQL 路径不受影响），级联删除运行时生效 | 2026-12 随本次授权功能开发修正，回归测试 `test_rbac_integrity.py` 覆盖 |
