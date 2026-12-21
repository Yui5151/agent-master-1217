# 用户模块（user）

> 位置：`src/modules/user/`。职责：用户账号 CRUD、用户—角色分配（经 `user_roles` 关联表，
> 表定义在 `src/modules/role/model.py`）、当前登录用户查询（`GET /users/me`）、
> 编辑/删除时的 operator 注入与保护规则。

## 1. 接口清单

> 路由声明顺序：`/search`、`/me` 在 `/{user_id}` 之前声明，避免被路径参数吞掉。

| 方法 | 路径 | 权限码 | 请求 | 响应 `data` | 说明 |
|---|---|---|---|---|---|
| POST | `/api/v1/users` | `user:create` | `UserCreate{username, email, password}` | `UserRead` | 创建用户；用户名/邮箱重复 → 400 |
| GET | `/api/v1/users/search` | `user:list` | query `page, page_size, keyword` | `PageResult<UserRead>` | 分页搜索（搜 `username`、`email`） |
| GET | `/api/v1/users/me` | 仅登录（`get_current_user`，不挂权限码） | — | `UserRead` | 当前登录用户（无 `user:list` 的 viewer 也能调） |
| GET | `/api/v1/users/{user_id}` | `user:list` | — | `UserWithRolesRead` | 用户详情（含角色列表，`selectin` 加载） |
| GET | `/api/v1/users` | `user:list` | query `offset, limit` | `UserRead[]` | 用户列表 |
| PUT | `/api/v1/users/{user_id}/roles` | `role:assign` | `UserAssignRoles{role_ids}` | `UserWithRolesRead` | 给用户分配角色（整体替换） |
| GET | `/api/v1/users/{user_id}/roles` | `user:list` | — | `RoleRead[]` | 用户的角色列表 |
| PUT | `/api/v1/users/{user_id}` | `user:update` | `UserUpdate{email?, password?, is_active?}` | `UserRead` | 编辑用户（注入 operator，见 §3） |
| DELETE | `/api/v1/users/{user_id}` | `user:delete` | — | `null` | 删除用户（注入 operator，见 §3） |

## 2. 关键实现说明

- **创建用户**：`username` / `email` 各查重一次（任一重复 → 400），bcrypt `hash_password` 后入库；
  响应 `UserRead` 不含 `hashed_password`。
- **分配角色**（`assign_roles`）：查用户（不存在 → 30001）→ `RoleRepository.get_by_ids(role_ids)`
  批量查 → 数量不匹配 → 30002「有部分角色不存在」→ `user.roles = role_list` 整体替换 → `repo.update`。
  传空数组 `[]` 即清空该用户全部角色。
- **删除用户**：`repo.delete_by_id` 走 Core DELETE；`user_roles` 关联行由数据库级联清理
  （`src/infra/database.py` SQLite `PRAGMA foreign_keys=ON`，见 [README §3](README.md)），
  回归测试 `test_rbac_integrity.py::test_delete_user_removes_role_links` 覆盖。

## 3. operator 注入：超管保护与自我保护（PRD V2 2.4 / 7）

编辑（`PUT /users/{id}`）与删除（`DELETE /users/{id}`）两个端点在 `api.py` 中额外注入
`current_user: User = Depends(get_current_user)` 作为 operator 传入 service（门禁本身已保证登录，
这里取的是同一依赖解析结果，无额外查询）：

| 保护规则 | 校验点 | 业务码 | 文案 |
|---|---|---|---|
| 超管保护（改） | 目标 `is_superuser=True` 且 operator 非超管 | 403 | 无权修改超级管理员 |
| 超管保护（删） | 同上 | 403 | 无权删除超级管理员 |
| 自我保护（禁） | `is_active=False` 且目标 == operator | 400 | 不能禁用自己 |
| 自我保护（删） | 目标 == operator | 400 | 不能删除自己 |

**设计理由**：门禁只能挡「有没有权限码」，挡不住「超管用 `user:update` 把另一个超管禁用/删除导致
平台无超管」或「用户删掉自己导致无法再登录管理」——这两类越权是**操作对象**维度的，
必须在 service 层引入 operator（操作者）身份做二次判定。
注：非超管持有 `user:update`/`user:delete` 码时仍可通过门禁进入 service，再由上表规则拦截，
因此超管保护是独立于 D2 门禁的补充防线。

## 4. 业务错误码

| 业务码 | 文案 | 触发条件 |
|---|---|---|
| 400 | 用户名已存在 / 邮箱已存在 | 创建时重复 |
| 400 | 邮箱已存在 | 编辑时改成他人邮箱（排除自身 id） |
| 400 | 不能禁用自己 | `is_active=False` 作用于自己 |
| 400 | 不能删除自己 | 删除自己 |
| 403 | 无权修改超级管理员 / 无权删除超级管理员 | 非超管操作超管 |
| 404 | 用户不存在 | 详情/编辑/删除目标不存在 |
| 30001 | 用户不存在 | 分配角色时目标不存在 |
| 30002 | 有部分角色不存在 | `role_ids` 含无效角色 ID |

## 5. 与设计文档的差异

| 项 | 设计（user-plan.md / PRD §2.4） | 现状 | 说明 |
|---|---|---|---|
| 编辑用户名 | PRD §2.4 要求编辑接口支持修改用户名 | `UserUpdate` 未含 `username`，用户名暂不可改 | 待补齐项；user-plan.md 差异说明中同样标注 |
| operator 注入 | user-plan.md 未定义 | 已实现（超管保护 + 自我保护） | 超出计划书的加固项，行为符合 PRD §7 授权闭环意图；本文档首次将其成文 |
| 级联删除 | user-plan.md §4.4 描述为「运行时未开启外键、删除用户不会清理 user_roles（已知缺口）」 | 缺口已由 `database.py` 的 SQLite `PRAGMA foreign_keys=ON` 修复，`test_rbac_integrity.py` 回归通过 | 设计文档该节未同步（本轮不修改计划书）；实现侧行为以本文为准 |
