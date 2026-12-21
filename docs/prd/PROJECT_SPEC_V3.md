# 辰光Agent平台 — 需求说明书 V3（智能助手）

> 版本：V3.0　日期：2026-12-21
> 上游文档：`docs/PROJECT_SPEC.md`（V1，已实现）、`docs/prd/PROJECT_SPEC_V2.md`（V2.1，RBAC 访问控制，已实现并通过测试）
> 本文档定义 V3 阶段需求：**智能助手**，即基于已配置的 Agent 提供统一的对话入口、会话管理、调用链路追踪和用量统计。
>
> **文档状态说明**：本文档是依据 V2 第九章的占位说明（"统一对话入口、会话管理与用量统计"）、V1 的待实现功能清单、前端已有的页面和类型定义整理而成的初稿，尚未经过需求对齐评审。第三章列出的决策都是待确认的提案，实施前需要逐条确认。

---

## 一、背景与目标

### 1.1 现状

V1 和 V2 交付之后，平台已经能够管理 Agent 的全部配置资源：

- Agent 可以创建、编辑、发布版本、回滚，并记录配置快照（V1）
- 模型、供应商、Prompt、知识库、工具都有完整的增删改查（V1）
- 所有业务接口都要求登录，并按权限码控制访问（V2）

**但是 Agent 还不能真正运行。** 用户配置好一个 Agent 之后，没有任何入口可以和它对话：

| 用例 | 现状 | V3 目标 |
|---|---|---|
| 与 Agent 对话 | 不存在。Agent 测试页（`/agents/:id/test`）是前端模拟对话，后端没有对应的运行模块 | **新建**：提供对话接口，按 Agent 的配置完成一次回复 |
| 流式输出 | 不存在。模型测试页（`/models/:id/test`）会请求 `POST /api/v1/chat/stream`，后端没有这个接口，请求失败后前端显示固定的降级回复 | **新建**：实现该接口，回复内容逐段推送给前端。前端现有的解析代码针对的是 OpenAI 原生流格式，需要按 5.3 定义的事件格式修改 |
| 会话记录 | 不存在。对话日志页面（`/conversations`）显示的是前端模拟数据 | **新建**：保存每次对话的消息和统计信息，对话日志页面改为读取真实数据 |
| 调用链路 | 不存在 | **新建**：记录每一轮回复经过的步骤和耗时 |
| 用量统计 | 不存在。数据统计页面（`/analytics`）显示的是前端模拟数据 | **新建**：按天汇总调用量、Token 和费用 |
| 对话标注 | 不存在 | **新建**：可以对一次对话评分、加标签、写备注 |

### 1.2 目标

V3 要让平台从"管理 Agent 的工具"变成"可以使用 Agent 的工具"。衡量标准：

1. 用户选中一个已发布的 Agent，发送一条消息，能看到 Agent 的回复。
2. 回复内容以流式方式逐步显示。
3. 这次对话被完整保存，之后可以在对话日志中查看内容和调用链路。
4. 数据统计页面的数字来自真实的调用记录。

### 1.3 非目标

以下内容 V3 明确不做：

- **外部调用接口**（通过 API Key 从平台外部调用 Agent）。列入 V4。
- **审计日志**。列入 V4。
- **记录级数据权限**（用户只能看到自己的会话）。V3 采用第八章 8.3 描述的简单规则，完整的记录级权限列入 V4。
- **多租户**。
- **统计报表导出**。前端已定义导出路径，V3 不实现，是否纳入范围见 11.2 第 6 项。
- **模型供应商的真实对接范围**。V3 只实现 OpenAI 兼容接口这一种协议，原因见 D2。

---

## 二、现状盘点

以下是编写本需求时核实的事实，是后续设计的出发点。

### 2.1 可以直接使用的已有能力

| 能力 | 位置 | 说明 |
|---|---|---|
| 权限门禁 | `src/modules/permission/guard.py` | `require_permission(code)` 已实现，支持精确码、模块通配码和全量通配码 |
| 统一响应格式 | `src/core/base_schema.py` | `{"code": 200, "message": "success", "data": ...}` |
| Agent 配置结构 | `src/modules/agent/schema.py` | `AgentConfigSchema` 包含 model、prompt、rag、tools、advanced 五部分 |
| Agent 版本快照 | `agents`、`agent_versions` 表 | 发布时保存配置快照 |
| 模型价格 | `models.input_price`、`models.output_price` | 单位是每 1K tokens 的价格，另有 `currency` 字段 |
| 前端对话与统计的类型定义 | `app/src/services/types/conversation.ts`、`analytics.ts` | 会话、消息、链路步骤、标注、统计结果的类型已有初步定义。V3 需要补充若干字段，例如会话的标注状态、消息的编号和状态 |
| 前端接口层 | `app/src/services/api/conversation.ts`、`analytics.ts` | 已定义会话列表、详情、消息、链路、导出和三个统计接口的调用方法。保存标注、提交评价、删除会话三个方法还没有，V3 需要补充 |
| 前端页面 | `app/src/pages/conversation/*`、`app/src/pages/analytics/*`、`app/src/pages/agent/Test.tsx` | 对话日志和数据统计页面已具备完整的界面和交互，目前读取模拟数据。Agent 测试页只有界面框架，回复和调试信息都是写死的内容 |

### 2.2 需要注意的缺口

| 缺口 | 说明 | 影响 |
|---|---|---|
| 没有调用模型的代码 | 后端没有任何调用模型供应商接口的模块 | V3 的核心工作 |
| 没有向量检索 | 分段表只保存原文，没有向量列，也没有向量库 | 知识库检索在 V3 只能做关键词匹配，见 D4 |
| 知识库检索测试接口是空实现 | `POST /knowledge-bases/{kb}/retrieval-test` 返回固定内容 | 与 D4 一并处理 |
| 工具没有执行能力 | 工具表保存了配置和函数定义，但没有执行工具的代码 | V3 不执行工具，见 D5 |
| SQLite 不检查外键 | `src/infra/database.py` 没有开启 SQLite 的外键开关 | 新增表的级联删除在开发环境不生效，需要在 V3 开始前修复 |
| 开发环境没有真实的模型服务 | 开发时没有可用的模型供应商 | 需要一个模拟的模型服务，见 D9 |

### 2.3 现有页面与后端接口的约定

前端已经按照下列路径调用后端。V3 的接口沿用这些路径，避免修改前端的服务层。

| 前端调用 | 用途 |
|---|---|
| `POST /api/v1/chat/stream` | 发送一条消息，流式接收回复 |
| `GET /api/v1/conversations` | 会话列表 |
| `GET /api/v1/conversations/{id}` | 会话详情 |
| `GET /api/v1/conversations/{id}/turns` | 会话的消息列表 |
| `GET /api/v1/turns/{turn_id}/trace` | 某条回复的调用链路 |
| `GET /api/v1/conversations/{id}/export` | 导出会话 |
| `GET /api/v1/analytics/usage` | 用量统计 |
| `GET /api/v1/analytics/cost` | 费用分析 |
| `GET /api/v1/analytics/evaluation` | 效果评估 |
| `GET /api/v1/analytics/{type}/export` | 导出统计报表。V3 暂不实现，见 11.2 第 6 项 |

---

## 三、需求对齐结论（待确认的决策）

> 本章的决策都是提案，需要在需求对齐时逐条确认。确认后把本说明改为"已确认"。

| # | 决策 | 说明 |
|---|---|---|
| D1 | **对话入口统一为"选择 Agent 后对话"** | 不做独立于 Agent 的通用聊天窗口。每次对话都必须指定一个 Agent，回复按该 Agent 的配置生成。原因是平台的核心是 Agent 的配置能力，脱离 Agent 的对话没有体现平台价值 |
| D2 | **模型协议只支持 OpenAI 兼容接口** | 初始化数据中的 5 个供应商，端点都是 OpenAI 兼容格式（`/v1/chat/completions`）。V3 只实现这一种客户端。其他协议以后再增加 |
| D3 | **对话使用 Agent 的当前发布版本** | 对话读取 `agent_versions` 中 `is_current = 1` 的配置快照，不读取 `agents.config`。这样修改草稿不会影响正在使用的 Agent。没有发布版本的 Agent 不能对话 |
| D4 | **知识库检索在 V3 采用关键词匹配** | 没有向量库，V3 用 SQLite 和 MySQL 都支持的 `LIKE` 匹配在分段表中查找相关分段。检索结果和耗时照样记入调用链路。接入向量库之后替换这一步的实现，其他部分不变 |
| D5 | **V3 不执行工具** | 如果 Agent 的配置启用了工具，对话接口返回明确的错误提示，不生成回复。工具执行涉及外部 HTTP 调用和安全控制，单独设计 |
| D6 | **流式输出采用 SSE** | 服务端推送事件，即 `Content-Type: text/event-stream`，每行是 `data: ` 加一个 JSON 对象，以 `data: [DONE]` 结束。前端模型测试页已经按这种行格式读取，但它解析的事件内容是 OpenAI 原生格式（`choices[0].delta.content`），与 5.3 定义的事件内容不同，该页的解析代码需要修改。另一种做法是直接沿用 OpenAI 原生格式，见 11.2 第 7 项 |
| D7 | **用量在每轮对话结束时统计** | 每条助手回复记录输入 Token、输出 Token、耗时和费用。统计页面从这些记录汇总，不单独维护汇总表 |
| D8 | **费用按模型价格计算，不做汇率换算** | 费用等于 Token 数乘以模型的价格。每个模型有自己的货币单位，统计时按货币单位分别汇总 |
| D9 | **提供模拟的模型服务用于开发和测试** | 开发环境没有真实的模型服务。提供一个 OpenAI 兼容的模拟服务，返回固定内容，并报告 Token 用量。它同时用于自动化测试 |
| D10 | **会话归属** | 每个会话记录发起对话的用户。超级管理员可以查看全部会话，普通用户只能查看自己的会话，见 8.3 |

---

## 四、权限码设计

V3 在 V2 的权限码体系上新增一个模块。

### 4.1 新增权限码

| 模块 | 权限码 | 名称 | 覆盖操作 |
|---|---|---|---|
| 智能助手 | `assistant:chat` | 发起对话 | 与 Agent 对话、查看和删除自己的会话、对自己的会话做评价 |
| | `assistant:log` | 查看对话日志 | 查看全部会话、调用链路、导出会话、删除任意会话 |
| | `assistant:annotate` | 标注对话 | 对任意会话评分、加标签、写备注 |
| | `assistant:stats` | 查看数据统计 | 查看用量、费用、效果评估 |

说明：

- `assistant:chat` 是普通使用者的权限。持有这个权限的用户只能操作自己的会话，由服务层按会话的 `user_id` 过滤，不依赖记录级权限框架。
- `assistant:log`、`assistant:annotate`、`assistant:stats` 是管理类权限，看到的是全体用户的数据。

### 4.2 内置角色的授权调整

| 角色 | 新增授权 | 说明 |
|---|---|---|
| `admin`（管理员） | 无需调整 | 已持有全量通配码 `*:*`，自动获得全部新权限 |
| `operator`（运营人员） | `assistant:chat`、`assistant:log`、`assistant:annotate`、`assistant:stats` | 运营人员负责调试 Agent、分析对话质量，需要全部权限 |
| `viewer`（只读观察者） | `assistant:log`、`assistant:stats` | 只读角色可以查看日志和统计，不能发起对话，不能标注 |
| `user`（普通使用者，V3 新增内置角色） | `assistant:chat` | 只能发起对话和查看自己的会话 |

新增 `user` 角色的原因：V2 的三个角色都是管理或观察用途，没有一个适合平台的普通使用者。普通使用者只需要对话权限。

### 4.3 初始化数据的同步事项

实施 V3 时需要修改根目录 `init_data.py`：

1. `PERM_DEFS` 增加上表中的 4 个权限码。
2. `ROLE_DEFS` 新增 `user` 角色。
3. 角色授权矩阵按 4.2 调整。
4. `docs/design/db/init_data.sql` 做相同的修改，保持与 `init_data.py` 一致。
5. 已有数据库需要删除后重建，原因与 V2 相同：初始化脚本检测到已有用户时会跳过授权数据的更新。

---

## 五、后端设计

### 5.1 新增模块

新增两个模块，放在 `src/modules/` 下，每个模块按项目约定分为 model、schema、repository、service、api 五个文件：

| 模块 | 职责 |
|---|---|
| `chat` | 对话：接收消息、组装上下文、检索知识库、调用模型、流式返回、保存记录 |
| `analytics` | 统计：按时间范围汇总对话记录，计算用量、费用和满意度 |

调用模型供应商的客户端代码放在 `src/infra/llm_client.py`，与业务模块分开，方便以后增加其他协议。

### 5.2 一轮对话的处理流程

用户发送一条消息，到收到完整回复，服务端依次执行以下步骤。每个步骤都会记入调用链路。

| 步骤 | 名称 | 做什么 | 链路步骤类型 |
|---|---|---|---|
| 1 | 接收消息 | 校验用户、Agent、会话；读取 Agent 的当前版本配置 | `receive` |
| 2 | 检索知识库 | 如果配置中启用了知识库检索，在指定的知识库分段中查找相关内容 | `retrieval` |
| 3 | 拼接提示词 | 按顺序拼出系统提示词、检索到的分段、历史消息、本次消息 | `prompt_build` |
| 4 | 调用模型 | 请求模型供应商，逐段接收回复 | `llm_call` |
| 5 | 返回回复 | 流式推送结束后，保存消息和统计信息 | `response` |

任何一步失败，这一轮对话记为失败，记录错误信息，并向前端返回错误。

### 5.3 对话接口

```
POST /api/v1/chat/stream
Content-Type: application/json

{
  "message": "产品价格是多少",
  "agent_id": 4,
  "conversation_id": 12
}
```

| 字段 | 必填 | 说明 |
|---|---|---|
| `message` | 是 | 用户输入的内容，不能为空 |
| `agent_id` | 是 | 对话的 Agent |
| `conversation_id` | 否 | 为空表示开始一次新的会话，服务端创建会话后在第一个事件中返回它的编号 |

上面的编号都是示例值。这个请求体与前端模型测试页现在发送的格式有一处不同：模型测试页发送的是 `model_id`，对话接口需要的是 `agent_id`。模型测试页需要改为先选择 Agent，或者在 V3 中保留 `model_id` 作为不经过 Agent 配置、直接与某个模型对话的简化方式。**这一点需要在需求对齐时确定**，见 11.2 第 1 项。

响应是 SSE 事件流，每个事件是一行 `data: ` 加一个 JSON 对象。每个对象都有 `event` 字段表示事件类型：

| 事件类型 | `event` 的值 | 其他字段 | 说明 |
|---|---|---|---|
| 会话已创建 | `conversation` | `conversation_id` | 新会话的编号。仅在请求中没有给出会话编号时发送一次 |
| 回复片段 | `delta` | `content` | 回复中的一小段文字 |
| 回复完成 | `message` | `message_id`、`content`、`input_tokens`、`output_tokens`、`duration` | 这条助手消息的编号、完整的回复内容、Token 用量和耗时（毫秒） |
| 出错 | `error` | `code`、`message` | 业务码和说明。业务码见 8.2 |
| 结束 | 无 | 无 | 内容固定为 `[DONE]`，表示流结束 |

示例（每个事件在流中占一行）：

```
data: {"event":"conversation","conversation_id":12}

data: {"event":"delta","content":"我们的"}

data: {"event":"delta","content":"产品有"}

data: {"event":"message","message_id":31,"content":"我们的产品有三个版本","input_tokens":234,"output_tokens":89,"duration":1200}

data: [DONE]
```

SSE 不经过项目的统一响应格式，因为它是流。出错时也通过 `error` 事件返回，不返回 JSON 响应体。权限不足的情况除外：权限检查在建立流之前完成，不通过时按统一格式返回 `{"code": 403, "message": "权限不足"}`。

### 5.4 会话管理接口

| 接口 | 方法 | 权限码 | 说明 |
|---|---|---|---|
| `/api/v1/conversations` | GET | `assistant:chat` 或 `assistant:log` | 会话列表，支持分页和筛选。只持 `assistant:chat` 的用户只返回自己的会话 |
| `/api/v1/conversations/{id}` | GET | `assistant:chat` 或 `assistant:log` | 会话详情 |
| `/api/v1/conversations/{id}/turns` | GET | 同上 | 会话的消息列表 |
| `/api/v1/turns/{turn_id}/trace` | GET | `assistant:log` | 某条助手回复的调用链路 |
| `/api/v1/conversations/{id}/export` | GET | `assistant:log` | 导出会话，格式为 JSON 或纯文本 |
| `/api/v1/conversations/{id}/annotation` | PUT | `assistant:annotate` | 保存标注：评分、标签、备注 |
| `/api/v1/conversations/{id}/feedback` | PUT | `assistant:chat` | 会话发起者对本次对话的评价：满意或不满意 |
| `/api/v1/conversations/{id}` | DELETE | `assistant:chat` 或 `assistant:log` | 只持 `assistant:chat` 的用户只能删除自己的会话；持 `assistant:log` 的用户可以删除任意会话 |

会话列表支持的筛选条件：Agent、状态、时间范围、用户、满意度、标注状态、关键词。对话日志页面目前的筛选栏只有关键词和状态两项，其余筛选控件需要在前端补充。

### 5.5 统计接口

三个接口都接受时间范围参数（开始日期、结束日期）和可选的 Agent 筛选条件，权限码都是 `assistant:stats`。

| 接口 | 返回内容 |
|---|---|
| `GET /api/v1/analytics/usage` | 概览指标（总调用次数、总 Token、总费用、平均延迟，以及各自相比上一期的变化比例）、按天明细、按 Agent 的汇总、按模型的汇总 |
| `GET /api/v1/analytics/cost` | 本月费用、日均费用、预计月费用、预算余额、按模型和按 Agent 的费用分布 |
| `GET /api/v1/analytics/evaluation` | 平均满意度、标注覆盖率、需要优化的会话数量、平均评分、按 Agent 的效果、常见问题。各项的数据来源见下表 |

统计直接从对话记录汇总计算。在 V3 预期的数据量下（每天数千轮对话）这样做足够。如果以后数据量增大，可以增加按天预先汇总的表，接口的返回格式不变。

效果评估各项的数据来源：

| 指标 | 数据来源 | 计算方式 |
|---|---|---|
| 平均满意度 | `conversations.satisfaction` | 满意的会话数除以已评价的会话数。未评价的会话不计入 |
| 平均评分 | `conversation_annotations.rating` | 全部标注的评分平均值 |
| 标注覆盖率 | `conversation_annotations` | 有标注的会话数除以已结束的会话数 |
| 需要优化的会话数量 | `conversation_annotations.needs_optimization` | `needs_optimization` 为 1 的标注数量 |

预算余额需要知道预算金额。V3 在系统配置中增加一项月度预算，默认值为 0，表示未设置，此时预算余额返回空值。

---

## 六、数据模型

V3 新增 4 张表，全部是关系型数据，保存在 MySQL（开发环境为 SQLite）中。字段类型按 MySQL 写法，括号内是 SQLite 的对应类型。

### 6.1 实体关系

```
users ──1:N── conversations ──1:N── messages ──1:N── trace_steps
                    │
agents ──1:N───────┘
                    └──1:1── conversation_annotations
```

| 关系 | 类型 | 删除规则 |
|---|---|---|
| 用户 — 会话 | 一对多 | 删除用户时，会话一并删除 |
| Agent — 会话 | 一对多 | 删除 Agent 时，会话一并删除 |
| Agent 版本 — 会话 | 一对多 | 有会话引用的版本快照不能删除 |
| 会话 — 消息 | 一对多 | 删除会话时，消息一并删除 |
| 消息 — 链路步骤 | 一对多 | 删除消息时，链路步骤一并删除 |
| 会话 — 标注 | 一对一 | 删除会话时，标注一并删除 |

### 6.2 conversations（会话）

| 列 | 类型 | 可空 | 说明 |
|---|---|---|---|
| `id` | BIGINT (INTEGER) | 否 | 主键，自增 |
| `user_id` | BIGINT (INTEGER) | 否 | 发起对话的用户，外键 |
| `agent_id` | BIGINT (INTEGER) | 否 | 对话的 Agent，外键 |
| `agent_version_id` | BIGINT (INTEGER) | 否 | 对话时使用的 Agent 版本快照，外键 |
| `title` | VARCHAR(200) (TEXT) | 是 | 会话标题，默认取第一条用户消息的前 50 个字符 |
| `status` | VARCHAR(20) (TEXT) | 否 | 状态：`active` 进行中、`completed` 已结束、`error` 异常 |
| `turn_count` | INT (INTEGER) | 否 | 对话轮数，一轮指一条用户消息和一条助手回复 |
| `input_tokens` | INT (INTEGER) | 否 | 输入 Token 合计 |
| `output_tokens` | INT (INTEGER) | 否 | 输出 Token 合计 |
| `total_cost` | DECIMAL(12,6) (NUMERIC) | 否 | 费用合计 |
| `currency` | VARCHAR(10) (TEXT) | 是 | 费用的货币单位，取自 Agent 所用的模型 |
| `total_duration` | INT (INTEGER) | 否 | 所有助手回复的耗时合计，单位毫秒 |
| `satisfaction` | VARCHAR(10) (TEXT) | 是 | 用户评价：`positive` 满意、`negative` 不满意、空表示未评价 |
| `error_message` | TEXT | 是 | 最后一次出错的说明 |
| `started_at` | DATETIME (TEXT) | 否 | 开始时间 |
| `ended_at` | DATETIME (TEXT) | 是 | 结束时间 |
| `created_at` | DATETIME (TEXT) | 否 | 创建时间 |
| `updated_at` | DATETIME (TEXT) | 否 | 更新时间 |

约束与索引：

- 外键 `user_id`：删除用户时，会话一并删除。
- 外键 `agent_id`：级联删除，作为兜底保护。服务层删除 Agent 时仍然先显式删除会话，顺序见下一条。
- 外键 `agent_version_id`：单独删除版本快照时**拒绝删除**（`ON DELETE RESTRICT`）。原因见 6.6。
- 删除 Agent 时的处理顺序：会话同时引用 Agent（`agent_id`）和它的版本快照（`agent_version_id`），而删除 Agent 时版本快照也会被删除。为了保证删除 Agent 能够成功，服务层按以下顺序执行：先删除该 Agent 的全部会话，再删除 Agent。不能只依赖数据库的级联删除，否则可能出现会话仍引用着版本快照、版本快照无法删除的情况。
- 索引 `(user_id, started_at)`：按用户查询自己的会话。
- 索引 `(agent_id, started_at)`：按 Agent 筛选和统计。
- 索引 `(status, started_at)`：按状态筛选。

### 6.3 messages（消息）

| 列 | 类型 | 可空 | 说明 |
|---|---|---|---|
| `id` | BIGINT (INTEGER) | 否 | 主键，自增 |
| `conversation_id` | BIGINT (INTEGER) | 否 | 所属会话，外键 |
| `role` | VARCHAR(20) (TEXT) | 否 | 发出者：`user` 用户、`assistant` 助手 |
| `content` | TEXT | 否 | 消息内容 |
| `turn_index` | INT (INTEGER) | 否 | 这是第几轮，从 1 开始。同一轮的用户消息和助手回复的序号相同 |
| `model_id` | BIGINT (INTEGER) | 是 | 助手消息所用的模型。用户消息为空。外键，模型被删除时置空 |
| `input_tokens` | INT (INTEGER) | 否 | 输入 Token 数 |
| `output_tokens` | INT (INTEGER) | 否 | 输出 Token 数 |
| `cost` | DECIMAL(12,6) (NUMERIC) | 否 | 本条消息的费用 |
| `duration` | INT (INTEGER) | 否 | 从接收消息到回复完成的耗时，单位毫秒 |
| `status` | VARCHAR(20) (TEXT) | 否 | `success` 成功、`failed` 失败、`cancelled` 用户中途取消 |
| `error_message` | TEXT | 是 | 失败原因 |
| `created_at` | DATETIME (TEXT) | 否 | 创建时间 |

约束与索引：

- 唯一键 `(conversation_id, role, turn_index)`：同一会话的同一轮中，用户消息和助手消息各只有一条。
- 轮数的分配：每个会话同一时刻只处理一个进行中的请求。轮数等于该会话已有的最大轮数加 1。如果用户在同一会话中重发失败的那一轮，按新的一轮处理，轮数加 1，之前失败的消息保留不动。
- 取消的处理：用户中途取消时，已经保存的用户消息保留；助手消息以 `cancelled` 状态保存，内容是取消前已经生成的部分。取消不属于失败，会话状态不变。
- 外键 `conversation_id`，级联删除。
- 外键 `model_id`，模型被删除时置空。这样删除模型不会删除历史对话记录。

### 6.4 trace_steps（链路步骤）

| 列 | 类型 | 可空 | 说明 |
|---|---|---|---|
| `id` | BIGINT (INTEGER) | 否 | 主键，自增 |
| `message_id` | BIGINT (INTEGER) | 否 | 所属的助手消息，外键 |
| `step_index` | INT (INTEGER) | 否 | 步骤顺序，从 1 开始 |
| `step_type` | VARCHAR(20) (TEXT) | 否 | 步骤类型：`receive`、`retrieval`、`prompt_build`、`llm_call`、`response` |
| `name` | VARCHAR(100) (TEXT) | 否 | 步骤名称，用于界面显示 |
| `duration` | INT (INTEGER) | 否 | 耗时，单位毫秒 |
| `detail` | JSON (TEXT) | 是 | 步骤详情，结构因步骤类型而异，见下表 |

`detail` 字段的内容：

| 步骤类型 | 详情内容 |
|---|---|
| `receive` | 使用的 Agent 版本号 |
| `retrieval` | 检索的知识库、命中的分段编号、相似程度排序、是否启用检索 |
| `prompt_build` | 拼接后的提示词长度、包含的历史消息条数。不保存提示词全文，避免重复存储 |
| `llm_call` | 模型标识符、请求参数（温度、最大输出长度等） |
| `response` | 输入 Token、输出 Token、费用 |

约束与索引：

- 唯一键 `(message_id, step_index)`。
- 外键 `message_id`，级联删除。

### 6.5 conversation_annotations（对话标注）

| 列 | 类型 | 可空 | 说明 |
|---|---|---|---|
| `id` | BIGINT (INTEGER) | 否 | 主键，自增 |
| `conversation_id` | BIGINT (INTEGER) | 否 | 所属会话，外键 |
| `rating` | INT (INTEGER) | 否 | 评分，1 到 5 |
| `tags` | JSON (TEXT) | 是 | 标签列表，如 `["准确", "完整"]` |
| `notes` | TEXT | 是 | 备注 |
| `needs_optimization` | TINYINT(1) (INTEGER) | 否 | 是否标记为需要优化 |
| `annotated_by` | VARCHAR(100) (TEXT) | 是 | 标注人的用户名 |
| `annotated_at` | DATETIME (TEXT) | 否 | 标注时间 |

约束与索引：

- 唯一键 `conversation_id`：每个会话最多一条标注。
- 外键 `conversation_id`，级联删除。

### 6.6 与现有表的关系

| 现有表 | 关系 | 说明 |
|---|---|---|
| `users` | 被会话引用 | 不改动 |
| `agents` | 被会话引用 | 不改动 |
| `agent_versions` | 被会话引用 | 不改动结构。`is_current` 的唯一性目前由服务层保证，V3 依赖它来决定对话使用的配置。回滚只是切换 `is_current` 指向的版本，不删除版本，也不影响已有的会话。现有代码没有删除单个版本的接口；如果以后要增加，被会话引用的版本不能删除（`conversations.agent_version_id` 设为拒绝删除），否则会丢失这些会话所对应的配置快照 |
| `models` | 被消息引用 | 不改动 |
| `segments` | 检索时读取 | 不建外键，不改动 |
| `knowledge_bases` | 检索时读取 | Agent 配置中以标识引用，不改动 |

删除 Agent 的后果：删除一个 Agent 会连带删除它的全部会话、消息、链路步骤和标注，包括其他用户的会话，且无法恢复。由于统计是从对话记录汇总的，删除之后历史统计数字也会随之减少。删除 Agent 的接口目前只要求 `agent:manage` 权限，不会提示是否存在对话记录。是否需要改为保留对话记录，见 11.2 第 9 项。

实现时需要注意：删除 Agent 的接口需要按 6.2 说明的顺序，先删除会话，再删除 Agent。

删除用户的后果：删除一个用户同样会连带删除该用户的全部会话及其消息、链路步骤和标注，无法恢复，历史统计数字也会随之减少。删除用户不涉及版本快照，会话由数据库的级联删除直接清理，不需要额外的处理顺序。

V3 不修改任何现有表的结构。新增的表需要补充到 `docs/design/db/script.sql`、`init_data.sql` 和数据字典中。

### 6.7 Redis 的使用

V3 不新增 Redis 键。用户中途取消回复时，服务端通过关闭连接感知，不需要额外的状态存储。

---

## 七、前端设计

V3 不新增页面，而是改造现有的页面。各页面的现状不同，需要做的工作也不同：对话日志和数据统计页面已经有完整的界面，只需改为调用真实接口；Agent 测试页只有界面框架，需要补充真实的数据交互和入口。

| 页面 | 路由 | V3 的改动 |
|---|---|---|
| Agent 测试页 | `/agents/:id/test` | 现状：回复是写死的文字，调试面板是固定内容，标题固定显示一个 Agent 的名称，Agent 列表和详情页没有进入测试页的入口。V3 的改动：按地址中的 Agent 编号加载数据，调用对话接口并流式显示回复，调试面板显示最近一条回复的调用链路和 Token 用量，在 Agent 详情页增加测试入口 |
| 对话日志 | `/conversations` | 读取真实的会话列表，筛选栏接入接口参数 |
| 对话详情 | `/conversations/:id` | 左侧显示消息，右侧显示每一轮的调用链路；底部的标注表单接入标注接口，没有 `assistant:annotate` 权限时不显示标注表单 |
| 用量统计 | `/analytics` | 读取用量接口 |
| 费用分析 | `/analytics/costs` | 读取费用接口 |
| 效果评估 | `/analytics/evaluation` | 读取效果评估接口 |
| 模型测试页 | `/models/:id/test` | 见 11.2 第 1 项，取决于需求对齐的结论 |
| 前端接口层 | — | 补充保存标注、提交评价、删除会话三个调用方法 |
| 侧边栏菜单 | — | "对话日志"和"数据统计"两个菜单项绑定权限码 `assistant:log` 和 `assistant:stats`，无权限时隐藏 |

需要遵循的约定：

1. **流式请求的鉴权方式**。浏览器自带的 `EventSource` 不能设置请求头，无法携带登录凭证。因此使用 `fetch` 发送 POST 请求并读取响应流，模型测试页现在就是这样实现的。登录凭证从 `localStorage` 读取后放入 `Authorization` 请求头。注意：模型测试页现在读取的键名是 `token`，而项目其他部分使用的键名是 `access_token`，两者不一致，模型测试页实际上读不到凭证。V3 统一使用 `access_token`。
2. **取消回复**。用户点击停止按钮时，前端中断请求。服务端检测到连接关闭后，把这一轮记为"已取消"。
3. **401 和 403 的处理**。建立流之前发生的鉴权失败，按 V2 的约定处理：`code: 401` 跳转登录页，`code: 403` 提示权限不足。

---

## 八、访问规则

### 8.1 接口与权限码对照

| 接口 | 方法 | 权限码 |
|---|---|---|
| `/api/v1/chat/stream` | POST | `assistant:chat` |
| `/api/v1/conversations` | GET | `assistant:chat` 或 `assistant:log` |
| `/api/v1/conversations/{id}` | GET | `assistant:chat` 或 `assistant:log` |
| `/api/v1/conversations/{id}/turns` | GET | `assistant:chat` 或 `assistant:log` |
| `/api/v1/conversations/{id}/export` | GET | `assistant:log` |
| `/api/v1/conversations/{id}/annotation` | PUT | `assistant:annotate` |
| `/api/v1/conversations/{id}/feedback` | PUT | `assistant:chat` |
| `/api/v1/conversations/{id}` | DELETE | `assistant:chat` 或 `assistant:log` |
| `/api/v1/turns/{turn_id}/trace` | GET | `assistant:log` |
| `/api/v1/analytics/usage` | GET | `assistant:stats` |
| `/api/v1/analytics/cost` | GET | `assistant:stats` |
| `/api/v1/analytics/evaluation` | GET | `assistant:stats` |

V2 的权限门禁一次只接受一个权限码。"或"的关系需要扩展 `require_permission`，使它接受多个权限码，用户持有其中任意一个就放行。

### 8.2 对话对象的检查

用户有 `assistant:chat` 权限，不代表可以和任何 Agent 对话。发起对话时服务层还要检查：

| 检查项 | 不通过时的处理 |
|---|---|
| Agent 存在 | `code: 46001`，"Agent 不存在" |
| Agent 处于运行中状态（`status` 为 `active`） | `code: 46002`，"Agent 未启动" |
| Agent 有已发布的当前版本 | `code: 46003`，"Agent 尚未发布" |
| 当前版本配置了模型 | `code: 46004`，"Agent 未配置模型" |
| 配置中启用了工具（V3 不支持，见 D5） | `code: 46005`，"当前版本暂不支持启用工具的 Agent" |
| 给出的会话编号存在 | `code: 46006`，"会话不存在" |
| 给出的会话属于当前用户 | `code: 403`，"无权访问该会话" |
| 给出的会话属于同一个 Agent | `code: 46007`，"该会话属于其他 Agent" |
| 该会话没有正在处理中的请求 | `code: 46008`，"该会话正在处理中，请稍后再试" |

检查按表中的顺序执行，遇到第一个不通过的检查就返回对应的错误。最后四项与**会话编号**有关，只在请求中给出了会话编号时才执行；开始一次新的会话时不执行这四项。

业务码的取值规则：未登录和无权限沿用 V2 的通用码 `401`、`403`，前端对这两个码有统一的处理（跳转登录、提示权限不足）。其余错误使用 V3 新增的业务码段 `46001` 起，接在 Agent 模块使用的 `45xxx` 之后。每个检查项对应一个业务码，便于前端按码显示不同的提示。

关于"运行中"这一项：现有代码在发布 Agent 后把它的状态设为已停止（`inactive`），需要手动启动才变为运行中。因此一个刚发布、还没启动的 Agent 不能对话。初始化数据中的 4 个 Agent，前 3 个既是已发布又是运行中，第 4 个是草稿状态。发布后是否应当自动进入运行中状态，见 11.2 第 8 项。

### 8.3 会话的可见范围

| 用户身份 | 可以查看 | 可以删除 | 可以标注 |
|---|---|---|---|
| 超级管理员 | 全部会话 | 全部会话 | 全部会话 |
| 持 `assistant:log` 的用户 | 全部会话 | 全部会话 | 需要另有 `assistant:annotate` |
| 只持 `assistant:chat` 的用户 | 自己的会话 | 自己的会话 | 不能标注，只能提交满意或不满意的评价 |

"自己的会话"指 `conversations.user_id` 等于当前登录用户。服务层在查询时加入这个条件，不依赖前端过滤。

### 8.4 数据保护

- 会话内容可能包含用户输入的敏感信息。导出接口只对持有 `assistant:log` 的用户开放，并记录操作日志。
- 日志中不打印完整的消息内容和提示词，只打印会话编号、消息编号和 Token 数量。

---

## 九、验收标准

### 9.1 后端（pytest，新增 `test/test_chat.py` 和 `test/test_analytics.py`，使用 D9 的模拟模型服务）

| 编号 | 场景 | 预期结果 |
|---|---|---|
| 1 | 无 `assistant:chat` 权限的用户请求对话接口 | `{"code": 403, "message": "权限不足"}` |
| 2 | 与没有发布版本的 Agent 对话 | `code: 46003`，提示"Agent 尚未发布" |
| 3 | 与启用了工具的 Agent 对话 | `code: 46005`，提示暂不支持 |
| 4 | 正常发送一条消息 | 收到 `conversation` 事件、若干 `delta` 事件、一个 `message` 事件，最后是 `[DONE]` |
| 5 | 第 4 项完成后查询数据库 | 会话 1 条、消息 2 条（一条用户消息、一条助手消息）、链路步骤 5 条，Token 和耗时都已记录 |
| 6 | 在同一会话中发送第二条消息 | 会话的轮数变为 2，消息增加到 4 条，Token 和费用累加 |
| 7 | 用户 A 请求用户 B 的会话详情 | `code: 403` |
| 8 | 持 `assistant:log` 的用户请求用户 B 的会话详情 | `code: 200` |
| 9 | 保存一条标注后查询会话列表 | 该会话的标注状态为"已标注" |
| 10 | 提交满意评价后查询效果评估 | 平均满意度包含这次评价 |
| 11 | 模拟模型服务返回错误 | 收到 `error` 事件；会话状态为 `error`；助手消息状态为 `failed`，并记录错误原因 |
| 12 | 删除一个有对话记录的 Agent | 它的会话、消息、链路步骤、标注一并删除（删除的后果见 6.6） |
| 13 | 删除一个被会话引用的 Agent 版本 | 删除被拒绝，会话保持不变。这一项依赖 SQLite 的外键开关，需要先完成 2.2 所述的修复 |
| 14 | 在同一会话中发送第二条消息期间，再发送第三条 | 第三条被拒绝，返回 `code: 46008`，提示该会话正在处理中 |
| 15 | 回复过程中用户取消 | 用户消息保留；助手消息的状态为 `cancelled`，内容是已生成的部分 |
| 16 | 统计接口的返回值 | 与直接查询对话记录计算出的结果一致 |

### 9.2 端到端

- 持 `assistant:chat` 的用户打开一个已发布并且已启动的 Agent 的测试页，发送消息后回复逐段显示；刷新对话日志页面，能看到这次会话。
- 打开会话详情，每一轮回复都能展开查看调用链路，各步骤的耗时之和与总耗时一致。
- 对会话评分并保存后，效果评估页面的平均评分随之变化。
- 只持 `assistant:chat` 的用户登录后，侧边栏不显示"对话日志"和"数据统计"。
- `viewer` 角色可以查看对话日志和数据统计，但看不到"发起对话"的入口，调用对话接口返回 `code: 403`。

### 9.3 兼容性

- V1 和 V2 的全部既有测试通过。
- 删除并重建数据库后执行 `init_data.py` 成功，4 个新权限码、4 个内置角色的授权与第四章一致。

---

## 十、与数据库设计的关系

`docs/design/db/DATABASE_DESIGN.md` 是在 V3 需求文档不存在的情况下编写的，只覆盖 15 张现有的表，并在其后记中说明 V3 的表结构等待需求文档补齐。本文档第六章给出了 V3 新增的 4 张表。

实施 V3 时需要同步更新以下文件，它们都由 `docs/design/db/_tools` 下的脚本生成：

| 文件 | 更新内容 |
|---|---|
| `_tools/spec/` | 新增会话领域的表结构定义 |
| `script.sql` | 重新生成，包含 19 张表 |
| `init_data.sql` | 新增 4 个权限码、`user` 角色，调整授权矩阵 |
| `data_dictionary.md` | 重新生成 |
| `DATABASE_DESIGN.md` | 更新表清单、概念模型和物理模型 |
| ER 图 | 概念模型增加会话、消息、标注实体；物理模型增加会话领域的图。会话领域的表连同它们引用的现有表超过 5 张，按现有的"每张图不超过 5 张表"的约定需要拆成两张 |

---

## 十一、待确认事项

### 11.1 需要确认的决策

第三章的 10 项决策都是提案。其中以下几项对工作量影响最大，建议优先确认：

| 决策 | 需要确认的问题 | 可选的替代方案 |
|---|---|---|
| D4 | 知识库检索用关键词匹配是否可以接受 | 在 V3 中接入向量库（例如 pgvector 或独立的向量数据库）。工作量明显增加，但检索质量更高 |
| D5 | V3 不执行工具是否可以接受 | 在 V3 中实现 HTTP API 类型的工具调用。需要同时设计安全控制 |
| D2 | 只支持 OpenAI 兼容接口是否足够 | 同时实现 Anthropic 协议。初始化数据中有一个供应商使用 Anthropic 的端点，按 D2 它在 V3 中不能使用 |
| D10 | 是否同意新增 `user` 内置角色 | 不新增角色，把 `assistant:chat` 授予 `viewer` |

### 11.2 需要补充的信息

| 编号 | 事项 | 说明 |
|---|---|---|
| 1 | 模型测试页的定位 | 现在的模型测试页直接按模型对话，不经过 Agent。V3 的对话接口按 Agent 配置工作。需要确定：保留"直接与模型对话"的能力，还是把模型测试页并入 Agent 测试页 |
| 2 | Token 数量的来源 | 费用计算依赖 Token 数量。OpenAI 兼容接口在流式结束时返回用量，但不是所有兼容实现都支持。需要确认各供应商的实际情况；不支持时需要自行估算，结果会不够准确 |
| 3 | 数据保留期限 | 对话记录保存多长时间，是否需要定期清理。本文档没有规定 |
| 4 | 并发与限流 | 本文档规定每个会话同一时刻只处理一个请求（见 6.3），但没有规定单个用户同时进行的会话数量是否需要限制 |
| 5 | 月度预算 | 费用分析中的"预算余额"需要预算金额。金额由谁设置、是否按 Agent 分别设置，本文档没有规定 |
| 6 | 统计报表导出 | 前端已经定义了导出统计报表的接口路径（`GET /api/v1/analytics/{type}/export`），后端没有实现。本文档没有把它列入 V3 的范围，需要确定是否纳入 |
| 7 | 流式事件的格式 | 本文档为流式回复定义了自定义的事件格式（5.3）。前端模型测试页现在解析的是 OpenAI 原生格式，需要修改。如果希望减少前端的改动，可以直接沿用 OpenAI 原生格式，但会话编号、Token 用量等信息需要另外传递 |
| 8 | 发布后的运行状态 | 现有代码在发布 Agent 后把它设为已停止，需要手动启动才能对话。需要确定是否保留这一行为 |
| 9 | 删除 Agent 时是否保留对话记录 | 本文档的做法是删除 Agent 时一并删除它的对话记录（见 6.6）。另一种做法是保留对话记录，把会话标记为"所属 Agent 已删除" |

---

## 十二、变更记录

| 版本 | 日期 | 变更 |
|---|---|---|
| V3.0 | 2026-12-21 | 初稿：依据 V2 第九章的占位说明、V1 待实现功能清单和前端已有的页面与类型定义整理而成。包含对话接口、会话与链路记录、用量统计、4 个新权限码、4 张新表。所有决策待需求对齐确认 |
