-- ============================================================================
--  荣创 / 辰光 Agent 平台 · 数据库建库建表脚本
-- ============================================================================
--  目标数据库 : MySQL 8.0+（开发环境使用 SQLite，见文件末尾「附录 A」）
--  字符集     : utf8mb4 / utf8mb4_0900_ai_ci
--  字符集说明 : docker/docker-compose.yaml 中的 MySQL 镜像默认使用
--               utf8mb4_unicode_ci；两种排序规则只在个别语种的比较规则上
--               有差别，本库的等值比较（编码、名称、登录名）不受影响。
--               如需与容器保持一致，把下面的 COLLATE 改为 utf8mb4_unicode_ci。
--  执行方式   : mysql -uroot -p < script.sql
--               然后执行初始化数据：mysql -uroot -p chenguang < init_data.sql
--  生成方式   : 本文件由 _tools/gen_script_sql.py 根据 _tools/spec 生成，
--               请勿手工修改；调整表结构请修改 _tools/spec 后重新生成。
--  依据文档   : docs/PROJECT_SPEC.md（V1）
--               docs/prd/PROJECT_SPEC_V2.md（V2.1，RBAC 访问控制）
--               docs/design/plans/*.md（11 个模块设计计划书）
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. 建库
-- ----------------------------------------------------------------------------
CREATE DATABASE IF NOT EXISTS chenguang
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_0900_ai_ci;

USE chenguang;
SET NAMES utf8mb4;

-- 建表阶段关闭外键检查，保证表的书写顺序不影响执行
SET FOREIGN_KEY_CHECKS = 0;


-- ----------------------------------------------------------------------------
-- 1. 访问控制
-- ----------------------------------------------------------------------------

-- 用户（9 列）
DROP TABLE IF EXISTS `users`;
CREATE TABLE `users` (
  `id`              BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  `username`        VARCHAR(50) NOT NULL COMMENT '登录名',
  `email`           VARCHAR(100) NOT NULL COMMENT '邮箱',
  `hashed_password` VARCHAR(255) NOT NULL COMMENT '密码哈希（bcrypt）',
  `is_active`       TINYINT(1) NOT NULL DEFAULT 1 COMMENT '是否启用：0 停用 / 1 启用',
  `is_superuser`    TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否超级管理员（绕过全部权限校验）',
  `last_login`      DATETIME NULL COMMENT '最后登录时间',
  `created_at`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_users_username` (`username`),
  UNIQUE KEY `uk_users_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='用户';

-- 角色（6 列）
DROP TABLE IF EXISTS `roles`;
CREATE TABLE `roles` (
  `id`          BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  `code`        VARCHAR(100) NOT NULL COMMENT '角色编码，如 admin / operator / viewer',
  `name`        VARCHAR(100) NOT NULL COMMENT '角色名称',
  `description` VARCHAR(200) NULL COMMENT '角色描述',
  `created_at`  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_roles_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='角色';

-- 权限（6 列）
DROP TABLE IF EXISTS `permissions`;
CREATE TABLE `permissions` (
  `id`          BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  `code`        VARCHAR(100) NOT NULL COMMENT '权限编码，格式 模块:操作，如 agent:manage',
  `name`        VARCHAR(100) NOT NULL COMMENT '权限名称',
  `description` VARCHAR(200) NULL COMMENT '权限描述',
  `created_at`  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_permissions_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='权限';

-- 用户-角色关联（2 列）
DROP TABLE IF EXISTS `user_roles`;
CREATE TABLE `user_roles` (
  `user_id` BIGINT NOT NULL COMMENT '用户 ID',
  `role_id` BIGINT NOT NULL COMMENT '角色 ID',
  PRIMARY KEY (`user_id`, `role_id`),
  KEY `idx_user_roles_role` (`role_id`),
  CONSTRAINT `fk_user_roles_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_user_roles_role` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='用户-角色关联';

-- 角色-权限关联（2 列）
DROP TABLE IF EXISTS `role_permissions`;
CREATE TABLE `role_permissions` (
  `role_id`       BIGINT NOT NULL COMMENT '角色 ID',
  `permission_id` BIGINT NOT NULL COMMENT '权限 ID',
  PRIMARY KEY (`role_id`, `permission_id`),
  KEY `idx_role_permissions_permission` (`permission_id`),
  CONSTRAINT `fk_role_permissions_role` FOREIGN KEY (`role_id`) REFERENCES `roles` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_role_permissions_permission` FOREIGN KEY (`permission_id`) REFERENCES `permissions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='角色-权限关联';


-- ----------------------------------------------------------------------------
-- 2. 模型
-- ----------------------------------------------------------------------------

-- 模型供应商（9 列）
DROP TABLE IF EXISTS `model_providers`;
CREATE TABLE `model_providers` (
  `id`          BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  `name`        VARCHAR(100) NOT NULL COMMENT '供应商名称',
  `type`        VARCHAR(50) NOT NULL COMMENT '类型：openai / anthropic / aliyun / azure / local / custom',
  `status`      VARCHAR(50) NOT NULL DEFAULT 'disconnected' COMMENT '连接状态：connected / disconnected / error',
  `endpoint`    VARCHAR(500) NOT NULL COMMENT 'API 端点地址',
  `api_key`     TEXT NULL COMMENT 'API 密钥（应加密后存储）',
  `description` VARCHAR(500) NULL COMMENT '供应商描述',
  `created_at`  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_model_providers_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='模型供应商';

-- 大语言模型（14 列）
DROP TABLE IF EXISTS `models`;
CREATE TABLE `models` (
  `id`             BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  `name`           VARCHAR(100) NOT NULL COMMENT '模型显示名称',
  `model_id`       VARCHAR(100) NOT NULL COMMENT '模型标识符，如 gpt-4o',
  `provider_id`    BIGINT NOT NULL COMMENT '所属供应商 ID',
  `capabilities`   VARCHAR(500) NULL COMMENT '能力标签，逗号分隔：function_call,vision,streaming',
  `context_length` INT NOT NULL DEFAULT 4096 COMMENT '上下文窗口大小（tokens）',
  `status`         VARCHAR(50) NOT NULL DEFAULT 'available' COMMENT '状态：available / unavailable / rate_limited',
  `input_price`    DECIMAL(10,6) NOT NULL DEFAULT 0 COMMENT '输入价格（每 1K tokens）',
  `output_price`   DECIMAL(10,6) NOT NULL DEFAULT 0 COMMENT '输出价格（每 1K tokens）',
  `currency`       VARCHAR(10) NOT NULL DEFAULT 'USD' COMMENT '货币单位',
  `is_default`     TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否为默认模型（全局至多一个）',
  `description`    TEXT NULL COMMENT '模型描述',
  `created_at`     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_models_model_id` (`model_id`),
  KEY `idx_models_provider` (`provider_id`),
  CONSTRAINT `fk_models_provider` FOREIGN KEY (`provider_id`) REFERENCES `model_providers` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='大语言模型';


-- ----------------------------------------------------------------------------
-- 3. 提示词
-- ----------------------------------------------------------------------------

-- Prompt 模板（12 列）
DROP TABLE IF EXISTS `prompts`;
CREATE TABLE `prompts` (
  `id`          BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  `name`        VARCHAR(200) NOT NULL COMMENT 'Prompt 名称',
  `description` VARCHAR(500) NULL COMMENT '描述',
  `category`    VARCHAR(50) NOT NULL DEFAULT 'general' COMMENT '分类',
  `tags`        JSON NULL COMMENT '标签列表，JSON 数组',
  `content`     TEXT NOT NULL COMMENT 'Prompt 正文内容',
  `variables`   JSON NULL COMMENT '变量定义，JSON 数组',
  `version`     VARCHAR(50) NOT NULL DEFAULT 'v0.1' COMMENT '当前版本号',
  `status`      VARCHAR(50) NOT NULL DEFAULT 'draft' COMMENT '状态：draft / published',
  `created_by`  VARCHAR(100) NULL COMMENT '创建者',
  `created_at`  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_prompts_name` (`name`),
  KEY `idx_prompts_category_status` (`category`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Prompt 模板';

-- Prompt 版本快照（10 列）
DROP TABLE IF EXISTS `prompt_versions`;
CREATE TABLE `prompt_versions` (
  `id`           BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  `prompt_id`    BIGINT NOT NULL COMMENT '所属 Prompt ID',
  `version`      VARCHAR(50) NOT NULL COMMENT '版本号',
  `content`      TEXT NOT NULL COMMENT '该版本的内容快照',
  `changelog`    VARCHAR(500) NULL COMMENT '变更说明',
  `is_current`   TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否为当前版本',
  `published_by` VARCHAR(100) NULL COMMENT '发布者',
  `published_at` DATETIME NULL COMMENT '发布时间',
  `created_at`   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_prompt_versions_prompt_version` (`prompt_id`, `version`),
  CONSTRAINT `fk_prompt_versions_prompt` FOREIGN KEY (`prompt_id`) REFERENCES `prompts` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='Prompt 版本快照';


-- ----------------------------------------------------------------------------
-- 4. 知识库
-- ----------------------------------------------------------------------------

-- 知识库（16 列）
DROP TABLE IF EXISTS `knowledge_bases`;
CREATE TABLE `knowledge_bases` (
  `id`                   BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  `name`                 VARCHAR(200) NOT NULL COMMENT '知识库名称',
  `description`          VARCHAR(500) NULL COMMENT '描述',
  `status`               VARCHAR(50) NOT NULL DEFAULT 'empty' COMMENT '状态：ready / indexing / error / empty',
  `document_count`       INT NOT NULL DEFAULT 0 COMMENT '文档数量',
  `segment_count`        INT NOT NULL DEFAULT 0 COMMENT '分段数量',
  `embedding_model`      VARCHAR(100) NOT NULL DEFAULT 'text-embedding-ada-002' COMMENT '向量化模型',
  `chunk_method`         VARCHAR(20) NOT NULL DEFAULT 'fixed' COMMENT '分段方式：fixed / sentence / paragraph',
  `chunk_size`           INT NOT NULL DEFAULT 500 COMMENT '分段大小（tokens）',
  `chunk_overlap`        INT NOT NULL DEFAULT 50 COMMENT '重叠大小（tokens）',
  `retrieval_strategy`   VARCHAR(20) NOT NULL DEFAULT 'hybrid' COMMENT '检索策略：vector / fulltext / hybrid',
  `top_k`                INT NOT NULL DEFAULT 5 COMMENT '检索返回结果数',
  `similarity_threshold` FLOAT NOT NULL DEFAULT 0.7 COMMENT '相似度阈值',
  `created_by`           VARCHAR(100) NULL COMMENT '创建者',
  `created_at`           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`           DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_knowledge_bases_name` (`name`),
  KEY `idx_knowledge_bases_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='知识库';

-- 知识库文档（14 列）
DROP TABLE IF EXISTS `documents`;
CREATE TABLE `documents` (
  `id`                BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  `knowledge_base_id` BIGINT NOT NULL COMMENT '所属知识库 ID',
  `file_name`         VARCHAR(500) NOT NULL COMMENT '原始文件名',
  `file_type`         VARCHAR(50) NOT NULL COMMENT '扩展名（小写），如 pdf / docx / md',
  `file_size`         VARCHAR(50) NULL COMMENT '人类可读的文件大小，如 12.3KB',
  `minio_path`        VARCHAR(1000) NULL COMMENT 'MinIO 对象路径',
  `status`            VARCHAR(50) NOT NULL DEFAULT 'pending' COMMENT '处理状态：pending / processing / completed / failed',
  `segment_count`     INT NOT NULL DEFAULT 0 COMMENT '分段数量',
  `word_count`        INT NOT NULL DEFAULT 0 COMMENT '字数',
  `error_message`     TEXT NULL COMMENT '错误信息',
  `uploaded_by`       VARCHAR(100) NULL COMMENT '上传者用户 ID',
  `processed_at`      DATETIME NULL COMMENT '处理完成时间',
  `created_at`        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  KEY `idx_documents_kb_status` (`knowledge_base_id`, `status`),
  CONSTRAINT `fk_documents_knowledge_base` FOREIGN KEY (`knowledge_base_id`) REFERENCES `knowledge_bases` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='知识库文档';

-- 文档分段（10 列）
DROP TABLE IF EXISTS `segments`;
CREATE TABLE `segments` (
  `id`                BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  `knowledge_base_id` BIGINT NOT NULL COMMENT '所属知识库 ID',
  `document_id`       BIGINT NOT NULL COMMENT '所属文档 ID',
  `position`          INT NOT NULL COMMENT '在文档中的位置序号',
  `content`           TEXT NOT NULL COMMENT '分段内容',
  `word_count`        INT NOT NULL DEFAULT 0 COMMENT '字数',
  `token_count`       INT NOT NULL DEFAULT 0 COMMENT 'Token 数',
  `hit_count`         INT NOT NULL DEFAULT 0 COMMENT '检索命中次数',
  `created_at`        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_segments_document_position` (`document_id`, `position`),
  KEY `idx_segments_knowledge_base` (`knowledge_base_id`),
  CONSTRAINT `fk_segments_knowledge_base` FOREIGN KEY (`knowledge_base_id`) REFERENCES `knowledge_bases` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_segments_document` FOREIGN KEY (`document_id`) REFERENCES `documents` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='文档分段';


-- ----------------------------------------------------------------------------
-- 5. 工具
-- ----------------------------------------------------------------------------

-- 工具（13 列）
DROP TABLE IF EXISTS `tools`;
CREATE TABLE `tools` (
  `id`                  BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  `name`                VARCHAR(200) NOT NULL COMMENT '工具名称',
  `description`         TEXT NULL COMMENT '工具描述',
  `type`                VARCHAR(50) NOT NULL COMMENT '类型：builtin / http_api / custom_function',
  `status`              VARCHAR(50) NOT NULL DEFAULT 'disabled' COMMENT '状态：enabled / disabled / error',
  `config`              JSON NULL COMMENT '工具配置（因类型而异）',
  `function_definition` JSON NULL COMMENT 'Function Calling 定义（OpenAI 格式）',
  `call_count_7d`       INT NOT NULL DEFAULT 0 COMMENT '近 7 天调用次数',
  `success_rate`        DECIMAL(5,2) NOT NULL DEFAULT 0 COMMENT '成功率 %',
  `avg_latency`         INT NOT NULL DEFAULT 0 COMMENT '平均延迟（ms）',
  `created_by`          VARCHAR(100) NULL COMMENT '创建者',
  `created_at`          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_tools_name` (`name`),
  KEY `idx_tools_type_status` (`type`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='工具';


-- ----------------------------------------------------------------------------
-- 6. 智能体
-- ----------------------------------------------------------------------------

-- 智能体（13 列）
DROP TABLE IF EXISTS `agents`;
CREATE TABLE `agents` (
  `id`            BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  `name`          VARCHAR(200) NOT NULL COMMENT 'Agent 名称',
  `description`   TEXT NULL COMMENT '描述',
  `type`          VARCHAR(50) NOT NULL COMMENT '类型：conversation / tool / analysis / creative / workflow',
  `status`        VARCHAR(50) NOT NULL DEFAULT 'draft' COMMENT '状态：active / inactive / error / draft',
  `model_id`      BIGINT NULL COMMENT '关联的模型 ID',
  `config`        JSON NULL COMMENT '完整配置：model / prompt / rag / tools / advanced',
  `success_rate`  DECIMAL(5,2) NOT NULL DEFAULT 0 COMMENT '成功率 %',
  `call_count_7d` INT NOT NULL DEFAULT 0 COMMENT '近 7 天调用次数',
  `version`       VARCHAR(50) NOT NULL DEFAULT 'v0.1' COMMENT '当前版本号',
  `created_by`    VARCHAR(100) NULL COMMENT '创建者',
  `created_at`    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  KEY `idx_agents_status` (`status`),
  KEY `idx_agents_type_status` (`type`, `status`),
  CONSTRAINT `fk_agents_model` FOREIGN KEY (`model_id`) REFERENCES `models` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='智能体';

-- 智能体版本快照（10 列）
DROP TABLE IF EXISTS `agent_versions`;
CREATE TABLE `agent_versions` (
  `id`           BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  `agent_id`     BIGINT NOT NULL COMMENT '所属 Agent ID',
  `version`      VARCHAR(50) NOT NULL COMMENT '版本号',
  `config`       JSON NULL COMMENT '该版本的配置快照',
  `changelog`    VARCHAR(500) NULL COMMENT '变更说明',
  `is_current`   TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否为当前版本',
  `published_by` VARCHAR(100) NULL COMMENT '发布者',
  `published_at` DATETIME NULL COMMENT '发布时间',
  `created_at`   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
  `updated_at`   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_agent_versions_agent_version` (`agent_id`, `version`),
  CONSTRAINT `fk_agent_versions_agent` FOREIGN KEY (`agent_id`) REFERENCES `agents` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='智能体版本快照';

-- ----------------------------------------------------------------------------
-- 恢复外键检查，并校验外键完整性
-- ----------------------------------------------------------------------------
SET FOREIGN_KEY_CHECKS = 1;

-- ============================================================================
--  附录 A · SQLite 开发环境的对应关系
-- ============================================================================
--  当前代码在开发环境使用 SQLite（src/core/config.py 的 DATABASE_URL 为
--  sqlite+aiosqlite:///./chenguang.db），建表由 SQLAlchemy 的
--  Base.metadata.create_all 完成，不执行本脚本。
--  若需要在 SQLite 中手工执行与本文件等价的 DDL，差异只有四点：
--    1. 去掉 CREATE DATABASE / USE / SET NAMES / SET FOREIGN_KEY_CHECKS；
--    2. AUTO_INCREMENT -> INTEGER PRIMARY KEY AUTOINCREMENT；
--    3. TINYINT(1) -> INTEGER，JSON -> TEXT，DATETIME -> TEXT；
--    4. 删除所有 CONSTRAINT ... FOREIGN KEY 行，改为在每条 CREATE TABLE 末尾
--       用逗号追加 FOREIGN KEY (列) REFERENCES 表 (列) ON DELETE 动作，
--       并在建表前执行 PRAGMA foreign_keys = ON。
--  SQLite 默认不启用外键约束，必须显式执行 PRAGMA foreign_keys = ON，
--  否则 ON DELETE CASCADE / SET NULL 不会生效。
-- ============================================================================
