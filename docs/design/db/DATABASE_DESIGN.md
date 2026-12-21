# 辰光 Agent 平台 · 数据库设计报告

> 版本 1.0 · 2026-12-21 · 分支 `rbac-v2`

## 1. 概述

### 1.1 设计范围与依据

本次设计覆盖辰光 Agent 平台**当前代码库中已实现**的全部业务数据：访问控制、模型、提示词、知识库、工具、智能体，共 6 个领域、15 张表、146 个列、11 个外键。

设计依据如下：

| 依据 | 说明 |
|---|---|
| `docs/PROJECT_SPEC.md`（V1） | 平台整体需求，业务表的来源 |
| `docs/prd/PROJECT_SPEC_V2.md`（V2.1） | RBAC 访问控制需求，权限码与角色授权矩阵的来源 |
| `docs/design/plans/*.md` | 11 个模块设计计划书 |
| `src/modules/*/model.py` | 当前 ORM 模型，列定义的事实来源 |

**V3 需求文档不在仓库中。** 仓库里没有 `docs/prd/PROJECT_SPEC_V3.md`，只有 V1 和 V2。V2 文档第九章为"智能助手"留了一个占位章节，预期范围是"统一对话入口、会话管理与用量统计"，没有需求细节。因此本设计不包含会话、消息、用量统计相关的表，只在第 11 章记录了这一缺口。V3 需求文档补齐后需要补做这部分设计。

### 1.2 数据库选型

| 类型 | 选型 | 用途 |
|---|---|---|
| 关系型 | MySQL 8.0+（生产）<br>SQLite（开发） | 全部业务数据 |
| NoSQL | Redis | 验证码等带过期时间的临时数据 |

关系型数据库在开发阶段和上线后使用不同的产品，这是本次设计重点处理的地方：

- **开发阶段用 SQLite。** 代码中 `DATABASE_URL` 为 `sqlite+aiosqlite:///./chenguang.db`，由 SQLAlchemy 的 `create_all` 建表，不需要安装数据库服务。
- **上线后用 MySQL。** `docker/docker-compose.yaml` 提供的是 `mysql:8.4`。
- **Redis 在开发阶段用 fakeredis。** 它是内存实现，接口与 Redis 相同；上线后换成真实 Redis，业务代码不需要修改。

### 1.3 产物清单

| 文件 | 内容 |
|---|---|
| `script.sql` | MySQL 建库建表脚本，15 张表；末尾附 SQLite 等价写法的改写规则 |
| `init_data.sql` | MySQL 初始化数据脚本，15 条插入语句，可重复执行 |
| `DATABASE_DESIGN.md` | 本报告 |
| `data_dictionary.md` | 数据字典：每张表的列、类型、默认值、约束、索引 |
| `er_conceptual.png` | 概念模型（ER 图） |
| `er_physical_access.png` | 物理模型（ER 图）：访问控制 |
| `er_physical_model_agent.png` | 物理模型（ER 图）：模型与智能体 |
| `er_physical_prompt_tool.png` | 物理模型（ER 图）：提示词与工具 |
| `er_physical_knowledge.png` | 物理模型（ER 图）：知识库 |
| `_tools/` | 生成与校验脚本，见第 10 章 |

## 2. 总体设计

### 2.1 数据存储分工

| 数据 | 存放位置 | 原因 |
|---|---|---|
| 用户、角色、权限、模型、提示词、知识库、工具、智能体 | MySQL / SQLite | 实体之间有关联，需要外键、唯一约束和事务 |
| 验证码 | Redis | 5 分钟后自动失效，用 Redis 的过期时间实现最简单 |
| 登录凭证（JWT） | 客户端保存，服务端不存储 | JWT 自带签名，服务端不需要查库就能验证 |
| 文档原始文件 | MinIO | 二进制文件不放进数据库，数据库只保存对象路径 `documents.minio_path` |
| 文档向量 | 未设计 | 当前分段表只保存原文，没有向量列，向量检索需要额外的向量库 |

### 2.2 表清单

| 领域 | 表 | 中文名 | 列数 | 外键 |
|---|---|---|---|---|
| 访问控制 | `users` | 用户 | 9 | 0 |
| 访问控制 | `roles` | 角色 | 6 | 0 |
| 访问控制 | `permissions` | 权限 | 6 | 0 |
| 访问控制 | `user_roles` | 用户-角色关联 | 2 | 2 |
| 访问控制 | `role_permissions` | 角色-权限关联 | 2 | 2 |
| 模型 | `model_providers` | 模型供应商 | 9 | 0 |
| 模型 | `models` | 大语言模型 | 14 | 1 |
| 提示词 | `prompts` | Prompt 模板 | 12 | 0 |
| 提示词 | `prompt_versions` | Prompt 版本快照 | 10 | 1 |
| 知识库 | `knowledge_bases` | 知识库 | 16 | 0 |
| 知识库 | `documents` | 知识库文档 | 14 | 1 |
| 知识库 | `segments` | 文档分段 | 10 | 2 |
| 工具 | `tools` | 工具 | 13 | 0 |
| 智能体 | `agents` | 智能体 | 13 | 1 |
| 智能体 | `agent_versions` | 智能体版本快照 | 10 | 1 |
| **合计** | **15 张表** | | **146** | **11** |

## 3. 概念模型

<p align="center">
  <img src="er_conceptual.png" alt="辰光 Agent 平台概念数据模型：13 个实体按访问控制、模型、提示词、工具、知识库、智能体六个领域划分">
</p>

概念模型共 13 个实体。两张关联表（`user_roles`、`role_permissions`）不单独画成实体，而是体现为多对多关系。

| 关系 | 类型 | 说明 |
|---|---|---|
| 用户 — 角色 | 多对多 | 通过 `user_roles` 关联 |
| 角色 — 权限 | 多对多 | 通过 `role_permissions` 关联 |
| 模型供应商 — 模型 | 一对多 | 一个供应商提供多个模型 |
| 模型 — 智能体 | 一对多 | 一个模型可被多个智能体选用；智能体可以不选模型 |
| 智能体 — 智能体版本 | 一对多 | 每次发布生成一个版本快照 |
| Prompt — Prompt 版本 | 一对多 | 每次发布生成一个版本快照 |
| 知识库 — 文档 | 一对多 | 一个知识库包含多个文档 |
| 文档 — 分段 | 一对多 | 一个文档切分成多个分段 |
| 工具 — 智能体 | 逻辑引用 | 没有外键；智能体配置（JSON）中记录工具标识 |

智能体是平台的核心实体，图中用橙色标出。它通过 `model_id` 引用模型，通过配置中的 Prompt 标识、知识库标识、工具标识使用其他三类资源。后三种关联没有建外键，原因见 8.2。

## 4. 物理模型

物理模型共 15 张表，拆成 4 张图，每张图不超过 5 张表。图中列出列名、数据类型和约束标记；连线从引用列指向被引用列，线上的文字说明删除被引用行时的动作。每一列的含义见 [data_dictionary.md](data_dictionary.md)。

图例：PK 主键，FK 外键，UQ 唯一键，NN 非空。

五张 ER 图（1 张概念模型、4 张物理模型）都是 3 倍缩放的高清 PNG，像素尺寸如下：

| 图 | 文件 | 像素尺寸 |
|---|---|---|
| 概念模型 | `er_conceptual.png` | 4920 × 2640 |
| 物理模型 · 访问控制 | `er_physical_access.png` | 4776 × 1824 |
| 物理模型 · 模型与智能体 | `er_physical_model_agent.png` | 5472 × 1656 |
| 物理模型 · 提示词与工具 | `er_physical_prompt_tool.png` | 3024 × 2664 |
| 物理模型 · 知识库 | `er_physical_knowledge.png` | 4344 × 1980 |

### 4.1 访问控制

<p align="center">
  <img src="er_physical_access.png" alt="物理数据模型 · 访问控制：users、roles、permissions 三张主表，以及 user_roles、role_permissions 两张关联表">
</p>

| 表 | 说明 |
|---|---|
| `users` | 用户。`username`、`email` 各自唯一。`is_superuser = 1` 的用户跳过全部权限校验 |
| `roles` | 角色，按 `code` 唯一 |
| `permissions` | 权限，编码格式为 `模块:操作`（如 `agent:manage`），`*:*` 表示全量权限 |
| `user_roles` | 用户与角色的关联，联合主键 `(user_id, role_id)` |
| `role_permissions` | 角色与权限的关联，联合主键 `(role_id, permission_id)` |

删除规则：删除用户、角色或权限时，两张关联表中对应的关联行一并删除，动作都是 `ON DELETE CASCADE`。

### 4.2 模型与智能体

<p align="center">
  <img src="er_physical_model_agent.png" alt="物理数据模型 · 模型与智能体：model_providers、models、agents、agent_versions 四张表">
</p>

| 表 | 说明 |
|---|---|
| `model_providers` | 模型供应商。`api_key` 保存调用供应商接口的密钥 |
| `models` | 模型。`model_id` 是调用接口时使用的标识符（如 `gpt-4o`），全表唯一 |
| `agents` | 智能体。`model_id` 可以为空；`config` 保存完整配置 |
| `agent_versions` | 智能体版本快照。`(agent_id, version)` 联合唯一 |

删除规则：

- 删除供应商时，它名下的模型一并删除（`ON DELETE CASCADE`）。
- 删除模型时，引用该模型的智能体**不删除**，只把 `agents.model_id` 置为空（`ON DELETE SET NULL`）。
- 删除智能体时，它的版本快照一并删除（`ON DELETE CASCADE`）。

智能体对模型的引用采用"置空"而不是"禁止删除"，是因为智能体是用户长期配置的资产：模型下线后，智能体应当保留下来，由用户改选新的模型。

### 4.3 提示词与工具

<p align="center">
  <img src="er_physical_prompt_tool.png" alt="物理数据模型 · 提示词与工具：prompts、prompt_versions、tools 三张表">
</p>

| 表 | 说明 |
|---|---|
| `prompts` | Prompt 模板。`name` 唯一；`tags` 和 `variables` 是 JSON 数组 |
| `prompt_versions` | Prompt 版本快照。`(prompt_id, version)` 联合唯一 |
| `tools` | 工具。`name` 唯一；`function_definition` 是 Function Calling 的参数定义 |

删除规则：删除 Prompt 时，它的版本快照一并删除（`ON DELETE CASCADE`）。`tools` 表与其他表之间没有外键。

### 4.4 知识库

<p align="center">
  <img src="er_physical_knowledge.png" alt="物理数据模型 · 知识库：knowledge_bases、documents、segments 三张表">
</p>

| 表 | 说明 |
|---|---|
| `knowledge_bases` | 知识库。保存分段参数（方式、大小、重叠）和检索参数（策略、返回数、相似度阈值） |
| `documents` | 文档。`minio_path` 指向 MinIO 中的原始文件 |
| `segments` | 分段。`(document_id, position)` 联合唯一，保证同一文档内的分段序号不重复 |

删除规则：删除知识库时，它名下的文档和分段一并删除；删除文档时，它的分段一并删除。动作都是 `ON DELETE CASCADE`。

这里需要注意两点：

- **数据库的级联删除不会删除 MinIO 中的文件。** 业务层在删除知识库或文档时，应当先删除 MinIO 中的对象，再删除数据库记录，否则会留下无人引用的文件。
- **`segments` 表同时引用知识库和文档。** 多出一个 `knowledge_base_id` 列，是为了能按知识库直接查询分段，不必每次与 `documents` 表联查。

## 5. 设计约定

### 5.1 命名约定

| 对象 | 约定 | 示例 |
|---|---|---|
| 表名 | 小写，下划线分隔；关联表由两个实体名拼接而成 | `knowledge_bases`、`user_roles` |
| 主键 | 统一命名为 `id`，自增整数 | `id BIGINT AUTO_INCREMENT` |
| 外键列 | 被引用表的单数形式 + `_id` | `knowledge_base_id`、`agent_id` |
| 布尔列 | 以 `is_` 开头 | `is_default`、`is_current` |
| 数量列 | 以 `_count` 结尾 | `document_count`、`call_count_7d` |
| 时间列 | 以 `_at` 结尾 | `created_at`、`published_at` |
| 外键约束 | `fk_表名_被引用表` | `fk_agents_model` |
| 唯一键 | `uk_表名_列名` | `uk_users_username` |
| 二级索引 | `idx_表名_列名` | `idx_models_provider` |
| 字符集 | `utf8mb4`，排序规则 `utf8mb4_0900_ai_ci` | |

### 5.2 类型约定

| 用途 | MySQL | SQLite | 说明 |
|---|---|---|---|
| 主键、外键、数量 | `BIGINT` / `INT` | `INTEGER` | |
| 布尔 | `TINYINT(1)` | `INTEGER` | 取值 0 / 1 |
| 短文本 | `VARCHAR(n)` | `TEXT` | SQLite 不限长度，长度上限由应用层校验 |
| 长文本 | `TEXT` | `TEXT` | |
| 结构化配置 | `JSON` | `TEXT` | SQLite 以文本保存，支持 JSON 函数 |
| 价格、比率 | `DECIMAL(p,s)` | `NUMERIC` | 不用浮点类型，避免精度误差 |
| 相似度阈值 | `FLOAT` | `REAL` | |
| 时间 | `DATETIME` | `TEXT` | SQLite 没有日期类型，比较和排序依赖文本格式 |

审计列：除两张关联表外，所有表都带 `created_at` 和 `updated_at`，默认值为当前时间。`updated_at` 在 MySQL 中带 `ON UPDATE CURRENT_TIMESTAMP`，行被更新时自动刷新。

### 5.3 Redis 键设计

当前代码只使用一类 Redis 键：

| 键格式 | 值 | 过期时间 | 用途 |
|---|---|---|---|
| `captcha:{captcha_id}` | 4 位验证码文本 | 300 秒 | 图形验证码 |

验证码流程：服务端生成验证码和一个 UUID（即 `captcha_id`），以 `captcha:{captcha_id}` 为键把验证码存入 Redis，然后把 `captcha_id` 和验证码图片返回给前端。登录时前端提交 `captcha_id` 和用户输入的验证码，服务端按键取出验证码进行比对，比对之后立即删除该键。

Redis 实例当前使用 0 号库。建议后续新增的键都像验证码一样带业务前缀，便于按前缀查看和清理。

权限校验目前每次都查询数据库，没有使用缓存。如果将来需要缓存用户权限，可以增加 `perm:{user_id}` 键（过期时间 5 分钟），并在角色或授权变更时删除相关键。这只是预留方案，代码中没有实现。

## 6. 约束与索引

### 6.1 外键与删除规则

| 引用表.列 | 被引用的列 | 删除被引用行时 |
|---|---|---|
| `user_roles.user_id` | `users.id` | 级联删除关联行 |
| `user_roles.role_id` | `roles.id` | 级联删除关联行 |
| `role_permissions.role_id` | `roles.id` | 级联删除关联行 |
| `role_permissions.permission_id` | `permissions.id` | 级联删除关联行 |
| `models.provider_id` | `model_providers.id` | 级联删除关联行 |
| `agents.model_id` | `models.id` | 置空：`agents.model_id` 变为 NULL |
| `agent_versions.agent_id` | `agents.id` | 级联删除关联行 |
| `prompt_versions.prompt_id` | `prompts.id` | 级联删除关联行 |
| `documents.knowledge_base_id` | `knowledge_bases.id` | 级联删除关联行 |
| `segments.knowledge_base_id` | `knowledge_bases.id` | 级联删除关联行 |
| `segments.document_id` | `documents.id` | 级联删除关联行 |

### 6.2 唯一键

| 表 | 唯一键 | 作用 |
|---|---|---|
| `users` | `username` | 登录名不能重复 |
| `users` | `email` | 邮箱不能重复 |
| `roles` | `code` | 角色编码不能重复 |
| `permissions` | `code` | 权限编码不能重复 |
| `model_providers` | `name` | 供应商名称不能重复 |
| `models` | `model_id` | 模型标识符不能重复 |
| `prompts` | `name` | Prompt 名称不能重复 |
| `prompt_versions` | `(prompt_id, version)` | 同一 Prompt 内版本号不能重复 |
| `knowledge_bases` | `name` | 知识库名称不能重复 |
| `segments` | `(document_id, position)` | 同一文档内分段序号不能重复 |
| `tools` | `name` | 工具名称不能重复 |
| `agent_versions` | `(agent_id, version)` | 同一智能体内版本号不能重复 |

12 个唯一键中有 6 个是本次设计新增的：`model_providers.name`、`prompts.name`、`knowledge_bases.name`、`segments` 的联合唯一键，以及两张版本表的联合唯一键。当前 ORM 模型中没有这些约束，详见第 8 章。

### 6.3 二级索引

| 表 | 索引列 | 支撑的查询 |
|---|---|---|
| `user_roles` | `role_id` | 按角色查用户。联合主键 `(user_id, role_id)` 已覆盖按用户查角色 |
| `role_permissions` | `permission_id` | 按权限查角色 |
| `models` | `provider_id` | 按供应商查模型 |
| `prompts` | `(category, status)` | 按分类和状态筛选 Prompt |
| `knowledge_bases` | `status` | 按状态筛选知识库 |
| `documents` | `(knowledge_base_id, status)` | 在知识库内按状态筛选文档 |
| `segments` | `knowledge_base_id` | 按知识库查分段 |
| `tools` | `(type, status)` | 按类型和状态筛选工具 |
| `agents` | `status` | 按状态筛选智能体 |
| `agents` | `(type, status)` | 按类型和状态筛选智能体 |

### 6.4 由服务层保证的规则

以下规则无法用唯一约束直接表达，由服务层代码保证，数据库不强制：

| 规则 | 说明 |
|---|---|
| 默认模型至多一个 | `models.is_default = 1` 的行最多一行 |
| 当前版本至多一个 | 每个 Prompt、每个智能体，`is_current = 1` 的版本最多一个 |

## 7. SQLite 与 MySQL 的差异处理

### 7.1 类型与语法差异

| 差异点 | MySQL 写法 | SQLite 写法 | 影响 |
|---|---|---|---|
| 自增主键 | `BIGINT AUTO_INCREMENT` | `INTEGER PRIMARY KEY AUTOINCREMENT` | 应用层不需要处理 |
| 布尔 | `TINYINT(1)` | `INTEGER` | 读写都是 0 / 1 |
| JSON | `JSON` | `TEXT` | 当前 ORM 模型使用 SQLAlchemy 的 `JSON` 类型，两种数据库下都由驱动负责序列化 |
| 时间 | `DATETIME` | `TEXT` | SQLite 没有日期类型，比较和排序依赖文本格式 |
| 外键定义位置 | 独立的 `CONSTRAINT` 子句 | `CREATE TABLE` 内的表级约束 | 只影响手工编写 DDL 的写法 |
| 自动更新时间 | `ON UPDATE CURRENT_TIMESTAMP` | 不支持 | SQLite 下由 ORM 在更新时写入 `updated_at` |
| 排序规则 | `utf8mb4_0900_ai_ci`，不区分大小写 | 默认区分大小写 | 见 7.3 |

### 7.2 SQLite 的外键开关

SQLite 默认不检查外键。`src/infra/database.py` 创建引擎时没有设置外键开关，因此**当前开发环境中，外键约束和级联删除都不生效**。例如删除一个角色后，`user_roles` 中仍然残留指向它的关联行。

建议在 `database.py` 中为 SQLite 引擎注册连接事件，在每个连接上执行 `PRAGMA foreign_keys = ON`，使开发环境和生产环境的删除行为一致：

```python
from sqlalchemy import event


def _enable_sqlite_foreign_keys(dbapi_connection, connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys = ON")
    cursor.close()


if settings.DATABASE_URL.startswith("sqlite"):
    event.listen(engine.sync_engine, "connect", _enable_sqlite_foreign_keys)
```

### 7.3 大小写敏感

MySQL 的 `utf8mb4_0900_ai_ci` 是不区分大小写的排序规则（`_ci` 即 case-insensitive），SQLite 默认区分大小写。这带来两个行为差异：

- **唯一键**：在 MySQL 下，`Admin` 与 `admin` 被视为重复；在 SQLite 下不重复。
- **登录校验**：在 MySQL 下，输入 `Admin` 可以登录 `admin` 账号；在 SQLite 下不能。

如果希望两种环境的行为一致，有两种做法：把 MySQL 中 `users.username`、`roles.code`、`permissions.code` 等列改用区分大小写的排序规则（如 `utf8mb4_0900_as_cs`）；或者在应用层统一把登录名和编码转成小写后再比较。本设计保持 MySQL 的默认行为，没有做改动，上线前需要确认采用哪种做法。

## 8. 与当前 ORM 模型的差异

本次设计以当前 ORM 模型为基础，并补充了约束和索引。`script.sql` 与 `src/modules/*/model.py` 的差异如下。

### 8.1 新增的约束和索引

| 差异 | 说明 |
|---|---|
| 新增 6 个唯一键 | 见 6.2。防止出现重复的供应商名称、Prompt 名称、知识库名称、版本号和分段序号 |
| 新增 10 个二级索引 | 见 6.3。覆盖按状态、分类、所属上级筛选的查询 |
| 显式命名全部约束 | ORM 通过 `create_all` 建出的约束名由 SQLAlchemy 自动生成，与 `script.sql` 中的名字不一致 |

开发库由 `create_all` 建表，生产库由 `script.sql` 建表，因此两边的约束名不同，开发库也没有这 6 个唯一键和 10 个索引。如果希望两边完全一致，应当改用 Alembic 迁移管理表结构，把 `script.sql` 中的约束和索引写进迁移脚本。

### 8.2 有意不设的约束

| 对象 | 决定 | 原因 |
|---|---|---|
| `agents.name` | 不设唯一键 | 开发库中已有多个同名的"验收Agent"，加上唯一键会导致现有数据无法迁移。是否去重由业务决定 |
| 智能体与 Prompt、知识库、工具的关联 | 不设外键 | 这些标识保存在 `agents.config` 的 JSON 中（`prompt.promptTemplateId`、`rag.knowledgeBaseIds`、`tools.toolIds`）。被引用的 Prompt、知识库或工具被删除后，智能体仍然保留，运行时由服务层判断资源是否存在 |

## 9. SQLite 迁移到 MySQL 的建议

上线时需要把数据从 SQLite 迁移到 MySQL。两种数据库的表结构一一对应（见第 7 章），可以按表逐个导出、导入：

1. **建表**：在 MySQL 中执行 `script.sql`。
2. **导出源数据**：从 SQLite 按依赖顺序导出每张表的数据，先导出被引用的表，再导出引用它的表。顺序与 `script.sql` 的建表顺序相同。
3. **导入并校验**：按同样的顺序写入 MySQL，然后核对每张表的行数与源库一致，并执行下面的外键检查。
4. **切换连接**：把 `DATABASE_URL` 改为 MySQL 的连接地址，重启服务。

外键完整性检查（示例：找出引用了不存在的模型的智能体，查询结果应为空）：

```sql
SELECT a.id FROM agents a
LEFT JOIN models m ON m.id = a.model_id
WHERE a.model_id IS NOT NULL AND m.id IS NULL;
```

迁移时需要人工处理的两类数据：

| 数据 | 问题 | 处理方式 |
|---|---|---|
| 时间列 | SQLite 中是文本，格式由写入方决定，可能不统一 | 导出时统一格式化为 `YYYY-MM-DD HH:MM:SS` |
| JSON 列 | SQLite 中是文本形式的 JSON；MySQL 的 `JSON` 类型会校验格式 | 导入前确认每条记录都是合法的 JSON |

## 10. 脚本说明与校验

### 10.1 执行方式

在 MySQL 8.0 或更高版本中依次执行：

```bash
mysql -uroot -p < script.sql
mysql -uroot -p chenguang < init_data.sql
```

`script.sql` 会创建数据库 `chenguang` 并建表。它会先删除同名的旧表，**只适用于空库或可以清空的库**。

`init_data.sql` 可以重复执行：每类数据插入前，先把目标表的行数存入会话变量，行数为 0 才插入。在目标表非空时，整类数据都会跳过，不会只补充缺失的行。

### 10.2 产物如何生成

所有产物由 `_tools` 下的脚本生成。表结构只定义在 `_tools/spec` 一处，`script.sql`、数据字典和 ER 图都由它派生，修改表结构只需改这一处。在本目录下执行：

| 命令 | 产物 |
|---|---|
| `python -m _tools.gen_script_sql` | `script.sql` |
| `python -m _tools.assemble_init_data` | `init_data.sql`（由 `_tools/parts/*.sql.part` 拼装） |
| `python -m _tools.gen_data_dictionary` | `data_dictionary.md` |
| `python -m _tools.gen_diagrams` | `_tools/diagram/html/er_*.html`（ER 图的源文件） |
| `python -m _tools.render_png 3` | 5 个 `er_*.png`（3 倍缩放的高清图） |

### 10.3 已完成的校验

本机没有安装 MySQL，也没有 Docker，因此两个 SQL 脚本**没有在真实的 MySQL 上执行过**。作为替代，用 SQLite 实际执行了等价的语句：

| 校验脚本 | 校验内容 | 结果 |
|---|---|---|
| `_tools/verify_sqlite.py` | 按 `script.sql` 的表结构在 SQLite 内存库中建 15 张表，核对外键的数量和定义，并验证唯一键、级联删除、置空的行为 | 通过 |
| `_tools/verify_init_data.py` | 把 `init_data.sql` 转换成 SQLite 可执行的形式后执行两遍，核对各表行数、外键完整性和重复执行后的结果 | 通过 |
| `_tools/verify_init_data.py` | 静态检查 15 条插入语句，确认没有语句同时读写同一张表 | 通过 |

第三项检查针对的是 MySQL 的限制：MySQL 不允许一条语句在插入的同时查询同一张表（错误 1093）。`init_data.sql` 因此采用"先把行数存入会话变量，再比较"的写法。

`init_data.sql` 执行后各表的行数：

| 表 | 行数 | 表 | 行数 |
|---|---|---|---|
| `permissions` | 24 | `prompts` | 4 |
| `roles` | 3 | `prompt_versions` | 4 |
| `role_permissions` | 19 | `knowledge_bases` | 3 |
| `users` | 1 | `documents` | 4 |
| `user_roles` | 1 | `segments` | 8 |
| `model_providers` | 5 | `tools` | 4 |
| `models` | 10 | `agents` | 4 |
| | | `agent_versions` | 4 |

### 10.4 尚未验证的部分

- **MySQL 语法**：`script.sql` 和 `init_data.sql` 只经过人工审阅。上线前需要在 MySQL 8.0 或 8.4 上各执行一遍。
- **MySQL 专有行为**：会话变量（`SET @var = ...`）、`JSON` 类型、`NOW()` 等在 MySQL 下的实际行为没有经过运行验证。

### 10.5 安全说明

- `init_data.sql` 中 `model_providers.api_key` 的值都是无效的演示字符串，上线前必须替换。
- `api_key` 目前以明文保存。建议改为加密后保存，或者只放在配置中心、不存入数据库。
- 演示账号 `admin` 的密码是 `123456`。`init_data.sql` 中保存的是它的 bcrypt 哈希，上线前应修改密码或删除该账号。

## 11. 后续事项

| 事项 | 说明 |
|---|---|
| V3 智能助手的表设计 | 等待 V3 需求文档。预期需要新增会话、消息、用量统计三类表 |
| 在 MySQL 8 上执行两个脚本 | 见 10.4 |
| 开启 SQLite 外键开关 | 见 7.2 |
| 确认大小写敏感策略 | 见 7.3 |
| 向量库选型 | 分段表只保存原文，向量检索需要额外的向量库 |
| 把新增的唯一键和索引同步到 ORM 模型 | 当前 ORM 模型没有这些约束，开发库不会自动获得它们 |
| ER 图的配色 | 见下方说明 |

ER 图使用 diagram-design 工具自带的默认配色（浅灰底色、深蓝灰色线条、砖红色强调），没有按平台的品牌定制。如果需要与平台界面一致的配色，可以再调整。

在 Markdown 预览中，图片通过 `<p align="center">` 居中显示；直接打开 PNG 文件时，图片查看器会把图片显示在窗口中央。
