# 角色模块（role）

> 位置：`src/modules/role/`。职责：角色 CRUD、「角色—权限」关系维护（经 `role_permissions`
> 关联表整体替换）；是 RBAC 授权的核心载体（用户 → 角色 → 权限码）。
> `role_permissions` 与 `user_roles` 两张关联表均定义在 `src/modules/role/model.py`。

## 1. 接口清单

> 路由声明顺序：`/search` 在 `/{role_id}` 之前声明，避免被路径参数吞掉。

| 方法 | 路径 | 权限码 | 请求 | 响应 `data` | 说明 |
|---|---|---|---|---|---|
| GET | `/api/v1/roles/search` | `role:list` | query `page, page_size, keyword` | `PageResult<RoleRead>` | 分页搜索（搜 `name`、`code`） |
| POST | `/api/v1/roles` | `role:create` | `RoleCreate{code, name, description?}` | `RoleRead` | 创建角色；`code` 重复 → 30001 |
| GET | `/api/v1/roles/{role_id}` | `role:list` | — | `RoleRead`（含嵌套 `permissions`） | 角色详情 |
| GET | `/api/v1/roles/` | `role:list` | — | `RoleRead[]` | 角色列表 |
| PUT | `/api/v1/roles/{role_id}` | `role:update` | `RoleUpdate{name?, description?}` | `RoleRead` | 更新名称/描述；`code` 不可改 |
| DELETE | `/api/v1/roles/{role_id}` | `role:delete` | — | `null` | 删除角色（级联清关联行） |
| PUT | `/api/v1/roles/{role_id}/permissions` | `role:assign` | `RoleAssignPermissions{permission_ids}` | `RoleRead` | 给角色分配权限（整体替换） |

## 2. 关键实现说明

### 2.1 分配权限（`assign_permissions`，`PUT /roles/{id}/permissions`）

1. 查角色，不存在 → 30002「角色不存在」；
2. `PermissionRepository.get_by_ids(permission_ids)` 批量查；
3. 查到数量 ≠ 传入数量 → 30003「权限 ID 列表中包含无效 ID」；
4. `role.permissions = permission_list` **整体替换**（旧授权全部移除，不是追加）；
5. `repo.update`（flush + refresh）→ 返回带新权限列表的 `RoleRead`。

传空数组 `[]` 即清空该角色全部权限。分配使用 `role:assign` 而非 `role:update`
（PRD §5.1 将「给用户分配角色、给角色分配权限」统一归 `role:assign`，可查不可改的分权由此实现：
只持 `role:list` 的角色调用写接口 → 403）。

### 2.2 删除角色与级联

`delete_role` 先 `get_role`（不存在 → 30002）再 `repo.delete_by_id`（Core DELETE）。
`role_permissions.role_id` 与 `user_roles.role_id` 外键 DDL 均声明 `ON DELETE CASCADE`；
**运行时已生效**：`src/infra/database.py` 对 SQLite 注册 `PRAGMA foreign_keys=ON`，
删除角色后两张关联表指向该角色的行由数据库级联删除，无孤儿残留
（回归测试 `test_rbac_integrity.py::test_delete_role_removes_user_and_permission_links`，
及主键复用不授权用例 `test_revoked_role_grants_nothing_when_id_is_reused`）。

### 2.3 内置角色授权矩阵（`init_data.py:ROLE_PERM_MATRIX`，幂等种子）

| 角色 code | 名称 | 权限码 |
|---|---|---|
| admin | 管理员 | `*:*` |
| operator | 运营人员 | `agent:list`、`agent:manage`、`model:list`、`provider:list`、`prompt:list`、`knowledge:list`、`knowledge:manage`、`tool:list`、`tool:manage` |
| viewer | 只读观察者 | 9 个 `:list` 码（user/role/permission/agent/model/provider/prompt/knowledge/tool） |

> 超管账号 `admin / 123456` 设 `is_superuser=True`，走 D3 绕过，不依赖角色授权；
> `init_data.py` 幂等，修改矩阵后需重建数据库（`bootstrap_db.py` 备份重建）才能同步。

## 3. 业务错误码（统一 `BizException(code, message)` 业务码）

| 业务码 | 文案 | 触发条件 |
|---|---|---|
| 30001 | 角色编码已存在 | 创建时 `code` 重复 |
| 30002 | 角色不存在 | 详情 / 更新 / 删除 / 分配权限目标不存在 |
| 30003 | 权限 ID 列表中包含无效 ID | `permission_ids` 中存在无效权限 ID |
| 403 | 权限不足 | 门禁不通过（`require_permission`，见 guard.md） |

## 4. 与设计文档的差异

| 项 | 设计（role-plan.md §2.3） | 现状 | 说明 |
|---|---|---|---|
| 业务错误码形态 | role-plan.md 按「历史现状」记录：service 曾以位置参数传文案字符串，实际响应 `code` 字段为文案、`message` 为默认「业务异常」（该文档标注的缺陷，README §6 #8） | 已统一为 `BizException(code, message)` 数字业务码 30001/30002/30003，HTTP 200 + 正确 `code`/`message` | 本轮代码修复项；role-plan.md 的缺陷记录未同步，实现侧行为以本文为准 |
| 级联删除 | role-plan.md §4.4 描述为「删除角色不会清理关联表（已知缺口，README §6 #9）」 | 缺口已由 `database.py` SQLite `PRAGMA foreign_keys=ON` 修复，删除角色级联清理 `user_roles` / `role_permissions` | 设计文档未同步（本轮不修改该计划书） |
