# 门禁实现（permission/guard.py）

> 门禁是 RBAC 授权的**唯一实现点**：所有受保护路由通过 `Depends(require_permission(code))`
> 复用同一套判定逻辑，保证 D2 通配语义前后端、各模块一致。
> 位置：`src/modules/permission/guard.py`（约 90 行，无数据表）。

## 1. 提供的 API

| 符号 | 说明 |
|---|---|
| `STAR = "*:*"` | 全量通配权限码（虚拟码：超管 `/auth/permissions` 返回它；也可授给管理型角色） |
| `permission_granted(owned: set[str], code: str) -> bool` | D2 三规则判定 |
| `effective_permission_codes(user, db) -> set[str]` | 展开用户全部角色权限码并集 |
| `require_permission(code)` | FastAPI 依赖工厂，返回 `checker(user, db)` |
| `is_valid_permission_code(code) -> bool` | 权限码格式校验（正则） |

## 2. 门禁判定顺序（`require_permission`）

```
请求受保护路由（dependencies=[Depends(require_permission(code))]）
  │
  ├─ ① get_current_user（src/core/deps.py）
  │     匿名 / token 失效 → BizException(401, "未登录或 token 已过期")
  │     用户不存在      → BizException(401, "用户不存在")
  │     is_active=False → BizException(401, "账号已被禁用")
  │
  ├─ ② user.is_superuser？（D3 超管绕过）
  │     是 → 放行（不查任何角色/权限）
  │
  ├─ ③ owned = effective_permission_codes(user, db)
  │     permission_granted(owned, code)？（D2）
  │       命中 → 放行
  │
  └─ ④ 未命中 → BizException(403, "权限不足")（D4）
```

**关键实现细节（维护者必读）**：

- **门禁拒绝优先于参数校验**：路由级 `dependencies` 在 FastAPI 请求体解析之前执行，
  因此匿名/无权限请求携带非法 body 时先返回 401/403，而不是 422
  （PRD §4.1 关注点；`test_rbac.py::test_no_code_user_blocked_on_write_endpoints` 即验证该优先级）。
- **`effective_permission_codes` 无额外查询**：`User.roles` 与 `Role.permissions` 均为
  `lazy="selectin"`（`user/model.py`、`role/model.py`），`get_current_user` 内 `db.get(User, ...)`
  时关联已立即加载，本函数只做内存聚合（用户多角色取并集，去重靠 `set`）。
- **401 归一**：401 全部走 `BizException` → HTTP 200 + `{"code": 401, ...}` 单通道，
  与 403/业务码风格一致（PRD V2 §4.4；`oauth2_scheme` 已设 `auto_error=False`）。
- **V2 无权限缓存**：每次请求现展开现判定，授权变更即时生效
  （`test_rbac.py::test_permission_change_takes_effect_immediately` 验证 403→200→403 三步即时切换）。

## 3. D2 通配匹配（`permission_granted`）

三者任一命中即放行：

| 规则 | 判定 | 示例 |
|---|---|---|
| 精确 | `code in owned` | 持 `user:list` 命中 `user:list` |
| 模块通配 | `f"{code.split(':')[0]}:*" in owned` | 持 `agent:*` 命中 `agent:create` |
| 全量通配 | `"*:*" in owned` | 持 `*:*`（非超管也可）命中任意码 |

**重要语义**：同模块不同操作互不包含——持 `agent:manage` 不满足 `agent:list`，反之亦然
（`test_rbac.py::test_wildcard_match_rules` 覆盖）。

## 4. 权限码格式校验（`is_valid_permission_code`）

正则（模块名与操作名仅允许字母/数字/下划线；操作名可为 `*`）：

```
^(?:[A-Za-z0-9_]+:(?:[A-Za-z0-9_]+|\*)|\*:\*)$
```

- 合法示例：`user:list`、`agent:*`、`*:*`、`x1:y2`；
- 非法示例：`userlist`（缺冒号）、`user:`（缺操作名）、`user:list:extra`（多冒号）、
  `user:l st` / ` user:list`（空格）、`用户:查看`（非 ASCII）。

**为什么要校验**：门禁按「冒号前的部分」解析模块名做通配匹配，格式不规范的权限码
永远无法被任何 `module:*` 通配码命中，造成「已授权却被 403 拒绝」。
因此 `PermissionService.create_permission` 在创建时先做格式校验，不合法抛 **30002**。
校验放在 `permission` 模块内部（而非 `guard.py`），使权限码在入库前即被约束；
`guard.py` 提供纯函数供 service 与测试复用。

## 5. 业务错误码

| 业务码 | 文案 | 触发条件 |
|---|---|---|
| 401 | 未登录或 token 已过期 | 匿名 / token 缺失、过期、无效 |
| 401 | 用户不存在 | token 指向已删除用户 |
| 401 | 账号已被禁用 | `is_active=False` |
| 403 | 权限不足 | D2 未命中（HTTP 状态 200 + `code:403`；前端 `alert('权限不足')` 不跳登录） |

## 6. 与设计文档的差异

无。实现与 `permission-plan.md` §2.5 门禁决策流程图、`PROJECT_SPEC_V2.md` §4.1（`require_permission`
参考实现）逐条一致；新增的 `is_valid_permission_code` 属于权限码入库约束的实现手段，
设计计划书未单独定义，但与其「D2 通配以冒号前部分为模块名」的语义方向一致。
