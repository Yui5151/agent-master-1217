# 数据字典

本字典由 `_tools/gen_data_dictionary.py` 根据 `_tools/spec` 生成，与 [script.sql](script.sql) 使用同一份表结构定义。
修改表结构时请改 `_tools/spec`，然后重新生成本文件，不要手工编辑。

阅读说明：

- 「键」一栏：PK 主键，FK 外键，UQ 唯一键成员列。
- 「SQLite 类型」只在与 MySQL 写法不同的列上填写，其余列两种数据库的写法相同。
- 可空列为「否」表示该列带 `NOT NULL`。

## 表清单

| 表名 | 中文名 | 领域 | 列数 | 外键 |
|---|---|---|---|---|
| `users` | 用户 | 访问控制 | 9 | 0 |
| `roles` | 角色 | 访问控制 | 6 | 0 |
| `permissions` | 权限 | 访问控制 | 6 | 0 |
| `user_roles` | 用户-角色关联 | 访问控制 | 2 | 2 |
| `role_permissions` | 角色-权限关联 | 访问控制 | 2 | 2 |
| `model_providers` | 模型供应商 | 模型 | 9 | 0 |
| `models` | 大语言模型 | 模型 | 14 | 1 |
| `prompts` | Prompt 模板 | 提示词 | 12 | 0 |
| `prompt_versions` | Prompt 版本快照 | 提示词 | 10 | 1 |
| `knowledge_bases` | 知识库 | 知识库 | 16 | 0 |
| `documents` | 知识库文档 | 知识库 | 14 | 1 |
| `segments` | 文档分段 | 知识库 | 10 | 2 |
| `tools` | 工具 | 工具 | 13 | 0 |
| `agents` | 智能体 | 智能体 | 13 | 1 |
| `agent_versions` | 智能体版本快照 | 智能体 | 10 | 1 |
| **合计 15 张表** | | | **146** | **11** |

## 访问控制

### users · 用户

所属领域：访问控制。

| 列名 | MySQL 类型 | SQLite 类型 | 键 | 可空 | 默认值 | 说明 |
|---|---|---|---|---|---|---|
| `id` | BIGINT | INTEGER | PK | 否 | 自增 | 主键 |
| `username` | VARCHAR(50) | TEXT | UQ | 否 |  | 登录名 |
| `email` | VARCHAR(100) | TEXT | UQ | 否 |  | 邮箱 |
| `hashed_password` | VARCHAR(255) | TEXT |  | 否 |  | 密码哈希（bcrypt） |
| `is_active` | TINYINT(1) | INTEGER |  | 否 | `1` | 是否启用：0 停用 / 1 启用 |
| `is_superuser` | TINYINT(1) | INTEGER |  | 否 | `0` | 是否超级管理员（绕过全部权限校验） |
| `last_login` | DATETIME | TEXT |  | 是 |  | 最后登录时间 |
| `created_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 创建时间 |
| `updated_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 更新时间 |

唯一键：
- `uk_users_username`：(`username`)
- `uk_users_email`：(`email`)

### roles · 角色

所属领域：访问控制。

| 列名 | MySQL 类型 | SQLite 类型 | 键 | 可空 | 默认值 | 说明 |
|---|---|---|---|---|---|---|
| `id` | BIGINT | INTEGER | PK | 否 | 自增 | 主键 |
| `code` | VARCHAR(100) | TEXT | UQ | 否 |  | 角色编码，如 admin / operator / viewer |
| `name` | VARCHAR(100) | TEXT |  | 否 |  | 角色名称 |
| `description` | VARCHAR(200) | TEXT |  | 是 |  | 角色描述 |
| `created_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 创建时间 |
| `updated_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 更新时间 |

唯一键：
- `uk_roles_code`：(`code`)

### permissions · 权限

所属领域：访问控制。

| 列名 | MySQL 类型 | SQLite 类型 | 键 | 可空 | 默认值 | 说明 |
|---|---|---|---|---|---|---|
| `id` | BIGINT | INTEGER | PK | 否 | 自增 | 主键 |
| `code` | VARCHAR(100) | TEXT | UQ | 否 |  | 权限编码，格式 模块:操作，如 agent:manage |
| `name` | VARCHAR(100) | TEXT |  | 否 |  | 权限名称 |
| `description` | VARCHAR(200) | TEXT |  | 是 |  | 权限描述 |
| `created_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 创建时间 |
| `updated_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 更新时间 |

唯一键：
- `uk_permissions_code`：(`code`)

### user_roles · 用户-角色关联

所属领域：访问控制。

| 列名 | MySQL 类型 | SQLite 类型 | 键 | 可空 | 默认值 | 说明 |
|---|---|---|---|---|---|---|
| `user_id` | BIGINT | INTEGER | PK / FK | 否 |  | 用户 ID |
| `role_id` | BIGINT | INTEGER | PK / FK | 否 |  | 角色 ID |

二级索引：
- `idx_user_roles_role`：(`role_id`)

外键：
- `fk_user_roles_user`：`user_id` → `users.id`，删除被引用行时 CASCADE
- `fk_user_roles_role`：`role_id` → `roles.id`，删除被引用行时 CASCADE

### role_permissions · 角色-权限关联

所属领域：访问控制。

| 列名 | MySQL 类型 | SQLite 类型 | 键 | 可空 | 默认值 | 说明 |
|---|---|---|---|---|---|---|
| `role_id` | BIGINT | INTEGER | PK / FK | 否 |  | 角色 ID |
| `permission_id` | BIGINT | INTEGER | PK / FK | 否 |  | 权限 ID |

二级索引：
- `idx_role_permissions_permission`：(`permission_id`)

外键：
- `fk_role_permissions_role`：`role_id` → `roles.id`，删除被引用行时 CASCADE
- `fk_role_permissions_permission`：`permission_id` → `permissions.id`，删除被引用行时 CASCADE

## 模型

### model_providers · 模型供应商

所属领域：模型。

| 列名 | MySQL 类型 | SQLite 类型 | 键 | 可空 | 默认值 | 说明 |
|---|---|---|---|---|---|---|
| `id` | BIGINT | INTEGER | PK | 否 | 自增 | 主键 |
| `name` | VARCHAR(100) | TEXT | UQ | 否 |  | 供应商名称 |
| `type` | VARCHAR(50) | TEXT |  | 否 |  | 类型：openai / anthropic / aliyun / azure / local / custom |
| `status` | VARCHAR(50) | TEXT |  | 否 | `'disconnected'` | 连接状态：connected / disconnected / error |
| `endpoint` | VARCHAR(500) | TEXT |  | 否 |  | API 端点地址 |
| `api_key` | TEXT |  |  | 是 |  | API 密钥（应加密后存储） |
| `description` | VARCHAR(500) | TEXT |  | 是 |  | 供应商描述 |
| `created_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 创建时间 |
| `updated_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 更新时间 |

唯一键：
- `uk_model_providers_name`：(`name`)

### models · 大语言模型

所属领域：模型。

| 列名 | MySQL 类型 | SQLite 类型 | 键 | 可空 | 默认值 | 说明 |
|---|---|---|---|---|---|---|
| `id` | BIGINT | INTEGER | PK | 否 | 自增 | 主键 |
| `name` | VARCHAR(100) | TEXT |  | 否 |  | 模型显示名称 |
| `model_id` | VARCHAR(100) | TEXT | UQ | 否 |  | 模型标识符，如 gpt-4o |
| `provider_id` | BIGINT | INTEGER | FK | 否 |  | 所属供应商 ID |
| `capabilities` | VARCHAR(500) | TEXT |  | 是 |  | 能力标签，逗号分隔：function_call,vision,streaming |
| `context_length` | INT | INTEGER |  | 否 | `4096` | 上下文窗口大小（tokens） |
| `status` | VARCHAR(50) | TEXT |  | 否 | `'available'` | 状态：available / unavailable / rate_limited |
| `input_price` | DECIMAL(10,6) | NUMERIC |  | 否 | `0` | 输入价格（每 1K tokens） |
| `output_price` | DECIMAL(10,6) | NUMERIC |  | 否 | `0` | 输出价格（每 1K tokens） |
| `currency` | VARCHAR(10) | TEXT |  | 否 | `'USD'` | 货币单位 |
| `is_default` | TINYINT(1) | INTEGER |  | 否 | `0` | 是否为默认模型（全局至多一个） |
| `description` | TEXT |  |  | 是 |  | 模型描述 |
| `created_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 创建时间 |
| `updated_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 更新时间 |

唯一键：
- `uk_models_model_id`：(`model_id`)

二级索引：
- `idx_models_provider`：(`provider_id`)

外键：
- `fk_models_provider`：`provider_id` → `model_providers.id`，删除被引用行时 CASCADE

## 提示词

### prompts · Prompt 模板

所属领域：提示词。

| 列名 | MySQL 类型 | SQLite 类型 | 键 | 可空 | 默认值 | 说明 |
|---|---|---|---|---|---|---|
| `id` | BIGINT | INTEGER | PK | 否 | 自增 | 主键 |
| `name` | VARCHAR(200) | TEXT | UQ | 否 |  | Prompt 名称 |
| `description` | VARCHAR(500) | TEXT |  | 是 |  | 描述 |
| `category` | VARCHAR(50) | TEXT |  | 否 | `'general'` | 分类 |
| `tags` | JSON | TEXT |  | 是 |  | 标签列表，JSON 数组 |
| `content` | TEXT |  |  | 否 |  | Prompt 正文内容 |
| `variables` | JSON | TEXT |  | 是 |  | 变量定义，JSON 数组 |
| `version` | VARCHAR(50) | TEXT |  | 否 | `'v0.1'` | 当前版本号 |
| `status` | VARCHAR(50) | TEXT |  | 否 | `'draft'` | 状态：draft / published |
| `created_by` | VARCHAR(100) | TEXT |  | 是 |  | 创建者 |
| `created_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 创建时间 |
| `updated_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 更新时间 |

唯一键：
- `uk_prompts_name`：(`name`)

二级索引：
- `idx_prompts_category_status`：(`category`, `status`)

### prompt_versions · Prompt 版本快照

所属领域：提示词。

| 列名 | MySQL 类型 | SQLite 类型 | 键 | 可空 | 默认值 | 说明 |
|---|---|---|---|---|---|---|
| `id` | BIGINT | INTEGER | PK | 否 | 自增 | 主键 |
| `prompt_id` | BIGINT | INTEGER | FK / UQ | 否 |  | 所属 Prompt ID |
| `version` | VARCHAR(50) | TEXT | UQ | 否 |  | 版本号 |
| `content` | TEXT |  |  | 否 |  | 该版本的内容快照 |
| `changelog` | VARCHAR(500) | TEXT |  | 是 |  | 变更说明 |
| `is_current` | TINYINT(1) | INTEGER |  | 否 | `0` | 是否为当前版本 |
| `published_by` | VARCHAR(100) | TEXT |  | 是 |  | 发布者 |
| `published_at` | DATETIME | TEXT |  | 是 |  | 发布时间 |
| `created_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 创建时间 |
| `updated_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 更新时间 |

唯一键：
- `uk_prompt_versions_prompt_version`：(`prompt_id`, `version`)

外键：
- `fk_prompt_versions_prompt`：`prompt_id` → `prompts.id`，删除被引用行时 CASCADE

## 知识库

### knowledge_bases · 知识库

所属领域：知识库。

| 列名 | MySQL 类型 | SQLite 类型 | 键 | 可空 | 默认值 | 说明 |
|---|---|---|---|---|---|---|
| `id` | BIGINT | INTEGER | PK | 否 | 自增 | 主键 |
| `name` | VARCHAR(200) | TEXT | UQ | 否 |  | 知识库名称 |
| `description` | VARCHAR(500) | TEXT |  | 是 |  | 描述 |
| `status` | VARCHAR(50) | TEXT |  | 否 | `'empty'` | 状态：ready / indexing / error / empty |
| `document_count` | INT | INTEGER |  | 否 | `0` | 文档数量 |
| `segment_count` | INT | INTEGER |  | 否 | `0` | 分段数量 |
| `embedding_model` | VARCHAR(100) | TEXT |  | 否 | `'text-embedding-ada-002'` | 向量化模型 |
| `chunk_method` | VARCHAR(20) | TEXT |  | 否 | `'fixed'` | 分段方式：fixed / sentence / paragraph |
| `chunk_size` | INT | INTEGER |  | 否 | `500` | 分段大小（tokens） |
| `chunk_overlap` | INT | INTEGER |  | 否 | `50` | 重叠大小（tokens） |
| `retrieval_strategy` | VARCHAR(20) | TEXT |  | 否 | `'hybrid'` | 检索策略：vector / fulltext / hybrid |
| `top_k` | INT | INTEGER |  | 否 | `5` | 检索返回结果数 |
| `similarity_threshold` | FLOAT | REAL |  | 否 | `0.7` | 相似度阈值 |
| `created_by` | VARCHAR(100) | TEXT |  | 是 |  | 创建者 |
| `created_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 创建时间 |
| `updated_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 更新时间 |

唯一键：
- `uk_knowledge_bases_name`：(`name`)

二级索引：
- `idx_knowledge_bases_status`：(`status`)

### documents · 知识库文档

所属领域：知识库。

| 列名 | MySQL 类型 | SQLite 类型 | 键 | 可空 | 默认值 | 说明 |
|---|---|---|---|---|---|---|
| `id` | BIGINT | INTEGER | PK | 否 | 自增 | 主键 |
| `knowledge_base_id` | BIGINT | INTEGER | FK | 否 |  | 所属知识库 ID |
| `file_name` | VARCHAR(500) | TEXT |  | 否 |  | 原始文件名 |
| `file_type` | VARCHAR(50) | TEXT |  | 否 |  | 扩展名（小写），如 pdf / docx / md |
| `file_size` | VARCHAR(50) | TEXT |  | 是 |  | 人类可读的文件大小，如 12.3KB |
| `minio_path` | VARCHAR(1000) | TEXT |  | 是 |  | MinIO 对象路径 |
| `status` | VARCHAR(50) | TEXT |  | 否 | `'pending'` | 处理状态：pending / processing / completed / failed |
| `segment_count` | INT | INTEGER |  | 否 | `0` | 分段数量 |
| `word_count` | INT | INTEGER |  | 否 | `0` | 字数 |
| `error_message` | TEXT |  |  | 是 |  | 错误信息 |
| `uploaded_by` | VARCHAR(100) | TEXT |  | 是 |  | 上传者用户 ID |
| `processed_at` | DATETIME | TEXT |  | 是 |  | 处理完成时间 |
| `created_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 创建时间 |
| `updated_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 更新时间 |

二级索引：
- `idx_documents_kb_status`：(`knowledge_base_id`, `status`)

外键：
- `fk_documents_knowledge_base`：`knowledge_base_id` → `knowledge_bases.id`，删除被引用行时 CASCADE

### segments · 文档分段

所属领域：知识库。

| 列名 | MySQL 类型 | SQLite 类型 | 键 | 可空 | 默认值 | 说明 |
|---|---|---|---|---|---|---|
| `id` | BIGINT | INTEGER | PK | 否 | 自增 | 主键 |
| `knowledge_base_id` | BIGINT | INTEGER | FK | 否 |  | 所属知识库 ID |
| `document_id` | BIGINT | INTEGER | FK / UQ | 否 |  | 所属文档 ID |
| `position` | INT | INTEGER | UQ | 否 |  | 在文档中的位置序号 |
| `content` | TEXT |  |  | 否 |  | 分段内容 |
| `word_count` | INT | INTEGER |  | 否 | `0` | 字数 |
| `token_count` | INT | INTEGER |  | 否 | `0` | Token 数 |
| `hit_count` | INT | INTEGER |  | 否 | `0` | 检索命中次数 |
| `created_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 创建时间 |
| `updated_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 更新时间 |

唯一键：
- `uk_segments_document_position`：(`document_id`, `position`)

二级索引：
- `idx_segments_knowledge_base`：(`knowledge_base_id`)

外键：
- `fk_segments_knowledge_base`：`knowledge_base_id` → `knowledge_bases.id`，删除被引用行时 CASCADE
- `fk_segments_document`：`document_id` → `documents.id`，删除被引用行时 CASCADE

## 工具

### tools · 工具

所属领域：工具。

| 列名 | MySQL 类型 | SQLite 类型 | 键 | 可空 | 默认值 | 说明 |
|---|---|---|---|---|---|---|
| `id` | BIGINT | INTEGER | PK | 否 | 自增 | 主键 |
| `name` | VARCHAR(200) | TEXT | UQ | 否 |  | 工具名称 |
| `description` | TEXT |  |  | 是 |  | 工具描述 |
| `type` | VARCHAR(50) | TEXT |  | 否 |  | 类型：builtin / http_api / custom_function |
| `status` | VARCHAR(50) | TEXT |  | 否 | `'disabled'` | 状态：enabled / disabled / error |
| `config` | JSON | TEXT |  | 是 |  | 工具配置（因类型而异） |
| `function_definition` | JSON | TEXT |  | 是 |  | Function Calling 定义（OpenAI 格式） |
| `call_count_7d` | INT | INTEGER |  | 否 | `0` | 近 7 天调用次数 |
| `success_rate` | DECIMAL(5,2) | NUMERIC |  | 否 | `0` | 成功率 % |
| `avg_latency` | INT | INTEGER |  | 否 | `0` | 平均延迟（ms） |
| `created_by` | VARCHAR(100) | TEXT |  | 是 |  | 创建者 |
| `created_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 创建时间 |
| `updated_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 更新时间 |

唯一键：
- `uk_tools_name`：(`name`)

二级索引：
- `idx_tools_type_status`：(`type`, `status`)

## 智能体

### agents · 智能体

所属领域：智能体。

| 列名 | MySQL 类型 | SQLite 类型 | 键 | 可空 | 默认值 | 说明 |
|---|---|---|---|---|---|---|
| `id` | BIGINT | INTEGER | PK | 否 | 自增 | 主键 |
| `name` | VARCHAR(200) | TEXT |  | 否 |  | Agent 名称 |
| `description` | TEXT |  |  | 是 |  | 描述 |
| `type` | VARCHAR(50) | TEXT |  | 否 |  | 类型：conversation / tool / analysis / creative / workflow |
| `status` | VARCHAR(50) | TEXT |  | 否 | `'draft'` | 状态：active / inactive / error / draft |
| `model_id` | BIGINT | INTEGER | FK | 是 |  | 关联的模型 ID |
| `config` | JSON | TEXT |  | 是 |  | 完整配置：model / prompt / rag / tools / advanced |
| `success_rate` | DECIMAL(5,2) | NUMERIC |  | 否 | `0` | 成功率 % |
| `call_count_7d` | INT | INTEGER |  | 否 | `0` | 近 7 天调用次数 |
| `version` | VARCHAR(50) | TEXT |  | 否 | `'v0.1'` | 当前版本号 |
| `created_by` | VARCHAR(100) | TEXT |  | 是 |  | 创建者 |
| `created_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 创建时间 |
| `updated_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 更新时间 |

二级索引：
- `idx_agents_status`：(`status`)
- `idx_agents_type_status`：(`type`, `status`)

外键：
- `fk_agents_model`：`model_id` → `models.id`，删除被引用行时 SET NULL

### agent_versions · 智能体版本快照

所属领域：智能体。

| 列名 | MySQL 类型 | SQLite 类型 | 键 | 可空 | 默认值 | 说明 |
|---|---|---|---|---|---|---|
| `id` | BIGINT | INTEGER | PK | 否 | 自增 | 主键 |
| `agent_id` | BIGINT | INTEGER | FK / UQ | 否 |  | 所属 Agent ID |
| `version` | VARCHAR(50) | TEXT | UQ | 否 |  | 版本号 |
| `config` | JSON | TEXT |  | 是 |  | 该版本的配置快照 |
| `changelog` | VARCHAR(500) | TEXT |  | 是 |  | 变更说明 |
| `is_current` | TINYINT(1) | INTEGER |  | 否 | `0` | 是否为当前版本 |
| `published_by` | VARCHAR(100) | TEXT |  | 是 |  | 发布者 |
| `published_at` | DATETIME | TEXT |  | 是 |  | 发布时间 |
| `created_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 创建时间 |
| `updated_at` | DATETIME | TEXT |  | 否 | `CURRENT_TIMESTAMP` | 更新时间 |

唯一键：
- `uk_agent_versions_agent_version`：(`agent_id`, `version`)

外键：
- `fk_agent_versions_agent`：`agent_id` → `agents.id`，删除被引用行时 CASCADE

