# 辰光Agent平台 — 需求说明书 V3（智能助手）

> 版本：V3.1　日期：2026-12-21
> 上游文档：`docs/PROJECT_SPEC.md`（V1，已实现）、`docs/prd/PROJECT_SPEC_V2.md`（V2.1，RBAC 访问控制，已实现并通过测试）
> 本文档定义 V3 阶段需求：**智能助手**，即基于已配置的 Agent 提供统一的对话入口、会话管理、调用链路追踪和用量统计。
>
> **文档状态说明**：本文档依据 V2 第九章的占位说明（"统一对话入口、会话管理与用量统计"）、V1 的待实现功能清单、前端已有的页面和类型定义编写。V3.0 是整理而成的初稿，其中的决策都是提案。V3.1 中，项目所有者授权按建议方案确定全部决策，第三章和第十一章的决策已定为 V3 的需求。实施中如需调整，修改本文档并记录在第十二章。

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
| 流式输出 | 不存在。模型测试页（`/models/:id/test`）会请求 `POST /api/v1/chat/stream`，后端没有这个接口，请求失败后前端显示固定的降级回复 | **新建**：实现该接口，回复内容逐段推送给前端。事件内容沿用 OpenAI 流式接口的格式，前端现有的解析代码可以继续使用 |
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
- **统计报表导出**。列入 V4，见 11.2。
- **模型供应商的真实对接范围**。V3 只实现 OpenAI 兼容接口这一种协议，原因见 D2。
- **向量检索**。V3 的知识库检索使用关键词匹配，原因见 D4。
- **工具调用**。原因见 D5。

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
| SQLite 不检查外键 | `src/infra/database.py` 没有开启 SQLite 的外键开关 | 新增表依赖数据库的外键动作（删除会话时级联删除消息，删除 Agent 或用户时把会话的外键置空），这些动作在开发环境不生效。需要在 V3 开始前修复，修复方法见 `docs/design/db/DATABASE_DESIGN.md` 的 7.2 节 |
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
| `GET /api/v1/analytics/{type}/export` | 导出统计报表。列入 V4，V3 不实现，见 11.2 |

---

## 三、需求对齐结论（已确认的决策）

> 本章的决策在 V3.1 中确定，是 V3 实施的依据。D1、D3、D7、D8、D9、D10 保持初稿的方案；D2、D4、D5、D6 的说明按第十一章的结论做了补充。

| # | 决策 | 说明 |
|---|---|---|
| D1 | **对话入口统一为"选择 Agent 后对话"** | 不做独立于 Agent 的通用聊天窗口。每次对话都必须指定一个 Agent，回复按该 Agent 的配置生成。原因是平台的核心是 Agent 的配置能力，脱离 Agent 的对话没有体现平台价值 |
| D2 | **模型协议只支持 OpenAI 兼容接口** | V3 只实现这一种客户端。调用模型的代码按"一种协议一个客户端"的方式组织，增加协议时新增一个客户端，不改对话流程。初始化数据中的 5 个供应商有 4 个使用 OpenAI 兼容格式；Anthropic 供应商使用它自己的协议，V3 中不能使用，测试连接时明确提示"V3 暂不支持该供应商的协议"。Anthropic 协议列入 V4 |
| D3 | **对话使用 Agent 的当前发布版本** | 对话读取 `agent_versions` 中 `is_current = 1` 的配置快照，不读取 `agents.config`。这样修改草稿不会影响正在使用的 Agent。没有发布版本的 Agent 不能对话 |
| D4 | **知识库检索在 V3 采用关键词匹配，向量检索列入 V4** | 没有向量库，V3 用 SQLite 和 MySQL 都支持的 `LIKE` 匹配在分段表中查找相关分段。检索结果和耗时照样记入调用链路。检索部分单独成一个模块，接口固定为"输入查询和知识库，输出相关分段"；V4 接入向量库时只替换这个模块的实现，对话流程和其他部分不变。界面上注明当前使用的是关键词检索，避免把它当作向量检索的效果来评估知识库 |
| D5 | **V3 不执行工具，工具调用列入 V4** | 如果 Agent 的配置启用了工具，对话接口返回明确的错误提示（`46005`），不生成回复。工具执行涉及外部 HTTP 调用和安全控制，需要单独设计。V3 的 Agent 创建页面在启用工具时提示"工具调用将在后续版本提供"。流式事件的格式为工具调用的数据预留了位置（见 D6），V4 增加工具调用时不需要再改事件格式 |
| D6 | **流式输出采用 SSE，事件内容沿用 OpenAI 流式接口的格式** | 服务端推送事件，即 `Content-Type: text/event-stream`，每行是 `data: ` 加一个 JSON 对象，以 `data: [DONE]` 结束。每个对象的内容与 OpenAI 流式接口相同（`choices[0].delta.content` 是回复片段），另外附带 `conversation_id` 字段。这样前端模型测试页现有的解析代码可以直接使用，V4 增加工具调用时也沿用同一格式。初稿曾考虑自定义事件格式，见第十一章 |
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
| `agent_id` | 与 `model_id` 二选一 | 对话的 Agent。回复按这个 Agent 的配置生成 |
| `model_id` | 与 `agent_id` 二选一 | 直接与某个模型对话，不经过 Agent 的配置（没有系统提示词、知识库检索、工具）。这是模型测试页使用的简化方式，用途是验证一个模型能否正常调用 |
| `conversation_id` | 否 | 为空表示开始一次新的会话，服务端创建会话后在第一个事件中返回它的编号 |

上面的编号都是示例值。`agent_id` 和 `model_id` 必须提供一个，且只能提供一个；两个都不给或同时给出时返回 `code: 46009`，提示"需要提供 Agent 或模型，且只能提供一个"。

直接与模型对话时，会话记录中的 `agent_id` 和 `agent_version_id` 为空（这两列因此允许为空，见 6.2），`messages.model_id` 记录所用的模型。这样的会话在对话日志中显示为"模型测试"。

响应是 SSE 事件流，每个事件是一行 `data: ` 加一个 JSON 对象。事件的内容沿用 OpenAI 流式接口的格式（D6），前端模型测试页现有的解析代码可以直接使用：

| 事件 | 识别方式 | 内容 |
|---|---|---|
| 会话编号 | 对象带有 `conversation_id` 字段 | `conversation_id` 是新会话的编号。仅在请求中没有给出会话编号时发送一次 |
| 回复片段 | 对象带有 `choices` 字段，`choices[0].delta.content` 是文字 | `choices[0].delta.content` 是回复中的一小段文字 |
| 用量 | 带有 `choices` 的对象中包含用量信息，具体位置在实施时确定，见 11.2 和 11.4 | 输入 Token 数、输出 Token 数 |
| 出错 | 对象带有 `error` 字段 | `error.code` 是业务码（见 8.2），`error.message` 是说明 |
| 结束 | 内容为 `[DONE]` | 流结束 |

示例（每个事件在流中占一行；用量一栏的具体字段形式在实施时确定，这里用 `usage` 示意）：

```
data: {"conversation_id":12}

data: {"choices":[{"delta":{"content":"我们的"}}]}

data: {"choices":[{"delta":{"content":"产品有"}}]}

data: {"choices":[{"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":234,"completion_tokens":89}}

data: [DONE]
```

助手消息的编号和耗时不在流中传递，前端通过 5.4 的消息列表接口获取。

SSE 不经过项目的统一响应格式，因为它是流。建立流之后发生的错误通过带有 `error` 字段的对象返回，不返回 JSON 响应体。权限不足的情况除外：权限检查在建立流之前完成，不通过时按统一格式返回 `{"code": 403, "message": "权限不足"}`。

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

会话列表支持的筛选条件：Agent、状态、时间范围、用户、满意度、标注状态、关键词、会话类型（与 Agent 的对话或模型测试）。对话日志页面目前的筛选栏只有关键词和状态两项，其余筛选控件需要在前端补充。

### 5.5 统计接口

三个接口都接受时间范围参数（开始日期、结束日期）和可选的 Agent 筛选条件，权限码都是 `assistant:stats`。

| 接口 | 返回内容 |
|---|---|
| `GET /api/v1/analytics/usage` | 概览指标（总调用次数、总 Token、总费用、平均延迟，以及各自相比上一期的变化比例）、按天明细、按 Agent 的汇总、按模型的汇总 |
| `GET /api/v1/analytics/cost` | 本月费用、日均费用、按模型和按 Agent 的费用分布。预计月费用和预算余额在 V3 中不提供，返回空值，见 11.2 |
| `GET /api/v1/analytics/evaluation` | 平均满意度、标注覆盖率、需要优化的会话数量、平均评分、按 Agent 的效果、常见问题。各项的数据来源见下表 |

统计直接从对话记录汇总计算。在 V3 预期的数据量下（每天数千轮对话）这样做足够。如果以后数据量增大，可以增加按天预先汇总的表，接口的返回格式不变。

效果评估各项的数据来源：

| 指标 | 数据来源 | 计算方式 |
|---|---|---|
| 平均满意度 | `conversations.satisfaction` | 满意的会话数除以已评价的会话数。未评价的会话不计入 |
| 平均评分 | `conversation_annotations.rating` | 全部标注的评分平均值 |
| 标注覆盖率 | `conversation_annotations` | 有标注的会话数除以已结束的会话数 |
| 需要优化的会话数量 | `conversation_annotations.needs_optimization` | `needs_optimization` 为 1 的标注数量 |

费用分析页面上的"预计月费用"和"预算余额"两项在 V3 中显示为"未设置"，接口对这两项返回空值。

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
| 用户 — 会话 | 一对多 | 删除用户时会话保留，会话的 `user_id` 置空 |
| Agent — 会话 | 一对多 | 删除 Agent 时会话保留，会话的 `agent_id`、`agent_version_id` 置空 |
| Agent 版本 — 会话 | 一对多 | 删除版本快照时会话保留，会话的 `agent_version_id` 置空 |
| 会话 — 消息 | 一对多 | 删除会话时，消息一并删除 |
| 消息 — 链路步骤 | 一对多 | 删除消息时，链路步骤一并删除 |
| 会话 — 标注 | 一对一 | 删除会话时，标注一并删除 |

### 6.2 conversations（会话）

| 列 | 类型 | 可空 | 说明 |
|---|---|---|---|
| `id` | BIGINT (INTEGER) | 否 | 主键，自增 |
| `user_id` | BIGINT (INTEGER) | 否 | 发起对话的用户，外键 |
| `agent_id` | BIGINT (INTEGER) | 是 | 对话的 Agent，外键。直接与模型对话时为空 |
| `agent_version_id` | BIGINT (INTEGER) | 是 | 对话时使用的 Agent 版本快照，外键。直接与模型对话时为空 |
| `agent_name` | VARCHAR(200) (TEXT) | 是 | 对话时 Agent 的名称和版本号，例如"智能客服助手 v1.2"。Agent 被删除后，界面仍能显示对话是和哪个 Agent 进行的 |
| `user_name` | VARCHAR(50) (TEXT) | 是 | 发起对话的用户名。用户被删除后，界面仍能显示对话由谁发起 |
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

- 外键 `user_id`：删除用户时，会话的 `user_id` 置空（`ON DELETE SET NULL`），会话本身保留。
- 外键 `agent_id`：删除 Agent 时，会话的 `agent_id` 置空（`ON DELETE SET NULL`），会话本身保留。
- 外键 `agent_version_id`：删除版本快照时，会话的 `agent_version_id` 置空（`ON DELETE SET NULL`）。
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
| `agent_versions` | 被会话引用 | 不改动结构。`is_current` 的唯一性目前由服务层保证，V3 依赖它来决定对话使用的配置。回滚只是切换 `is_current` 指向的版本，不删除版本，也不影响已有的会话 |
| `models` | 被消息引用 | 不改动。模型被删除时，消息的 `model_id` 置空，消息保留 |
| `segments` | 检索时读取 | 不建外键，不改动 |
| `knowledge_bases` | 检索时读取 | Agent 配置中以标识引用，不改动 |

删除 Agent、Agent 版本或用户时的处理：**对话记录保留**。删除 Agent 后，它的会话、消息、链路步骤和标注都还在，会话的 `agent_id`、`agent_version_id` 变为空，界面根据 `agent_name` 显示"智能客服助手 v1.2（已删除）"。删除版本快照或删除用户时的处理相同。这样做的理由是对话记录是审计和统计的依据，不应因为删除一个 Agent 或一个用户而消失，而且删除操作无法撤销。

由此带来的规则：

- `user_id` 为空的会话，对普通用户不可见，只有超级管理员和持 `assistant:log` 的用户能查看。
- 所属 Agent 已被删除的会话不能继续对话（返回 `46007`），只能查看、标注和导出。
- 删除 Agent 时，服务层先把该 Agent 的全部会话的 `agent_id`、`agent_version_id` 置空，再删除 Agent。现有删除 Agent 的接口（`DELETE /api/v1/agents/{id}`，需要 `agent:manage` 权限）需要按此修改，并新增业务码 `46011`，在删除失败时使用。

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
| 模型测试页 | `/models/:id/test` | 继续作为直接与模型对话的入口，请求体不变（`model_id`）。读取登录凭证的键名改为 `access_token`（见下方约定 1） |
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
| 请求中提供了 `agent_id` 或 `model_id` 中的一个 | `code: 46009`，"需要提供 Agent 或模型，且只能提供一个" |
| 使用 `model_id` 时：模型存在且处于可用状态 | `code: 41003`，"模型不存在"；模型不可用时 `code: 46010`，"模型当前不可用" |
| 使用 `agent_id` 时：Agent 存在 | `code: 46001`，"Agent 不存在" |
| Agent 处于运行中状态（`status` 为 `active`） | `code: 46002`，"Agent 未启动" |
| Agent 有已发布的当前版本 | `code: 46003`，"Agent 尚未发布" |
| 当前版本配置了模型 | `code: 46004`，"Agent 未配置模型" |
| 配置中启用了工具（V3 不支持，见 D5） | `code: 46005`，"当前版本暂不支持启用工具的 Agent" |
| 给出的会话编号存在 | `code: 46006`，"会话不存在" |
| 给出的会话属于当前用户 | `code: 403`，"无权访问该会话" |
| 给出的会话所属的 Agent 或模型仍然存在 | `code: 46007`，"该会话所属的 Agent 或模型已被删除，不能继续对话" |
| 给出的会话属于同一个 Agent 或模型 | `code: 46007`，"该会话属于其他 Agent 或模型" |
| 该会话没有正在处理中的请求 | `code: 46008`，"该会话正在处理中，请稍后再试" |

以 `agent_id` 发起的对话执行表中关于 Agent 的各项检查；以 `model_id` 发起的对话跳过这些检查。检查按表中的顺序执行，遇到第一个不通过的检查就返回对应的错误。最后四项与**会话编号**有关，只在请求中给出了会话编号时才执行；开始一次新的会话时不执行这四项。

业务码的取值规则：未登录和无权限沿用 V2 的通用码 `401`、`403`，前端对这两个码有统一的处理（跳转登录、提示权限不足）。其余错误使用 V3 新增的业务码段 `46001` 起，接在 Agent 模块使用的 `45xxx` 之后。每个检查项对应一个业务码，便于前端按码显示不同的提示。

关于"运行中"这一项：现有代码在发布 Agent 后把它的状态设为已停止（`inactive`），需要手动启动才变为运行中。因此一个刚发布、还没启动的 Agent 不能对话。初始化数据中的 4 个 Agent，前 3 个既是已发布又是运行中，第 4 个是草稿状态。V3 保留这一行为，理由见 11.2。

### 8.3 会话的可见范围

| 用户身份 | 可以查看 | 可以删除 | 可以标注 |
|---|---|---|---|
| 超级管理员 | 全部会话 | 全部会话 | 全部会话 |
| 持 `assistant:log` 的用户 | 全部会话 | 全部会话 | 需要另有 `assistant:annotate` |
| 只持 `assistant:chat` 的用户 | 自己的会话 | 自己的会话 | 不能标注，只能提交满意或不满意的评价 |

"自己的会话"指 `conversations.user_id` 等于当前登录用户。服务层在查询时加入这个条件，不依赖前端过滤。发起对话的用户已被删除的会话（`user_id` 为空）不属于任何用户，只对超级管理员和持 `assistant:log` 的用户可见。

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
| 4 | 正常发送一条消息 | 收到一个带 `conversation_id` 的对象、若干 `choices[0].delta.content` 非空的对象、一个带用量信息的对象，最后是 `[DONE]` |
| 5 | 第 4 项完成后查询数据库 | 会话 1 条、消息 2 条（一条用户消息、一条助手消息）、链路步骤 5 条，Token 和耗时都已记录 |
| 6 | 在同一会话中发送第二条消息 | 会话的轮数变为 2，消息增加到 4 条，Token 和费用累加 |
| 7 | 用户 A 请求用户 B 的会话详情 | `code: 403` |
| 8 | 持 `assistant:log` 的用户请求用户 B 的会话详情 | `code: 200` |
| 9 | 保存一条标注后查询会话列表 | 该会话的标注状态为"已标注" |
| 10 | 提交满意评价后查询效果评估 | 平均满意度包含这次评价 |
| 11 | 模拟模型服务返回错误 | 收到带有 `error` 字段的事件；会话状态为 `error`；助手消息状态为 `failed`，并记录错误原因 |
| 12 | 删除一个有对话记录的 Agent | 删除成功；它的会话、消息、链路步骤、标注全部保留；会话的 `agent_id` 和 `agent_version_id` 为空，`agent_name` 仍记录着 Agent 的名称 |
| 13 | 删除一个发起过对话的用户 | 该用户的会话保留，`user_id` 为空；普通用户看不到这些会话，持 `assistant:log` 的用户可以看到 |
| 14 | 在同一会话中发送第二条消息期间，再发送第三条 | 第三条被拒绝，返回 `code: 46008`，提示该会话正在处理中 |
| 15 | 回复过程中用户取消 | 用户消息保留；助手消息的状态为 `cancelled`，内容是已生成的部分 |
| 16 | 统计接口的返回值 | 与直接查询对话记录计算出的结果一致 |
| 17 | 请求中同时给出 `agent_id` 和 `model_id` | `code: 46009` |
| 18 | 以 `model_id` 直接与模型对话 | 回复正常返回；会话的 `agent_id` 为空，`messages.model_id` 记录了所用的模型 |
| 19 | 以不可用状态的模型直接对话 | `code: 46010` |
| 20 | 所属 Agent 已被删除的会话继续对话 | `code: 46001`，提示 Agent 不存在 |
| 21 | 费用接口的返回值 | 本月费用、日均费用、费用分布有值；预计月费用和预算余额为空 |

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
| `_tools/spec/` | 新增会话领域的表结构定义（4 张表，见第六章；其中 `conversations` 对 `users`、`agents`、`agent_versions` 的外键都是删除时置空） |
| `script.sql` | 重新生成，包含 19 张表 |
| `init_data.sql` | 新增 4 个权限码、`user` 角色，调整授权矩阵 |
| `data_dictionary.md` | 重新生成 |
| `DATABASE_DESIGN.md` | 更新表清单、概念模型和物理模型 |
| ER 图 | 概念模型增加会话、消息、标注实体；物理模型增加会话领域的图。会话领域的表连同它们引用的现有表超过 5 张，按现有的"每张图不超过 5 张表"的约定需要拆成两张 |

---

## 十一、已做的决定和留待以后的事项

V3.0 初稿把一批问题列为"待确认"。V3.1 中，项目所有者授权按建议方案确定这些问题。本章记录每个问题的决定和理由，方便日后查阅和调整。

### 11.1 决定的原则

V3 的目标是让配置好的 Agent 能够真正使用起来。因此决定的优先顺序是：

1. 先保证核心流程（对话、记录、统计）稳定可用。
2. 依赖外部条件或需要单独做安全设计的功能，放到后面的版本。
3. 数据一旦丢失无法恢复的，宁可保留。

### 11.2 各项决定

| 事项 | 决定 | 理由 |
|---|---|---|
| 知识库检索方式（D4） | V3 使用关键词匹配；向量检索列入 V4 | 平台目前没有向量库，接入向量库需要选型、部署和给已有文档重新生成向量，工作量超过 V3 的范围。检索部分单独成模块，V4 可以只替换这一部分 |
| 工具调用（D5） | V3 不执行工具；工具调用列入 V4 | 执行工具意味着平台要向外发送请求、运行用户配置的函数，需要先设计安全控制。V3 遇到启用了工具的 Agent 时给出明确提示 |
| 模型协议（D2） | V3 只支持 OpenAI 兼容接口；Anthropic 协议列入 V4 | 初始化数据的 5 个供应商中有 4 个使用这种格式，覆盖了大部分场景。调用模型的代码按"一种协议一个客户端"组织，以后增加协议不影响对话流程 |
| 流式事件的格式（D6） | 沿用 OpenAI 流式接口的格式，不用初稿设计的自定义格式 | 前端模型测试页已经按这种格式写好了完整的解析代码，包括工具调用的处理。沿用它可以少改前端，V4 增加工具调用时也不用再改格式。这是唯一一处与初稿方案不同的决定 |
| 模型测试页 | 保留，作为直接与模型对话的入口；对话接口同时接受 `agent_id` 和 `model_id` | 模型测试页的用途是验证一个模型能否正常调用，与 Agent 的配置无关，两者都有需要。对话接口多支持一种请求方式的成本很低 |
| 普通使用者角色（D10） | 新增内置角色 `user`，只授予 `assistant:chat` | 现有的三个角色都是管理或观察用途。如果不新增角色，就只能把对话权限授予只读的 `viewer` 角色，与其定位不符 |
| 删除 Agent 或用户时的对话记录 | **保留**对话记录，只把会话中指向被删除对象的字段置空 | 对话记录是审计和统计的依据，删除操作无法撤销。初稿的做法是连同删除，改为保留。这是第二处与初稿方案不同的决定，涉及的变化见 6.2 和 6.6 |
| 发布后的运行状态 | 保留现有行为：发布后 Agent 处于已停止状态，需要手动启动 | 启动和停止是运营人员的控制手段。发布新版本后自动开始对外服务，可能与运营安排不一致。对话页面在 Agent 未启动时给出明确提示（`46002`） |
| 数据保留期限 | V3 不设期限，对话记录一直保留 | 当前没有明确的保留要求。如果以后数据量增大或有了合规要求，再增加定期清理功能 |
| 单个用户的会话数量上限 | V3 不限制。每个会话同一时刻只处理一个请求（见 6.3） | 平台在 V3 阶段是内部使用，用户数量有限。限制数量需要配套的提示和清理规则，等出现实际需要时再做 |
| 月度预算 | V3 暂不提供。费用分析页面不显示预算余额和预计月费用 | 预算金额由谁设置、是否按 Agent 分别设置，目前没有明确的需求。其余费用统计功能不受影响 |
| 统计报表导出 | 列入 V4 | 它是统计功能的附属功能，不影响 V3 的核心流程。会话导出（对话日志页面的导出）在 V3 中提供 |
| Token 用量的来源 | 优先使用模型接口返回的用量；接口没有返回时，按字符数估算，并在记录中标明为估算值 | 费用统计依赖 Token 数量，而不同的模型服务对流式用量返回的支持不一致。实施时先对每个供应商验证一次，把结果记录在本章 |

### 11.3 留给 V4 的内容

| 内容 | 来源 |
|---|---|
| 向量检索（接入向量库） | 11.2 |
| 工具调用 | 11.2 |
| Anthropic 模型协议 | 11.2 |
| 外部调用接口（API Key） | 1.3 |
| 审计日志 | 1.3 |
| 完整的记录级数据权限 | 1.3 |
| 统计报表导出 | 11.2 |
| 月度预算 | 11.2 |

### 11.4 实施时需要先验证的事项

以下事项无法通过阅读文档确定，需要在实施时验证，并把结论补充到本文档：

| 事项 | 验证方法 |
|---|---|
| 各模型供应商在流式请求中是否返回 Token 用量 | 用每个供应商各发起一次流式请求，查看返回内容 |
| 关键词检索在不同数据库下的表现 | SQLite 和 MySQL 对中英文、大小写的匹配规则不同，分别测试 |
| 删除 Agent 时把会话的外键置空 | 依赖数据库的外键动作，需要先完成 2.2 所述的外键开关修复，再在两种数据库上各验证一次 |

## 十二、变更记录

| 版本 | 日期 | 变更 |
|---|---|---|
| V3.0 | 2026-12-21 | 初稿：依据 V2 第九章的占位说明、V1 待实现功能清单和前端已有的页面与类型定义整理而成。包含对话接口、会话与链路记录、用量统计、4 个新权限码、4 张新表。所有决策待需求对齐确认 |
| V3.1 | 2026-12-21 | 项目所有者授权确定全部待确认事项：① 知识库检索用关键词匹配、不执行工具、只支持 OpenAI 兼容接口，向量检索、工具调用、Anthropic 协议列入 V4；② 流式事件改为沿用 OpenAI 流式接口的格式；③ 对话接口同时接受 `agent_id` 和 `model_id`，模型测试页保留；④ 删除 Agent 或用户时保留对话记录，会话的外键置空，新增 `agent_name`、`user_name` 两列；⑤ 新增内置角色 `user`；⑥ 发布后仍需手动启动、对话记录不设保留期限、不限制会话数量、暂不提供月度预算和统计报表导出 |
