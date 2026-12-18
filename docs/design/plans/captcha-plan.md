# 验证码模块设计计划书（captcha）

> **For agentic workers:** 本文件是设计计划书，只描述设计决策与验收点，不包含任何代码。

**Goal:** 生成图形验证码并存储于 Redis（5 分钟有效），提供校验接口，为登录流程提供人机校验。

**Architecture:** 前后端分离（非单体）。后端 `captcha` 模块无数据库表、无 Repository，验证码状态存于 Redis / fakeredis；前端登录页请求 `GET /api/v1/captcha` 取得 `key` 与 PNG data URL 展示，登录时由 `auth` 服务（或独立 `POST /api/v1/captcha`）校验。

**Tech Stack:** Python 3.13 + FastAPI + Pydantic v2 + Redis（开发 fakeredis）+ `captcha`（ImageCaptcha）+ base64；前端 React 19 + TypeScript + Vite + Tailwind CSS v4 + shadcn/ui。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（§4.2 公开接口）；`docs/PROJECT_SPEC.md`（V1）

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

- 生成 4 位验证码：字符取自 `string.ascii_uppercase + string.digits`，生成后剔除易混淆字符（`0→O`、`1→I`、`5→S`）。
- 以 UUID 为 key，将验证码写入 Redis（键 `captcha:{uuid}`，TTL 300 秒）。
- 生成 162×54 PNG 验证码图片并编码为 `data:image/png;base64,...` data URL 返回。
- 校验：取 Redis 值，大小写不敏感比较；通过后删除 key（一次性）。

**不负责：**

- 登录业务编排（auth 模块）、用户与密码校验。
- 不建关系数据表。

## 二、架构设计

### 2.1 总体架构定位

前后端分离（非单体）：本模块只提供后端公共 API；前端登录页（`/login`，`app/src/pages/Login.tsx`）经 `authService.getCaptcha()` 调用。仅 PC Web，无移动端与小程序端。

### 2.2 后端文件与职责

| 文件 | 职责 |
|---|---|
| `src/modules/captcha/api.py` | 路由前缀 `/captcha`：`GET ""` 获取验证码、`POST ""` 验证验证码；依赖注入 `CaptchaService`（依赖 `src/infra/redis_cache.py:get_redis_client`） |
| `src/modules/captcha/schema.py` | `CaptchaRead{key, image}`、`CaptchaVerifyRequest{key, code}` |
| `src/modules/captcha/service.py` | `CaptchaService(redis)`：常量 `CAPTCHA_EXPIRE=300`、`CAPTCHA_KEY_PREFIX="captcha:"`；方法 `random_code()`、`create_captcha()`、`verify_captcha()` |

### 2.3 接口清单与权限

| 方法 | 路径 | 权限 | 请求体 | 响应 `data` | 说明 |
|---|---|---|---|---|---|
| GET | `/api/v1/captcha` | 公开 | — | `CaptchaRead{key, image}` | 生成验证码并返回图片 data URL |
| POST | `/api/v1/captcha` | 公开 | `CaptchaVerifyRequest{key, code}` | `boolean` | 独立校验验证码（登录流程内部也调用 `verify_captcha`） |

**业务错误码：**

| 业务码 | 文案 | 触发条件 |
|---|---|---|
| 10001 | 验证码不存在或已过期 | Redis 中无 `captcha:{key}`（未生成、已使用或超时） |
| 10002 | 验证码错误 | `stored_code.lower() != code.lower()` |

### 2.4 时序

```mermaid
sequenceDiagram
    participant B as 浏览器（Login.tsx）
    participant API as FastAPI /captcha
    participant S as CaptchaService
    participant R as Redis
    participant IMG as ImageCaptcha

    B->>API: GET /api/v1/captcha
    API->>S: create_captcha()
    S->>S: random_code() → 4 位 code；uuid4() → captcha_id
    S->>R: SET captcha:{uuid} = code EX 300
    S->>IMG: generate(code)（162×54）
    IMG-->>S: PNG bytes
    S-->>API: CaptchaRead{key: uuid, image: "data:image/png;base64,..."}
    API-->>B: ResponseSchema{code:200, data:{key, image}}

    B->>API: POST /api/v1/captcha {key, code}（或登录流程内校验）
    API->>S: verify_captcha(req)
    S->>R: GET captcha:{key}
    alt 不存在 / 过期
        S-->>API: BizException 10001
    else 不一致
        S-->>API: BizException 10002
    else 通过
        S->>R: DEL captcha:{key}
        S-->>API: true
    end
```

### 2.5 前端架构

- `app/src/pages/Login.tsx` 调用 `authService.getCaptcha()`（`app/src/services/api/auth.ts` → `GET /captcha`），维护 `captchaKey`、`captchaImage`、`captchaInput` 状态。
- mock 模式（`USE_MOCK`）：前端本地生成 4 位验证码（字符集 `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`）并本地比对；真实模式展示后端返回的图片。
- 刷新时机：页面加载、点击验证码图片 / 刷新按钮、登录失败后。
- 登录提交时把 `captcha_key`、`captcha_code` 一并传给 `POST /auth/login`，由后端 `auth` 服务调用 `verify_captcha` 消费。

### 2.6 模块依赖

- 被 `auth` 模块服务调用（`AuthService.captcha_svc.verify_captcha`），同时独立暴露 `/captcha` 公开接口。
- 依赖 `src/infra/redis_cache.py:get_redis_client`（开发环境为 fakeredis，接口与 Redis 一致）。

## 三、UI 设计（页面设计）

- 无独立页面；作为登录页（`/login`，`app/src/pages/Login.tsx`）的表单区块存在。`docs/ui/` 原型目录未包含登录页 HTML，以既有实现为准。
- 区块布局：

```
验证码
┌──────────────┐ ┌──────────────────┐ ┌─────┐
│ 请输入验证码  │ │   验证码图片      │ │  ↻  │
└──────────────┘ └──────────────────┘ └─────┘
点击验证码图片可刷新
```

- 交互与状态：
  - 输入框 `maxLength=4`、`autoComplete=off`，提交中禁用。
  - 右侧 112×40 图片区（`w-28 h-10`）：点击刷新；加载中显示旋转的 RefreshCw 图标；无图时显示占位图标。
  - 独立刷新按钮（图标按钮）与图片点击均触发 `loadCaptcha`，每次清空已输入的验证码。
  - 提示文案「点击验证码图片可刷新」（`text-xs text-gray-500`）。
  - 登录失败后自动刷新验证码并在红色提示区显示错误信息。
- 权限显隐：公开接口，不做权限门禁。

## 四、数据库设计

### 4.1 概念模型（类图）

无关系实体；验证码是瞬时值对象 `Captcha`，存于 Redis。

```mermaid
classDiagram
    class Captcha {
        +str key
        +str code
        +str image
        +int ttl_seconds
    }
    class CaptchaService {
        +random_code() str
        +create_captcha() CaptchaRead
        +verify_captcha(captcha CaptchaVerifyRequest) bool
    }
    CaptchaService ..> Captcha : 生成 / 校验
```

> 字段说明：`key` 为 UUID（客户端回传，不含 `captcha:` 前缀）；`code` 为 4 位验证码（大小写不敏感）；`image` 为 `data:image/png;base64,...` data URL；`ttl_seconds = 300`。

### 4.2 物理模型（ER 模型）

本模块**无关系数据表**；持久化以 Redis 键值对承载：

| 键模式 | 值 | TTL | 写入 | 读取 / 删除 |
|---|---|---|---|---|
| `captcha:{uuid}` | 4 位验证码字符串（大写） | 300 秒（`ex=300`） | `create_captcha()` | `verify_captcha()` 读取；校验成功 `DEL` |

```mermaid
flowchart LR
    G["GET /api/v1/captcha"] --> S["CaptchaService.create_captcha()"]
    S -->|"SET captcha:{uuid} = CODE EX 300"| RD[("Redis / fakeredis")]
    V["POST /api/v1/captcha 或 auth 登录内校验"] --> S2["CaptchaService.verify_captcha()"]
    S2 -->|"GET"| RD
    S2 -->|"匹配 → DEL"| RD
```

### 4.3 常量与规则

| 项 | 值 |
|---|---|
| `CAPTCHA_EXPIRE` | 300 秒（5 分钟） |
| `CAPTCHA_KEY_PREFIX` | `captcha:` |
| 验证码长度 | 4 |
| 字符集 | `string.ascii_uppercase + string.digits`，生成后 `0→O`、`1→I`、`5→S` |
| 图片尺寸 | 162×54 PNG，data URL 前缀 `data:image/png;base64,` |
| `CaptchaRead.image` | `data:image/png;base64,<b64>` |
| `CaptchaRead.key` | UUID 字符串（非 `captcha:` 前缀；前缀由服务端拼接） |

## 五、Review Focus（验收关注点）

- 一次性：校验成功后删除 key；重放同一 key 应返回 10001「验证码不存在或已过期」。
- 过期：超过 300 秒后 key 失效，返回 10001。
- 大小写不敏感：输入 `ab12` 与存储的 `AB12` 等价放行。
- 已删除 / 从未生成 / key 为空的场景均返回 10001；错误码 10002。
- 每次 `GET /api/v1/captcha` 生成新 UUID、新 key，不复用旧 key。
- 多标签页 / 并发请求各自 key 互不影响，不共享状态。
- `key` 返回值不带 `captcha:` 前缀；服务端读写 Redis 时统一拼前缀。
- 公开接口无需 token；带不带 Authorization 均可访问。
