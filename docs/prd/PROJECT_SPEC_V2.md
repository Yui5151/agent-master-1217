# 辰光Agent平台 — 需求说明书 V2（RBAC 访问控制）

> 版本：V2.0　日期：2026-12-17
> 上游文档：`docs/PROJECT_SPEC.md`（V1，已实现并通过测试）
> 本文档定义 V2 阶段需求：**RBAC 模块（认证补全 + 授权落地）**。智能助手列入 V3，本文档仅占位。

---

## 一、背景与目标

V1 已交付：RBAC 数据模型（用户-角色-权限三表 + 两个关联表）、登录认证（验证码 + bcrypt + JWT）、角色/权限管理 CRUD，以及全部业务模块（Agent / 模型 / Prompt / 知识库 / 工具）的 API 与前端页面。

但 V1 的 RBAC 只完成了"数据面"，**"控制面"缺失**。V2 补齐授权闭环：

| 用例 | 现状 | V2 目标 |
|---|---|---|
| 1.1 认证（登录） | 已实现：`POST /api/v1/auth/login`、JWT 30 分钟、`get_current_user` 依赖、前端登录页/路由守卫（现状仅 HTTP 401 通道跳登录，token 过期不发跳转，见 2.2） | **补全**：登录校验强制到所有业务路由（详见 2.1）＋ 401 语义归一（4.4） |
| 1.2 授权（权限判断） | 未实现：用户-角色-权限模型存在，但没有任何接口消费它 | **新建**：路由级权限门禁，用户只能执行其角色授权的操作 |
| 1.3 角色权限管理 | 已实现基础 CRUD（角色/权限增删改、给角色分配权限、给用户分配角色） | **纳入 V2 授权闭环**：上述管理功能全部挂权限门禁（`role:*` / `permission:*` / `user:*` / `role:assign`，见 6），由管理员角色实际可用；"分配角色给指定用户"与"分配权限给指定角色"属写操作，仅授权角色可执行 |

**非目标（Anti-goals，V2 明确不做）**：
- 记录级/数据范围授权（"某用户只能看自己创建的 Agent"）→ V3 之后
- 智能助手 → V3 单独立项
- 审计日志、API Key 级鉴权 → V3
- 多租户

---

## 二、现状盘点（需求对齐时确认的事实）

### 2.1 关键发现：业务路由普遍未挂登录校验

实际挂 `Depends(get_current_user)` 的端点只有 2 个：`GET /users/me`（user 模块）与知识库文档上传 `POST /{kb_id}/documents`。
**agent / model / prompt / tool / provider / role / permission 模块均未挂认证**——当前任何匿名请求均可调用 Agent CRUD、角色/权限管理等接口。
→ **V2 第一件事：所有 `/api/v1` 业务路由默认要求登录（401），再叠加权限判断（403）**。

### 2.2 既有资产

- 数据模型：`users.is_superuser`、`user_roles`、`role_permissions`、`permissions.code`（`模块:操作` 格式）均已建表并有种子数据（[init_data.py:31](../init_data.py)）
- 认证：`verify_jwt` + `oauth2_scheme`（[src/utils/jwt_utils.py](../src/utils/jwt_utils.py)）、`get_current_user`（[src/core/deps.py](../src/core/deps.py)）
- 异常体系：`BizException(code, message)` → HTTP 200 + `{"code": xxx, "message": ...}`（项目统一风格）

**401 现状为双通道**（如实描述，V2 归一）：
- **缺 token 头**：`oauth2_scheme`（`OAuth2PasswordBearer`，auto_error 默认开）在依赖解析阶段抛**原生 HTTP 401** `{"detail":"Not authenticated"}`，不进业务异常体系；
- **token 有但过期/无效**：`get_current_user` 内抛 `BizException(401)` → **HTTP 200 + `code:401`**。

连锁影响：前端 `apiClient` 的 401 跳转只命中第一通道；token 过期（第二通道）现状只抛错不跳转。V2 按 4.4 决策归一。

### 2.3 权限码体系不一致（需归一）

种子数据混用细粒度码（`user:create`）与通配码（`agent:*`、`knowledge:*`）。V2 以**本文档第五节的权限码表为权威定义**；`init_data.py` 的 `PERM_DEFS`、`ROLE_DEFS` 与角色授权按此表更新（同步项明细见 5.2 末）。

### 2.4 用户编辑接口缺失

V1 的 user 模块**没有** `PUT /users/{id}`（编辑用户资料/密码）。5.1 中的 `user:update` 若无接口消费即为悬空码 → V2 决策：**新增 `PUT /api/v1/users/{user_id}`**（修改用户名/邮箱/密码/启用状态，需 `user:update`），第六节映射表同步。

---

## 三、需求对齐结论（已确认的决策）

| # | 决策 | 说明 |
|---|---|---|
| D1 | **授权方案：路由声明式（方案A）** | 每条路由显式声明所需权限码：`dependencies=[Depends(require_permission("agent:create"))]`。边界清晰、可审计。否决的替代：B-前缀约定式（无法区分模块内细粒度操作）、C-中间件正则拦截（黑盒、路径变更即错） |
| D2 | **通配语义** | 权限码 `X` 命中规则（三者任一即放行）：用户有效权限集中存在 `X`（精确）；或存在 `X.split(":")[0] + ":*"`（模块通配）；或存在 `*:*`（全量通配，见 5.1）。**前端 `hasPermission` 使用完全相同的规则** |
| D3 | **超管绕过** | `user.is_superuser == True` 直接放行所有权限检查 |
| D4 | **越权响应** | 沿用统一风格：HTTP 200 + `{"code": 403, "message": "权限不足"}`（401 一并归一为同风格，见 4.4） |
| D5 | **前端配套** | 登录后拉取有效权限码列表，做**菜单 + 按钮级**隐藏；记录级数据权限不做 |
| D6 | **范围** | 智能助手仅写 V3 占位章节，不含设计 |

---

## 四、后端设计

### 4.1 新增依赖工厂 `require_permission`

位置：`src/core/deps.py`（或 `src/modules/permission/` 新增 `guard.py`，构建者按项目习惯定，建议 deps.py 保持轻量、放 guard.py）。

```python
def require_permission(code: str):
    """返回一个 FastAPI 依赖：校验当前用户是否持有权限码 code。

    规则：
    1. 未登录 / token 失效 → BizException(401)
    2. is_superuser        → 放行
    3. 有效权限集含 code / f"{module}:*" / "*:*" → 放行（module = code.split(":")[0]，见 D2）
    4. 否则 → BizException(403, "权限不足")
    """
    async def checker(user: User = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)):
        if user.is_superuser:
            return user
        owned = await effective_permission_codes(user, db)   # 角色→权限 展开
        module = code.split(":")[0]
        if code in owned or f"{module}:*" in owned or "*:*" in owned:
            return user
        raise BizException(code=403, message="权限不足")
    return checker
```

**有效权限集获取** `effective_permission_codes(user, db)`：
- 查询 `user.roles[*].permissions[*].code` 去重（现有 `lazy="selectin"` 已保证一次查询）
- **V2 默认不实现缓存**（角色-权限表量级小，直查足够）。备选优化留档：结果写入 fakeredis `perm:{user_id}`（TTL 5 分钟）；失效端点为 `PUT /roles/{id}/permissions`、`PUT /users/{id}/roles`、`POST/PUT/DELETE /permissions*` 三类，且需按 role_id 反查 user_roles 批量删除受影响用户的 key。注意：fakeredis 为进程内单例（[src/infra/redis_cache.py](../src/infra/redis_cache.py)），多 worker 部署时缓存互不可见（本地开发无碍）。

### 4.2 路由挂载规则

- **公开路由（不挂任何门禁）**：`GET /api/v1/captcha`、`POST /api/v1/auth/login`、`GET /health`
- **仅需登录（挂 `get_current_user`，不挂权限）**：`GET /api/v1/users/me`
- **其余全部 `/api/v1` 业务路由**：`get_current_user` + `require_permission(码)`，路由级 `dependencies=[Depends(...)]` 统一挂在 `APIRouter` 上（同模块同码的接口批量挂，降低散落感；操作不同码的接口逐条挂）

完整"接口 → 权限码"映射见**第六节接口清单**（全部业务端点约 75 个，逐一列出）。

### 4.3 新增接口：查询当前用户有效权限

```
GET /api/v1/auth/permissions
→ 200 {"code":200,"message":"success","data":["user:list","agent:*",...]}
```

- 需登录；`is_superuser` 返回 `["*:*"]`（前端按"全量"处理；注意 `*:*` 是**虚拟返回值，不要求数据库存在该权限行**）
- 非超管用户返回**已展开的精确码 + 用户角色持有的权限码原样**（前端 `hasPermission` 用与 D2 相同的规则：精确查 / `module:*` 模块放行 / `*:*` 全放行）

### 4.4 认证补全细节

1. 登录成功时刷新 `users.last_login`（已实现，[src/modules/auth/service.py](../src/modules/auth/service.py)，保持现状）
2. **401 归一**：将 `oauth2_scheme` 改为 `auto_error=False`，token 缺失/过期/无效一律在 `get_current_user` 内抛 `BizException(401, "未登录或 token 已过期")` → HTTP 200 + `code:401`，消除现状双通道（见 2.2）。
3. 被禁用账号（`is_active=False`）请求受保护接口 → 401 "账号已被禁用"（保持现状）
4. 前端配合：`apiClient` 响应处理增加"HTTP 200 且 `code===401` → 清 token + 跳登录"（与现有 HTTP 401 通道行为一致，见第七节）

---

## 五、权限码权威定义（V2）

> 格式：`模块:操作`。`init_data.py` 种子数据以此表更新。

### 5.1 权限码表

| 模块 | 权限码 | 名称 | 覆盖操作 |
|---|---|---|---|
| 用户 | `user:list` | 查看用户 | 用户查询/详情/搜索 |
| | `user:create` | 创建用户 | 新建用户 |
| | `user:update` | 修改用户 | 编辑用户信息 |
| | `user:delete` | 删除用户 | 删除用户 |
| 角色 | `role:list` | 查看角色 | 角色查询/详情 |
| | `role:create` | 创建角色 | 新建角色 |
| | `role:update` | 修改角色 | 编辑角色 |
| | `role:delete` | 删除角色 | 删除角色 |
| | `role:assign` | 分配角色/权限 | 给用户分配角色、给角色分配权限 |
| 权限 | `permission:list` | 查看权限 | 权限查询 |
| | `permission:manage` | 管理权限 | 权限增删改（低频操作，合并一档） |
| Agent | `agent:list` | 查看Agent | 列表/详情/版本列表 |
| | `agent:manage` | 管理Agent | 创建/更新/删除/启停/发布/回滚 |
| 模型 | `model:list` | 查看模型 | 列表/详情 |
| | `model:manage` | 管理模型 | 增删改 |
| 供应商 | `provider:list` | 查看供应商 | 列表/详情 |
| | `provider:manage` | 管理供应商 | 增删改/测试连接 |
| Prompt | `prompt:list` | 查看Prompt | 列表/详情/版本列表 |
| | `prompt:manage` | 管理Prompt | 创建/更新/删除/发布/回滚 |
| 知识库 | `knowledge:list` | 查看知识库 | 知识库/文档/分段查询 |
| | `knowledge:manage` | 管理知识库 | 增删改配置、上传/删除/重试文档、编辑/删除分段、**检索测试**（执行类动作归 manage，与 tool/provider 测试口径一致） |
| 工具 | `tool:list` | 查看工具 | 列表/详情 |
| | `tool:manage` | 管理工具 | 注册/更新/删除/启用/禁用/测试 |
| 全量 | `*:*` | 全量权限 | 命中所有权限码（仅授给管理型角色；匹配规则见 D2） |

说明：用户侧管理模块（user/role/permission）保留细粒度多档，因为角色管理页需要"可查不可改"的常见分权；业务模块（agent 等）用 `list/manage` 两档，避免权限码爆炸，记录级细化留给 V3。

### 5.2 内置角色授权矩阵（V2 基线）

| 角色 | 授权 |
|---|---|
| `admin`（管理员） | 授予 `*:*` 全量码 |
| `operator`（运营人员） | `agent:list, agent:manage, model:list, provider:list, prompt:list, knowledge:list, knowledge:manage, tool:list, tool:manage`（**不含** user/role/permission 管理） |
| `viewer`（只读，V2 新增内置角色） | 全部 `*:list`（user/role/permission/agent/model/provider/prompt/knowledge/tool 共 9 码） |

> admin 用户（`admin/123456`）同时标记 `is_superuser=True`，走 D3 绕过逻辑，不依赖角色授权。

**`init_data.py` 同步项（V2 实施时落地）**：① `PERM_DEFS` 按 5.1 重写（含 `*:*`、`role:create/update/delete`、各模块 `:list/:manage`、删 `user:assign` 旧码）；② `ROLE_DEFS` 新增 `viewer`；③ operator 授权改为上表矩阵（现状 `viewer_perms` 误授给 operator，须修正）；④ 现有库重跑 `init_data.py` 因 `seed_auth` 幂等判断（已有 user 即跳过）**不会**更新旧授权，故需**删除/重建 `chenguang.db`**（或经 `bootstrap_db.py` 备份重建）后重新初始化。

---

## 六、接口 → 权限码映射清单

| 接口 | 方法 | 权限码 |
|---|---|---|
| `/api/v1/captcha` | GET/POST | 公开 |
| `/api/v1/auth/login` | POST | 公开 |
| `/api/v1/auth/permissions` | GET | 登录即可（V2 新增） |
| `/api/v1/users/me` | GET | 登录即可 |
| `/api/v1/users`（创建） | POST | `user:create` |
| `/api/v1/users/{id}`（V2 新增：编辑用户资料/密码/启用状态，见 2.4） | PUT | `user:update` |
| `/api/v1/users/search`、`/users`（列表）、`/users/{id}`、`/users/{id}/roles`（GET） | GET | `user:list` |
| `/api/v1/users/{id}/roles` | PUT | `role:assign` |
| `/api/v1/users/{id}` | DELETE | `user:delete` |
| `/api/v1/roles/search`、`/roles/`、`/roles/{id}` | GET | `role:list` |
| `/api/v1/roles`（创建） | POST | `role:create` |
| `/api/v1/roles/{id}` | PUT | `role:update` |
| `/api/v1/roles/{id}` | DELETE | `role:delete` |
| `/api/v1/roles/{id}/permissions` | PUT | `role:assign` |
| `/api/v1/permissions/*`（查询） | GET | `permission:list` |
| `/api/v1/permissions` 增/删/改 | POST/PUT/DELETE | `permission:manage` |
| `/api/v1/agents`（创建） | POST | `agent:manage` |
| `/api/v1/agents`（列表）、`/agents/{id}`、`/agents/{id}/versions` | GET | `agent:list` |
| `/api/v1/agents/{id}` PUT/DELETE | PUT/DELETE | `agent:manage` |
| `/api/v1/agents/{id}/start`、`/stop`、`/publish`、`/rollback` | POST | `agent:manage` |
| `/api/v1/models`（创建） | POST | `model:manage` |
| `/api/v1/models`（列表）、`/models/{id}` | GET | `model:list` |
| `/api/v1/models/{id}` PUT/DELETE | PUT/DELETE | `model:manage` |
| `/api/v1/providers`（创建） | POST | `provider:manage` |
| `/api/v1/providers`（列表）、`/providers/{id}` | GET | `provider:list` |
| `/api/v1/providers/{id}` PUT/DELETE、`/providers/{id}/test` | 各方法 | `provider:manage`（test） |
| `/api/v1/prompts`（创建） | POST | `prompt:manage` |
| `/api/v1/prompts`（列表）、`/prompts/{id}`、`/prompts/{id}/versions` | GET | `prompt:list` |
| `/api/v1/prompts/{id}` PUT/DELETE、`/publish`、`/rollback` | 各方法 | `prompt:manage` |
| `/api/v1/knowledge-bases`（创建） | POST | `knowledge:manage` |
| `/api/v1/knowledge-bases`（列表）、`/{kb}`、文档/分段 GET | GET | `knowledge:list` |
| `/api/v1/knowledge-bases/{kb}/retrieval-test`（检索测试，执行类动作） | POST | `knowledge:manage` |
| `/api/v1/knowledge-bases/{id}` PUT/DELETE、`/config`、文档增删重试、分段编辑删除 | 各方法 | `knowledge:manage` |
| `/api/v1/tools`（创建） | POST | `tool:manage` |
| `/api/v1/tools`（列表）、`/tools/{id}` | GET | `tool:list` |
| `/api/v1/tools/{id}` PUT/DELETE、`/enable`、`/disable`、`/test` | 各方法 | `tool:manage`（test） |

> 注：所有"测试"类接口（`tool:test` / `provider:test` / `knowledge:{kb}/retrieval-test`）均视为**执行类动作**，统一归入所属模块 `manage` 档，不设单独权限码。

---

## 七、前端设计（配套，D5）

1. **登录流程增强**：`authService.login()` 成功后，经 **`apiClient`（自动携带 Authorization 头，勿走 authService 的无 token 请求路径）** 调用 `GET /auth/permissions`，将权限码列表存入内存（或 `sessionStorage`，与 token 同生命周期）
2. **菜单控制**：`DashboardLayout` 侧边栏每项菜单绑定所需权限码（如"Agent管理"→`agent:list`），无权限项隐藏（不置灰）
3. **按钮控制**：列表页操作列的"新建/编辑/删除"按钮按第六节对应码显隐（如 Agent 列表新建按钮需 `agent:manage`）
4. **403 处理**：`apiClient` 收到 `code=403` 时提示"权限不足"（toast），不跳登录页
5. **401 处理**：`apiClient` 收到"HTTP 401（缺 token 头）"或"HTTP 200 且 `code===401`（token 过期/无效，对应 4.4 归一后的双通道）"→ 清 token + 跳 `/login`
6. 实现方式：`services/permission.ts` 提供 `hasPermission(code: string): boolean`（D2 规则：精确码直查 + `module:*` 模块放行 + `*:*` 全放行），UI 组件 `<PermGate code="agent:manage">` 条件渲染

---

## 八、验收标准

**后端（pytest，`test/test_rbac.py` 新增；"code" 均指响应体 `{"code": ...}`，HTTP 状态为 200，归一后无原生 HTTP 401）**：
1. 匿名请求任一业务接口 → `code:401`
2. 无权限用户请求 `POST /agents` → `{"code":403,"message":"权限不足"}`
3. 持 `agent:*` 通配码用户请求 `POST /agents` → `code:200`
4. 持 `*:*` 码的非超管用户请求 `POST /agents` → `code:200`（验证 D2 全量通配）；`is_superuser` 用户请求任意接口 → `code:200`（不查角色）
5. 角色/权限变更后请求即时按新授权判定（V2 无缓存，天然即时生效）
6. `GET /auth/permissions`：普通用户返回与角色授权一致的码集；超管返回 `["*:*"]`
7. 新增 `PUT /users/{id}`（见 2.4）：`user:update` 码通过、无码 403

**端到端**：
- admin 登录 → 全菜单可见，"系统管理"下 用户/角色/权限 管理页可正常增删改与分配
- 非超管的 admin 角色用户（持 `*:*`）→ 同样可操作角色权限管理功能；无相应码的角色用户操作 → 403 + 按钮隐藏
- operator 登录 → 系统管理菜单隐藏、Agent 管理全功能可用、知识库检索测试可用（持 `knowledge:manage`）；viewer 登录 → 所有列表可看、全部写操作按钮隐藏、检索测试按钮隐藏（仅持 `knowledge:list`）
- 越权调用 API（伪造 operator 请求 user 管理接口）→ `code:403`

**兼容性**：V1 全部既有测试通过；清空/重建 `chenguang.db` 后重跑 `init_data.py` 成功，且三内置角色授权与 5.2 矩阵一致（含 `*:*` 与 viewer 角色）。

---

## 九、V3 占位：智能助手

（后续单独立项，预期范围：基于已配置的 Agent 提供统一对话入口、会话管理与用量统计；本期仅记录意图，不做设计。）

---

## 十、变更记录

| 版本 | 日期 | 变更 |
|---|---|---|
| V2.0 | 2026-12-17 | 初版：RBAC 认证补全 + 路由级授权（方案A 声明式），权限码归一为 5.1 表，前端菜单/按钮级控制 |
| V2.1 | 2026-12-17 | 独立审查后修订：① 补 `*:*` 全量码进 5.1 表并纳入 D2 匹配规则，超管虚拟返回值注明非数据库行；② 如实描述 401 双通道现状，新增 4.4#2 归一决策（`auto_error=False`）+ 前端 401 处理条目；③ 明确 V2 新增 `PUT /users/{id}` 消费 `user:update` 码；④ 5.2 补充 `init_data.py` 四项同步清单与"需重建数据库"提示；⑤ 检索测试统一归 `knowledge:manage`（与 tool/provider 测试口径一致）；⑥ 缓存方案明确 V2 不实现、留档备选；⑦ 端点统计口径修正（实际挂载 2 处、全业务约 75 端点）；⑧ 验收标准统一业务码表述并扩充用例 |
