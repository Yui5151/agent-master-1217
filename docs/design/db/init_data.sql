-- ============================================================================
--  荣创 / 辰光 Agent 平台 · 初始化数据脚本
-- ============================================================================
--  目标数据库 : MySQL 8.0+，在 script.sql 之后执行
--  执行方式   : mysql -uroot -p chenguang < init_data.sql
--  幂等性     : 每类数据插入前，先把目标表的行数存入会话变量，为 0 才插入；
--               重复执行不会产生重复数据
--  数据来源   : 与仓库根目录 init_data.py 的种子数据保持一致
--               （权限码表见 PRD V2 §5.1，角色授权矩阵见 PRD V2 §5.2）
--  演示账号   : admin / 123456（超级管理员）
--  安全提示   : model_providers.api_key 中的值均为无效的演示字符串；
--               上线前请替换为真实密钥，并建议改为加密存储或由配置中心注入。
--  维护约定   : 新增或调整初始化数据时，同步修改仓库根目录的 init_data.py，
--               使 SQL 脚本与 Python 种子脚本的数据保持一致。
-- ============================================================================

USE chenguang;
SET NAMES utf8mb4;

-- ----------------------------------------------------------------------------
-- 1. 权限（PRD V2 §5.1：23 个模块权限码 + 1 个全量码，共 24 个）
-- ----------------------------------------------------------------------------
SET @permissions_count = (SELECT COUNT(*) FROM permissions);
INSERT INTO permissions (code, name, description)
SELECT * FROM (SELECT
  'user:list' AS code, '查看用户' AS name, '用户查询/详情/搜索' AS description
  UNION ALL SELECT 'user:create', '创建用户', '新建用户'
  UNION ALL SELECT 'user:update', '修改用户', '编辑用户信息'
  UNION ALL SELECT 'user:delete', '删除用户', '删除用户'
  UNION ALL SELECT 'role:list', '查看角色', '角色查询/详情'
  UNION ALL SELECT 'role:create', '创建角色', '新建角色'
  UNION ALL SELECT 'role:update', '修改角色', '编辑角色'
  UNION ALL SELECT 'role:delete', '删除角色', '删除角色'
  UNION ALL SELECT 'role:assign', '分配角色/权限', '给用户分配角色、给角色分配权限'
  UNION ALL SELECT 'permission:list', '查看权限', '权限查询'
  UNION ALL SELECT 'permission:manage', '管理权限', '权限增删改'
  UNION ALL SELECT 'agent:list', '查看Agent', '列表/详情/版本列表'
  UNION ALL SELECT 'agent:manage', '管理Agent', '创建/更新/删除/启停/发布/回滚'
  UNION ALL SELECT 'model:list', '查看模型', '列表/详情'
  UNION ALL SELECT 'model:manage', '管理模型', '增删改'
  UNION ALL SELECT 'provider:list', '查看供应商', '列表/详情'
  UNION ALL SELECT 'provider:manage', '管理供应商', '增删改/测试连接'
  UNION ALL SELECT 'prompt:list', '查看Prompt', '列表/详情/版本列表'
  UNION ALL SELECT 'prompt:manage', '管理Prompt', '创建/更新/删除/发布/回滚'
  UNION ALL SELECT 'knowledge:list', '查看知识库', '知识库/文档/分段查询'
  UNION ALL SELECT 'knowledge:manage', '管理知识库', '增删改配置、上传/删除/重试文档、编辑/删除分段、检索测试'
  UNION ALL SELECT 'tool:list', '查看工具', '列表/详情'
  UNION ALL SELECT 'tool:manage', '管理工具', '注册/更新/删除/启用/禁用/测试'
  UNION ALL SELECT '*:*', '全量权限', '命中所有权限码（仅授给管理型角色）'
) AS seed
WHERE @permissions_count = 0;

-- ----------------------------------------------------------------------------
-- 2. 角色（PRD V2 §5.2 内置角色）
-- ----------------------------------------------------------------------------
SET @roles_count = (SELECT COUNT(*) FROM roles);
INSERT INTO roles (code, name, description)
SELECT * FROM (SELECT
  'admin' AS code, '管理员' AS name, '系统管理员,拥有全部权限' AS description
  UNION ALL SELECT 'operator', '运营人员', '日常业务操作人员'
  UNION ALL SELECT 'viewer', '只读观察者', '全模块只读'
) AS seed
WHERE @roles_count = 0;

-- ----------------------------------------------------------------------------
-- 3. 角色-权限授权矩阵（PRD V2 §5.2）
--    admin    -> *:*
--    operator -> agent / model / provider / prompt 的只读码 + agent / knowledge / tool 的管理码
--    viewer   -> 9 个模块的 :list 只读码
-- ----------------------------------------------------------------------------
SET @role_permissions_count = (SELECT COUNT(*) FROM role_permissions);
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON (
       (r.code = 'admin'    AND p.code = '*:*')
    OR (r.code = 'operator' AND p.code IN (
           'agent:list', 'agent:manage', 'model:list', 'provider:list', 'prompt:list',
           'knowledge:list', 'knowledge:manage', 'tool:list', 'tool:manage'))
    OR (r.code = 'viewer'   AND p.code IN (
           'user:list', 'role:list', 'permission:list', 'agent:list', 'model:list',
           'provider:list', 'prompt:list', 'knowledge:list', 'tool:list'))
)
WHERE @role_permissions_count = 0;

-- ----------------------------------------------------------------------------
-- 4. 演示账号 admin / 123456（超级管理员，同时授予 admin 角色）
-- ----------------------------------------------------------------------------
SET @users_count = (SELECT COUNT(*) FROM users);
INSERT INTO users (username, email, hashed_password, is_superuser)
SELECT 'admin', 'admin@example.com',
       '$2b$12$HrD7dljvDSTCSn47TZreS.5P0FziVQ6Dv.YcQN7orJRyQy9Ou9Op.',
       1
WHERE @users_count = 0;

-- 给 admin 角色的演示账号授权（已存在同样的授权行时跳过）
SET @user_roles_admin = (SELECT COUNT(*) FROM user_roles ur
  JOIN users u ON u.id = ur.user_id JOIN roles r ON r.id = ur.role_id
  WHERE u.username = 'admin' AND u.is_superuser = 1 AND r.code = 'admin');
INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id
FROM users u
JOIN roles r ON r.code = 'admin'
WHERE u.username = 'admin'
  AND u.is_superuser = 1
  AND @user_roles_admin = 0;

-- ----------------------------------------------------------------------------
-- 5. 模型供应商（5 个）
--    api_key 均为无效的演示字符串，上线前必须替换
-- ----------------------------------------------------------------------------
SET @model_providers_count = (SELECT COUNT(*) FROM model_providers);
INSERT INTO model_providers (name, type, status, endpoint, api_key, description)
SELECT * FROM (SELECT
  'OpenAI' AS name, 'openai' AS type, 'connected' AS status,
  'https://api.openai.com/v1' AS endpoint, 'sk-demo-openai-key' AS api_key,
  'OpenAI 官方 API，支持 GPT-4o 等模型' AS description
  UNION ALL SELECT 'Anthropic', 'anthropic', 'connected', 'https://api.anthropic.com', 'sk-ant-demo-key', 'Anthropic Claude 系列模型'
  UNION ALL SELECT '阿里云通义千问', 'aliyun', 'connected', 'https://dashscope.aliyuncs.com/compatible-mode/v1', 'sk-demo-aliyun-key', '阿里云通义千问大模型服务'
  UNION ALL SELECT '智谱AI', 'custom', 'connected', 'https://open.bigmodel.cn/api/paas/v4', 'sk-demo-zhipu-key', '智谱 AI GLM 系列模型'
  UNION ALL SELECT 'DeepSeek', 'custom', 'connected', 'https://api.deepseek.com', 'sk-demo-deepseek-key', '深度求索 DeepSeek 大模型'
) AS seed
WHERE @model_providers_count = 0;

-- ----------------------------------------------------------------------------
-- 6. 模型（10 个，GPT-4o 为默认模型）
-- ----------------------------------------------------------------------------
SET @models_count = (SELECT COUNT(*) FROM models);
INSERT INTO models
  (name, model_id, provider_id, capabilities, context_length, status,
   input_price, output_price, currency, is_default, description)
SELECT seed.name, seed.model_id, p.id, seed.capabilities, seed.context_length, 'available',
       seed.input_price, seed.output_price, 'USD', seed.is_default, seed.description
FROM (SELECT
  'GPT-4o' AS name, 'gpt-4o' AS model_id, 'OpenAI' AS provider_name,
  'function_call,vision,streaming' AS capabilities, 128000 AS context_length,
  5.0 AS input_price, 15.0 AS output_price, 1 AS is_default,
  'OpenAI 旗舰多模态模型，支持视觉与工具调用' AS description
  UNION ALL SELECT 'GPT-4o Mini', 'gpt-4o-mini', 'OpenAI', 'function_call,streaming', 128000, 0.15, 0.6, 0, '轻量高效，适合日常对话与简单任务'
  UNION ALL SELECT 'Claude 3.5 Sonnet', 'claude-3-5-sonnet-20241022', 'Anthropic', 'function_call,streaming', 200000, 3.0, 15.0, 0, 'Anthropic 新一代主力模型，长上下文表现优秀'
  UNION ALL SELECT 'Claude 3.5 Haiku', 'claude-3-5-haiku-20241022', 'Anthropic', 'streaming', 200000, 0.8, 4.0, 0, 'Anthropic 轻量快速模型'
  UNION ALL SELECT '通义千问 Qwen-Max', 'qwen-max', '阿里云通义千问', 'function_call,streaming', 32000, 0.8, 2.0, 0, '阿里云旗舰推理模型'
  UNION ALL SELECT '通义千问 Qwen-Plus', 'qwen-plus', '阿里云通义千问', 'function_call,streaming', 128000, 0.28, 0.92, 0, '通义千问高性价比模型'
  UNION ALL SELECT '智谱 GLM-4', 'glm-4', '智谱AI', 'function_call,streaming', 128000, 1.0, 1.0, 0, '智谱 AI 通用大模型'
  UNION ALL SELECT '智谱 GLM-4-Flash', 'glm-4-flash', '智谱AI', 'streaming', 128000, 0.05, 0.05, 0, '智谱免费轻量模型'
  UNION ALL SELECT 'DeepSeek Chat', 'deepseek-chat', 'DeepSeek', 'function_call,streaming', 64000, 0.05, 0.28, 0, 'DeepSeek 通用对话模型'
  UNION ALL SELECT 'DeepSeek Coder', 'deepseek-coder', 'DeepSeek', 'function_call,streaming', 128000, 0.14, 0.28, 0, 'DeepSeek 代码生成专用模型'
) AS seed
JOIN model_providers p ON p.name = seed.provider_name
WHERE @models_count = 0;


-- ----------------------------------------------------------------------------
-- 7. Prompt（4 个）与版本快照（每个 1 个 v1.0 版本）
-- ----------------------------------------------------------------------------
SET @prompts_count = (SELECT COUNT(*) FROM prompts);
INSERT INTO prompts (name, description, category, tags, content, variables, version, status, created_by)
SELECT * FROM (SELECT
  '智能客服助手' AS name,
  '通用智能客服系统提示词' AS description,
  'customer_service' AS category,
  '["客服", "问答", "通用"]' AS tags,
  '你是一位专业、耐心的智能客服助手。
请遵循以下原则：
1. 始终使用礼貌、友好的语气回复用户。
2. 当不确定答案时，诚实告知并建议联系人工客服。
3. 优先使用知识库中的信息回答，不要编造事实。
4. 回复简洁明了，避免长篇大论。

用户问题：{{question}}' AS content,
  '[{"name": "question", "description": "用户提出的问题", "type": "string"}]' AS variables,
  'v1.0' AS version, 'published' AS status, 'admin' AS created_by
  UNION ALL SELECT '代码审查专家', '对代码进行专业审查并给出改进建议', 'development',
  '["代码", "审查", "开发"]',
  '你是一位资深代码审查专家。请对以下代码进行审查：

代码：
```{{language}}
{{code}}
```

请从以下维度分析：
1. 正确性：是否存在逻辑错误或边界问题
2. 性能：是否有可优化的空间
3. 安全性：是否存在潜在安全隐患
4. 可读性：命名、结构是否清晰
5. 给出具体改进建议',
  '[{"name": "language", "description": "编程语言", "type": "string"}, {"name": "code", "description": "待审查的代码", "type": "text"}]',
  'v1.0', 'published', 'admin'
  UNION ALL SELECT '文案润色助手', '润色和优化中文文案', 'writing',
  '["文案", "润色", "中文"]',
  '你是一位资深中文文案编辑。请对以下文案进行润色优化：

原文：
{{text}}

要求：
- 保持原意不变
- 语言更流畅、专业
- 突出核心卖点
- 控制在 {{max_length}} 字以内',
  '[{"name": "text", "description": "原始文案", "type": "text"}, {"name": "max_length", "description": "最大字数", "type": "number"}]',
  'v1.0', 'published', 'admin'
  UNION ALL SELECT '多语言翻译', '将文本翻译为指定语言', 'translation',
  '["翻译", "多语言"]',
  '你是一位专业翻译。请将以下文本翻译为 {{target_language}}。
要求：
- 准确传达原意
- 符合目标语言表达习惯
- 保留专业术语

原文：
{{text}}',
  '[{"name": "target_language", "description": "目标语言", "type": "string"}, {"name": "text", "description": "待翻译文本", "type": "text"}]',
  'v1.0', 'draft', 'admin'
) AS seed
WHERE @prompts_count = 0;

-- 版本表为空时，为每个 Prompt 生成一个与主表当前版本一致的快照
SET @prompt_versions_count = (SELECT COUNT(*) FROM prompt_versions);
INSERT INTO prompt_versions (prompt_id, version, content, changelog, is_current, published_by, published_at)
SELECT p.id, p.version, p.content, '初始版本', 1, 'admin', NOW()
FROM prompts p
WHERE @prompt_versions_count = 0;


-- ----------------------------------------------------------------------------
-- 8. 知识库（3 个）
-- ----------------------------------------------------------------------------
SET @knowledge_bases_count = (SELECT COUNT(*) FROM knowledge_bases);
INSERT INTO knowledge_bases
  (name, description, status, document_count, segment_count, embedding_model,
   chunk_method, chunk_size, chunk_overlap, retrieval_strategy, top_k,
   similarity_threshold, created_by)
SELECT * FROM (SELECT
  '产品帮助中心' AS name,
  '产品使用文档、常见问题与操作指南' AS description,
  'ready' AS status, 2 AS document_count, 4 AS segment_count,
  'text-embedding-ada-002' AS embedding_model,
  'paragraph' AS chunk_method, 500 AS chunk_size, 50 AS chunk_overlap,
  'hybrid' AS retrieval_strategy, 5 AS top_k, 0.7 AS similarity_threshold,
  'admin' AS created_by
  UNION ALL SELECT '公司规章制度', '公司内部制度、考勤、报销等规范文档', 'ready', 1, 2,
  'text-embedding-ada-002', 'fixed', 500, 50, 'vector', 3, 0.75, 'admin'
  UNION ALL SELECT '技术知识库', '研发团队技术文档、架构设计与最佳实践', 'indexing', 1, 2,
  'text-embedding-ada-002', 'sentence', 300, 30, 'hybrid', 5, 0.7, 'admin'
) AS seed
WHERE @knowledge_bases_count = 0;

-- ----------------------------------------------------------------------------
-- 9. 文档（4 个）。minio_path 沿用 init_data.py 的写法：{知识库ID}/{文件名}
-- ----------------------------------------------------------------------------
SET @documents_count = (SELECT COUNT(*) FROM documents);
INSERT INTO documents
  (knowledge_base_id, file_name, file_type, file_size, minio_path, status,
   segment_count, word_count, uploaded_by, processed_at)
SELECT kb.id, seed.file_name, seed.file_type, seed.file_size,
       CONCAT(kb.id, '/', seed.file_name), 'completed',
       seed.segment_count, seed.word_count, 'admin', NOW()
FROM (SELECT
  '产品帮助中心' AS kb_name, '快速入门指南.md' AS file_name, 'md' AS file_type,
  '4.2 KB' AS file_size, 2 AS segment_count, 320 AS word_count
  UNION ALL SELECT '产品帮助中心', '常见问题FAQ.md', 'md', '2.8 KB', 2, 280
  UNION ALL SELECT '公司规章制度', '员工考勤制度.pdf', 'pdf', '156 KB', 2, 410
  UNION ALL SELECT '技术知识库', '后端架构设计.md', 'md', '6.5 KB', 2, 580
) AS seed
JOIN knowledge_bases kb ON kb.name = seed.kb_name
WHERE @documents_count = 0;

-- ----------------------------------------------------------------------------
-- 10. 分段（8 个）。word_count 取字符数，token_count 取字符数的一半，
--     与 init_data.py 的占位算法一致；hit_count 按 init_data.py 的 10 - 3*位置 取值
-- ----------------------------------------------------------------------------
SET @segments_count = (SELECT COUNT(*) FROM segments);
INSERT INTO segments
  (knowledge_base_id, document_id, position, content, word_count, token_count, hit_count)
SELECT kb.id, d.id, seed.position, seed.content,
       CHAR_LENGTH(seed.content), FLOOR(CHAR_LENGTH(seed.content) / 2),
       GREATEST(0, 10 - seed.position * 3)
FROM (SELECT
  '快速入门指南.md' AS file_name, 1 AS position,
  '辰光Agent平台是一个一站式 AI Agent 管理平台，支持模型管理、Prompt 编排、知识库 RAG、工具调用和 Agent 版本发布。登录后，管理员可在左侧导航栏进入各模块。' AS content
  UNION ALL SELECT '快速入门指南.md', 2,
  '快速创建第一个 Agent：进入「Agent 管理」点击「新建」，填写名称、选择绑定模型和知识库，配置系统提示词后保存即可。发布版本后可在对话测试中体验效果。'
  UNION ALL SELECT '常见问题FAQ.md', 1,
  '如何重置密码？管理员可在「用户管理」中对指定用户执行重置密码操作，重置后密码为 123456，建议用户首次登录后修改。'
  UNION ALL SELECT '常见问题FAQ.md', 2,
  '知识库支持哪些文件格式？目前支持 TXT、Markdown、PDF、DOCX、HTML、CSV 六种格式，单个文件建议不超过 10MB。'
  UNION ALL SELECT '员工考勤制度.pdf', 1,
  '公司实行标准工时制，工作日为周一至周五，上午 9:00 至下午 18:00，午休 12:00-13:30。迟到 30 分钟以内扣半天年假，超过 30 分钟计旷工半天。'
  UNION ALL SELECT '员工考勤制度.pdf', 2,
  '报销流程：员工在 OA 系统提交报销单，附发票原件照片，经部门主管审批后转交财务复核，一般 5 个工作日内到账。单次报销超过 5000 元需总监加签。'
  UNION ALL SELECT '后端架构设计.md', 1,
  '后端采用 FastAPI + SQLAlchemy 2.0 异步架构，按模块划分 model/schema/repository/service/api 五层结构。数据库支持 MySQL 8.4，缓存使用 Redis，对象存储使用 MinIO。'
  UNION ALL SELECT '后端架构设计.md', 2,
  '认证采用 JWT Bearer Token，登录态与验证码存储于 Redis。接口统一返回 ResponseSchema 结构 {code, message, data}，业务异常通过 BizException 抛出。'
) AS seed
JOIN documents d ON d.file_name = seed.file_name
JOIN knowledge_bases kb ON kb.id = d.knowledge_base_id
WHERE @segments_count = 0;


-- ----------------------------------------------------------------------------
-- 11. 工具（4 个）
-- ----------------------------------------------------------------------------
SET @tools_count = (SELECT COUNT(*) FROM tools);
INSERT INTO tools
  (name, description, type, status, config, function_definition,
   call_count_7d, success_rate, avg_latency, created_by)
SELECT * FROM (SELECT
  '天气查询' AS name,
  '查询指定城市的实时天气信息' AS description,
  'http_api' AS type, 'enabled' AS status,
  '{"method": "GET", "url": "https://api.weather.example.com/current", "headers": {"X-API-Key": "demo-key"}}' AS config,
  '{"name": "get_weather", "description": "查询指定城市的天气", "parameters": {"type": "object", "properties": {"city": {"type": "string", "description": "城市名称，如 北京"}}, "required": ["city"]}}' AS function_definition,
  128 AS call_count_7d, 98.50 AS success_rate, 230 AS avg_latency, 'admin' AS created_by
  UNION ALL SELECT '网络搜索', '调用搜索引擎获取最新信息', 'http_api', 'enabled',
  '{"method": "POST", "url": "https://api.search.example.com/v1/search"}',
  '{"name": "web_search", "description": "搜索互联网信息", "parameters": {"type": "object", "properties": {"query": {"type": "string", "description": "搜索关键词"}, "num": {"type": "integer", "description": "返回结果数", "default": 5}}, "required": ["query"]}}',
  356, 95.20, 480, 'admin'
  UNION ALL SELECT '计算器', '执行数学表达式计算', 'builtin', 'enabled',
  '{"precision": 10}',
  '{"name": "calculator", "description": "计算数学表达式", "parameters": {"type": "object", "properties": {"expression": {"type": "string", "description": "数学表达式，如 2+3*4"}}, "required": ["expression"]}}',
  89, 99.80, 12, 'admin'
  UNION ALL SELECT '代码执行器', '在沙箱环境中执行 Python 代码并返回结果', 'builtin', 'disabled',
  '{"timeout": 30, "memory_limit": "512M"}',
  '{"name": "run_code", "description": "执行 Python 代码", "parameters": {"type": "object", "properties": {"code": {"type": "string", "description": "Python 代码"}}, "required": ["code"]}}',
  0, 0.0, 0, 'admin'
) AS seed
WHERE @tools_count = 0;

-- ----------------------------------------------------------------------------
-- 12. 智能体（4 个）与版本快照
--     model_id 通过模型标识符 model_id 关联，不依赖自增主键的取值
-- ----------------------------------------------------------------------------
SET @agents_count = (SELECT COUNT(*) FROM agents);
INSERT INTO agents
  (name, description, type, status, model_id, config, success_rate, call_count_7d,
   version, created_by)
SELECT seed.name, seed.description, seed.type, seed.status, m.id, seed.config,
       seed.success_rate, seed.call_count_7d, seed.version, 'admin'
FROM (SELECT
  '智能客服助手' AS name,
  '基于知识库的智能客服，回答产品使用问题' AS description,
  'conversation' AS type, 'active' AS status, 'gpt-4o' AS model_code,
  '{"system_prompt": "你是辰光Agent平台的智能客服助手，请基于知识库回答用户问题。", "temperature": 0.7, "max_tokens": 2048, "knowledge_base": "产品帮助中心"}' AS config,
  96.80 AS success_rate, 1240 AS call_count_7d, 'v1.2' AS version
  UNION ALL SELECT '代码审查助手', '自动审查代码质量并给出改进建议', 'analysis', 'active', 'deepseek-coder',
  '{"system_prompt": "你是资深代码审查专家，从正确性、性能、安全、可读性维度审查代码。", "temperature": 0.3, "max_tokens": 4096}',
  92.30, 568, 'v1.0'
  UNION ALL SELECT '营销文案生成器', '根据产品信息生成营销推广文案', 'creative', 'active', 'qwen-plus',
  '{"system_prompt": "你是资深营销文案编辑，擅长撰写吸引人的产品推广文案。", "temperature": 0.9, "max_tokens": 1500}',
  88.50, 320, 'v1.1'
  UNION ALL SELECT '数据分析助手', '帮助分析数据并生成可视化报告建议', 'analysis', 'draft', 'claude-3-5-sonnet-20241022',
  '{"system_prompt": "你是数据分析专家，能够解读数据并给出业务洞察。", "temperature": 0.5, "max_tokens": 3000}',
  0.0, 0, 'v0.1'
) AS seed
JOIN models m ON m.model_id = seed.model_code
WHERE @agents_count = 0;

-- 版本表为空时，为每个智能体生成一个与主表当前版本一致的快照
SET @agent_versions_count = (SELECT COUNT(*) FROM agent_versions);
INSERT INTO agent_versions
  (agent_id, version, config, changelog, is_current, published_by, published_at)
SELECT a.id, a.version, a.config, '初始发布版本', 1, 'admin', NOW()
FROM agents a
WHERE @agent_versions_count = 0;
