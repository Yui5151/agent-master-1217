# 认证模块（auth）

> 位置：`src/modules/auth/`（无自有数据表，复用 user 模块 Repository 与 captcha 模块 Service）。
> 职责：登录用例编排（验证码 + 用户名 + 密码 → JWT）；查询当前用户有效权限码；
> 承载所有受保护接口的 401 认证入口（经 `src/core/deps.py:get_current_user`）。

## 1. 接口清单

| 方法 | 路径 | 权限 | 请求体 | 响应 `data` | 说明 |
|---|---|---|---|---|---|
| POST | `/api/v1/auth/login` | 公开 | `LoginRequest{username, password, captcha_key, captcha_code}` | `TokenResponse{access_token, token_type:"bearer"}` | 登录并签发 JWT |
| GET | `/api/v1/auth/permissions` | 仅需登录（`get_current_user`，不挂权限码） | — | `string[]` | 当前用户有效权限码；超管返回 `["*:*"]` |

`/auth/permissions` 行为：
- `is_superuser=True` → 直接返回 `["*:*"]`（**虚拟码**，不要求数据库存在该权限行，D3）；
- 普通用户 → `effective_permission_codes` 展开后 `sorted()` 去重排序返回（V2 无缓存，授权变更即时可见）。

## 2. 登录流程（`AuthService.login`）

顺序即校验顺序（前一步失败即终止，后续不执行）：

1. `CaptchaService.verify_captcha`（Redis `captcha:{key}`）：
   - 键不存在/过期 → 10001「验证码不存在或已过期」；
   - 值不一致（大小写不敏感比较）→ 10002「验证码错误」；
   - 通过即删除键（**一次性**，重放触发 10001）。
2. `UserRepository.get_by_username` → 未命中 → 10002「用户不存在」（与 captcha 域同码，域内区分靠文案）。
3. `is_active=False` → 10004「用户已被禁用」（口令正确也不签发 token）。
4. `verify_password`（bcrypt）失败 → 10003「密码错误」。
5. 更新 `users.last_login` 后签发 JWT：payload `{sub: str(user.id), username, email}`，HS256，**30 分钟**过期
   （`src/utils/jwt_utils.py:encode_jwt`；`sub` 强制转字符串，JWT 规范）。

业务错误码汇总：

| 业务码 | 文案 | 触发条件 |
|---|---|---|
| 10001 | 验证码不存在或已过期 | 验证码键缺失或过期 |
| 10002 | 验证码错误 | 输入值与存储值不一致 |
| 10002 | 用户不存在 | 用户名未命中 |
| 10004 | 用户已被禁用 | `is_active=False` |
| 10003 | 密码错误 | bcrypt 校验失败 |

## 3. 401 认证语义（`get_current_user`，PRD V2 §4.4 归一）

| 情形 | 响应 |
|---|---|
| 缺 `Authorization` 头 / token 解析失败 / 过期 | `{"code":401, "message":"未登录或 token 已过期"}`（HTTP 200） |
| token 指向的用户已删除 | `{"code":401, "message":"用户不存在"}` |
| 账号 `is_active=False` | `{"code":401, "message":"账号已被禁用"}`（已签发 token 再访问也 401） |

实现要点：`oauth2_scheme` 设 `auto_error=False`（`src/utils/jwt_utils.py`），缺 token 头不再走 FastAPI
原生 HTTP 401，三种情形统一收敛为 **HTTP 200 + 业务码 401** 单通道（测试
`test_rbac.py::test_anonymous_get_returns_biz_401` / `test_disabled_user_gets_401_not_403` 覆盖）。

## 4. 关键实现说明

- **登录成功不泄露敏感字段**：响应仅 `TokenResponse`；`/users/me` 返回的 `UserRead` 仅
  `id/username/email/is_active`，不含 `hashed_password`（`user/schema.py`）。
- **被禁用账号的既有 token**：`get_current_user` 每次查库校验 `is_active`，禁用即时生效。
- **权限变更即时生效**：V2 不做权限缓存，`/auth/permissions` 与门禁每次实时展开角色权限。
- `AuthService` 依赖注入 `(db: AsyncSession, redis: Redis)`；本地开发 redis 为 fakeredis 内存实现
  （`src/infra/redis_cache.py`），验证码 TTL 300s（`captcha/service.py:CAPTCHA_EXPIRE`）。

## 5. 与设计文档的差异

无。实现与 `auth-plan.md` §2.3/§2.4/§2.5 的接口清单、登录时序与 401 归一描述一致；
401 归一为 PRD §4.4 的 V2 新增项，已落地。
