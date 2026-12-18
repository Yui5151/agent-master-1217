# 知识库模块设计计划书（knowledge）

> **For agentic workers:** 本文件是设计计划书，只描述设计决策与验收点，不包含任何代码。

**Goal:** 管理知识库（`knowledge_bases`）、文档（`documents`）与分段（`segments`）：知识库 CRUD 与分段/检索配置、文档上传（MinIO）与删除/重试、分段查看/编辑/删除、检索测试入口；为 Agent 的 RAG 配置提供数据来源。

**Architecture:** 前后端分离（非单体）。后端 `knowledge` 模块五件套（路由前缀 `/knowledge-bases`），`KnowledgeBaseRepository` / `DocumentRepository` / `SegmentRepository` 访问三张表；文档原文件经 MinIO 存储（对象路径 `kb/{kb_id}/{uuid}.{ext}`）；前端为 PC Web 页面：`/knowledge`（列表）、`/knowledge/create`、`/knowledge/:id`（详情，含文档管理/概览/配置）、`/knowledge/:id/documents`、`/knowledge/:id/segments`、`/knowledge/:id/test`（检索测试），经 `app/src/services/api/knowledge.ts` 调用。

**Tech Stack:** Python 3.13 + FastAPI + Pydantic v2 + SQLAlchemy 2.0（async）+ MinIO（开发环境可选）；前端 React 19 + TypeScript + Vite + React Router v7 + Tailwind CSS v4 + shadcn/ui + Lucide。

**Spec:** `docs/prd/PROJECT_SPEC_V2.md`（§5.1、§6、§7）；`docs/PROJECT_SPEC.md`（V1）

## Global Constraints

- 前后端分离（非单体）；前端 React 生态仅 PC Web，无移动端（鸿蒙 / Android / iOS）、无微信小程序；后端 Python + FastAPI + SQLAlchemy + Pydantic。
- 路由前缀 `/api/v1`；统一响应 `ResponseSchema{code, message, data}`；分页 `PageResult{items, total, page, page_size}`；业务异常 `BizException(code, message)` → HTTP 200 + 业务 code。
- 认证：JWT 放 `Authorization: Bearer <token>`，30 分钟过期；认证失败统一业务码 401。
- 授权：路由声明式 `Depends(require_permission("module:action"))`；D2 匹配语义（精确 / `module:*` / `*:*`）；超管 `is_superuser` 绕过（D3）；越权 403 `权限不足`（D4）；前端无权限隐藏（D5）。
- 数据模型：SQLAlchemy 2.0 类型化 ORM，继承 `BaseModel`（`id` / `created_at` / `updated_at`）。
- 不做：权限缓存、记录级数据权限、审计日志落地、API Key、多租户。
- 本阶段只产出设计文档，不写代码。

## 一、模块职责与范围

**负责：**

- 知识库 CRUD 与配置：创建、更新基础信息（name / description / embedding_model）、单独更新分段与检索配置（`chunk_method / chunk_size / chunk_overlap / retrieval_strategy / top_k / similarity_threshold`）、删除、分页列表、详情。
- 文档管理：上传（MIME 白名单校验 → MinIO 上传 → 写 `documents` 行 → `document_count + 1`）、文档列表、删除（MinIO 删除 + 计数回退 + 级联删分段）、失败文档重试（清旧分段、重置 `pending`）。
- 分段管理：分段分页列表（按知识库 / 按文档）、编辑分段内容（更新 `word_count` / `token_count`）、删除分段（同步回退文档与知识库 `segment_count`）。
- 检索测试接口：`POST /knowledge-bases/{kb_id}/retrieval-test`（**当前为 TODO 桩，返回 `None`**，生产替换为向量检索）。

**不负责：**

- 文档解析/切分/向量化的后台任务（`upload_document` 留有 TODO，未触发真实处理）；知识库与 Agent 的绑定（Agent `config.rag` 逻辑引用）。

## 二、架构设计

### 2.1 总体架构定位

前后端分离（非单体）：后端 `knowledge` 模块独立提供 `/api/v1/knowledge-bases` REST API；前端 PC Web 页面位于 `app/src/pages/knowledge/`（`List / Create / Detail / Documents / Segments / Test`）。文档二进制存储走 MinIO（可选基础设施），关系数据走 SQLAlchemy async。仅 PC 桌面端，无移动端与小程序端。

### 2.2 后端文件与职责

| 文件 | 职责 |
|---|---|
| `src/modules/knowledge/model.py` | `KnowledgeBase`（表 `knowledge_bases`，`documents` 关系 `cascade="all, delete-orphan"`）、`Document`（表 `documents`，`segments` 级联）、`Segment`（表 `segments`） |
| `src/modules/knowledge/schema.py` | `KnowledgeBaseCreate / Update / ConfigUpdate / Read`、`DocumentRead`（`uploaded_at` 取 `created_at`，`from_orm_with_alias`）、`SegmentRead / SegmentUpdate`、`RetrievalTestRequest / RetrievalTestResult` |
| `src/modules/knowledge/repository.py` | `KnowledgeBaseRepository`（`SEARCH_FIELDS=["name", "description"]`）、`DocumentRepository`（`get_page_by_kb` 按 `id DESC`、`get_by_kb_and_id`）、`SegmentRepository`（`get_page_by_kb`、`get_page_by_document`、`delete_by_document`、`bulk_create`） |
| `src/modules/knowledge/service.py` | `KnowledgeService(db)`：知识库 CRUD、`upload_document`、`list_documents`、`delete_document`、`retry_document`、`list_segments`、`list_document_segments`、`update_segment`、`delete_segment`、`retrieval_test` |
| `src/modules/knowledge/api.py` | 路由前缀 `/knowledge-bases`，15 个端点，挂 `require_permission` 门禁 |

**协作依赖：** `src/infra/minio_client.py`（`upload_file` / `delete_object`）、`core.deps.get_current_user`（上传时取 `user.id` 作为 `uploaded_by`）。

### 2.3 接口清单与权限

| 方法 | 路径 | 权限码 | 请求 | 响应 `data` | 说明 |
|---|---|---|---|---|---|
| POST | `/api/v1/knowledge-bases` | `knowledge:manage` | `KnowledgeBaseCreate` | `KnowledgeBaseRead` | 创建知识库 |
| GET | `/api/v1/knowledge-bases` | `knowledge:list` | query `page, page_size, keyword` | `PageResult<KnowledgeBaseRead>` | 知识库列表（按 name/description 搜索） |
| GET | `/api/v1/knowledge-bases/{kb_id}` | `knowledge:list` | — | `KnowledgeBaseRead` | 知识库详情 |
| PUT | `/api/v1/knowledge-bases/{kb_id}` | `knowledge:manage` | `KnowledgeBaseUpdate` | `KnowledgeBaseRead` | 更新基础信息 |
| PUT | `/api/v1/knowledge-bases/{kb_id}/config` | `knowledge:manage` | `KnowledgeBaseConfigUpdate` | `KnowledgeBaseRead` | 更新分段/检索配置 |
| DELETE | `/api/v1/knowledge-bases/{kb_id}` | `knowledge:manage` | — | `message="删除成功"` | 删除知识库（级联文档/分段） |
| POST | `/api/v1/knowledge-bases/{kb_id}/documents` | `knowledge:manage` | multipart `file` | `DocumentRead` | 上传文档（需登录，记录上传人） |
| GET | `/api/v1/knowledge-bases/{kb_id}/documents` | `knowledge:list` | query `page, page_size, keyword` | `PageResult<DocumentRead>` | 文档列表 |
| DELETE | `/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}` | `knowledge:manage` | — | `message="删除成功"` | 删除文档 |
| POST | `/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/retry` | `knowledge:manage` | — | `DocumentRead` | 重试失败文档 |
| GET | `/api/v1/knowledge-bases/{kb_id}/documents/{doc_id}/segments` | `knowledge:list` | query `page, page_size` | `PageResult<SegmentRead>` | 文档分段列表（按 position） |
| GET | `/api/v1/knowledge-bases/{kb_id}/segments` | `knowledge:list` | query `page, page_size, document_id?` | `PageResult<SegmentRead>` | 知识库分段列表 |
| PUT | `/api/v1/knowledge-bases/{kb_id}/segments/{seg_id}` | `knowledge:manage` | `SegmentUpdate{content?}` | `SegmentRead` | 编辑分段 |
| DELETE | `/api/v1/knowledge-bases/{kb_id}/segments/{seg_id}` | `knowledge:manage` | — | `message="删除成功"` | 删除分段 |
| POST | `/api/v1/knowledge-bases/{kb_id}/retrieval-test` | `knowledge:manage` | `RetrievalTestRequest` | `RetrievalTestResult[]`（当前为 `None`） | 检索测试（执行类动作归 `manage`） |

**业务错误码：**

| 业务码 | 文案 | 触发条件 |
|---|---|---|
| 43001 | 知识库不存在 | 详情 / 更新 / 配置 / 删除 / 上传目标知识库不存在 |
| 43002 | `不支持的文件类型: {file_type}` | 上传 MIME 不在白名单 |
| 43002 | 文档不存在 | 删除 / 重试目标文档不存在（或不属于该知识库） |
| 43003 | 分段不存在 | 编辑 / 删除分段不存在或不属于该知识库 |
| 43011 | 只有失败的文档才能重试 | 重试时 `doc.status != "failed"` |

### 2.4 关键流程

**上传文档：** 校验知识库（43001）→ MIME 白名单（pdf / doc / docx / txt / md / html / csv / xls / xlsx 对应 MIME）→ 取扩展名 → `object_name = kb/{kb_id}/{uuid4().hex}.{ext}` → `upload_file` 到 MinIO → 人类可读 `file_size`（≥1MB 显示 `x.xMB`，否则 `x.xKB`）→ 新建 `Document(status="pending", file_type=ext, minio_path=object_name, uploaded_by=current_user)` → `kb.document_count += 1` → 返回 `DocumentRead`（`uploaded_at` 映射 `created_at`）。后台切分/向量化留 TODO。

**删除文档：** 按 `(kb_id, doc_id)` 查（43002）→ 若 `minio_path` 存在则 `delete_object` → 回退 `kb.document_count - 1` 与 `kb.segment_count - doc.segment_count`（下限 0）→ 删除 `Document`（关系级联删除 `segments`）。

**重试文档：** 按 `(kb_id, doc_id)` 查（43002）→ 状态非 `failed` 抛 43011 → `seg_repo.delete_by_document` 清旧分段 → 重置 `status="pending"`、`error_message=None`、`segment_count=0` → 返回 `DocumentRead`（后台任务当前未挂载，仅注释）。

**编辑分段：** 查 `seg_id` 且 `knowledge_base_id == kb_id`（43003）→ `content` 非 `None` 时覆盖（空字符串也会覆盖），`word_count = len(content)`、`token_count = len(content)`（TODO 真实分词）→ 更新。

**删除分段：** 查（43003）→ 文档 `segment_count - 1`、知识库 `segment_count - 1` → 删除分段。

### 2.5 前端架构

| 路由 | 页面 | 服务 | 说明 |
|---|---|---|---|
| `/knowledge` | `app/src/pages/knowledge/List.tsx` | `app/src/services/api/knowledge.ts`（`apiKnowledgeService.getKnowledgeBases / getKnowledgeBase / createKnowledgeBase / updateKnowledgeBase / updateKnowledgeBaseConfig / deleteKnowledgeBase / getDocuments / uploadDocument / deleteDocument / retryDocument / getSegments / getDocumentSegments / updateSegment / testRetrieval`） | 列表：KPI + 搜索 + 表格 + 删除确认 |
| `/knowledge/create` | `app/src/pages/knowledge/Create.tsx` | 同上（`createKnowledgeBase`） | 创建知识库表单（基本信息 / Embedding / 分段策略 / 检索策略） |
| `/knowledge/:id` | `app/src/pages/knowledge/Detail.tsx` | 同上 | 详情页：Tabs「文档管理 / 概览 / 配置」+ 上传文档 + 检索测试入口 + 分段抽屉 |
| `/knowledge/:id/documents` | `app/src/pages/knowledge/Documents.tsx` | 同上 | 文档管理独立页：上传、搜索文档名称、查看分段、重试、删除 |
| `/knowledge/:id/segments` | `app/src/pages/knowledge/Segments.tsx` | 同上 | 分段管理：搜索分段内容、按文档过滤、行内编辑/保存/取消 |
| `/knowledge/:id/test` | `app/src/pages/knowledge/Test.tsx` | 同上（`testRetrieval`） | 检索测试：查询内容 / 检索策略 / Top K / 相似度阈值 + 结果列表 |

**按钮门禁（现状）：** `List.tsx` 的「创建知识库」与行内「删除」外包 `<PermGate code="knowledge:manage">`；详情/文档/分段/检索测试入口不绑权限码；`knowledge:list` 控制左侧「知识库」菜单。`Detail.tsx` 的上传/重试/删除/保存配置按钮、`Documents.tsx` 的上传/重试/删除按钮、`Segments.tsx` 的编辑/保存/删除按钮、`Test.tsx` 的检索测试按钮均未包 `PermGate`（后端 403 兜底）。

### 2.6 模块依赖

- 上游：`infra.minio_client`（文档对象存储）、`core`（BaseModel、BizException、PageParams、BaseRepository）、`permission.guard.require_permission`、`core.deps.get_current_user`（上传）。
- 被依赖：`agent` 的 `config.rag` 逻辑引用知识库（无外键）；`init_data.py` 可写入演示知识库。

## 三、UI 设计（页面设计）

- **静态原型**：`docs/ui/v5_kb.html`（知识库管理）——KPI 卡片「知识库总数 / 文档总数 / 向量总数 / 存储空间」、「创建知识库」按钮、知识库表格（名称 / 描述 / Embedding模型 / 文档数 / 向量数 / 存储大小 / 状态 / 最后更新 / 操作）。
- **列表页布局**（`app/src/pages/knowledge/List.tsx`，PC Web）：

```
┌──────────────────────────────────────────────────────────────────────┐
│ 知识库管理                                          [+ 创建知识库]    │
│ ┌────────────┐ ┌────────┐ ┌────────────┐ ┌────────────┐            │
│ │ 知识库数量  │ │ 就绪    │ │ 文档总数    │ │ 分段总数    │            │
│ └────────────┘ └────────┘ └────────────┘ └────────────┘            │
│ ┌────────────────────────────────────────────────────────────────┐ │
│ │ [🔍 搜索知识库名称...]                                          │ │
│ │ 名称 │ 嵌入模型 │ 文档数 │ 分段数 │ 状态 │ 更新时间 │ 操作        │ │
│ │ …    │ …        │ 12     │ 340    │ 就绪 │ …       │ 查看 文档 删除│ │
│ └────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────┘
```

- **页面与组件**：
  - **列表页**：`h1`「知识库管理」；KPI 卡片 知识库数量 / 就绪 / 文档总数 / 分段总数；搜索框「搜索知识库名称...」；表格列 名称（可点击进详情）、嵌入模型、文档数、分段数、状态、更新时间、操作（查看、文档、删除）；删除 `AlertDialog`「确认删除」。
  - **创建页**：标题「创建知识库」；分区卡片——`基本信息`（名称*「产品知识库」、描述「包含产品手册、FAQ等文档」）、`Embedding 模型`（模型下拉）、`分段策略`（分段方式 `fixed/sentence/paragraph`、分段大小（tokens）、重叠大小（tokens））、`检索策略`（检索方式 `vector/fulltext/hybrid`、Top K、相似度阈值）；底部 取消 / 提交。
  - **详情页**（`/knowledge/:id`）：标题 `kb.name` + 「检索测试」按钮 + 「上传文档」按钮；Tabs：`文档管理`（表格 文件名 / 类型 / 大小 / 分段数 / 状态 / 上传时间 / 操作：查看分段、重试、删除）、`概览`（文档数 / 分段数 / Embedding 模型 / 状态卡片 + 详细信息）、`配置`（Embedding / 分段策略 / 检索策略表单 + 保存）。分段查看为抽屉/跳转 `/knowledge/:id/segments`。
  - **文档页 / 分段页**：文档页标题 `kb.name`，搜索「搜索文档名称...」，上传按钮；分段页标题「分段管理」，搜索「搜索分段内容...」+「按文档过滤」下拉，行内编辑：编辑 → 文本域 + 保存 / 取消。
  - **检索测试页**：标题「检索测试」；左侧卡片「查询输入」：查询内容 textarea「输入查询内容...」、检索策略、Top K、相似度阈值、搜索按钮（loading / 空查询禁用）；右侧「检索结果」列表。
- **权限显隐**：`knowledge:manage` 控制列表页「创建知识库 / 删除」按钮显隐（D5，`PermGate`）；`knowledge:list` 控制左侧「知识库」菜单；详情、文档列表、分段列表、检索测试入口不绑权限码；仅持 `knowledge:list` 的用户可查看但不能上传/编辑/删除/检索测试（后端 403 + `alert('权限不足')`）；v2 验收口径：operator 持 `knowledge:manage` 可做检索测试；viewer 仅持 `knowledge:list`，检索测试按钮当前仍可见、点击由后端 403 拦截，按钮隐藏属待补齐项（见 README §6 #4）。

## 四、数据库设计

### 4.1 概念模型（类图）

```mermaid
classDiagram
    class KnowledgeBase {
        +int id
        +str name
        +str description
        +str status
        +int document_count
        +int segment_count
        +str embedding_model
        +str chunk_method
        +int chunk_size
        +int chunk_overlap
        +str retrieval_strategy
        +int top_k
        +float similarity_threshold
        +str created_by
        +list~Document~ documents
    }
    class Document {
        +int id
        +int knowledge_base_id
        +str file_name
        +str file_type
        +str file_size
        +str minio_path
        +str status
        +int segment_count
        +int word_count
        +str error_message
        +str uploaded_by
        +datetime processed_at
        +list~Segment~ segments
    }
    class Segment {
        +int id
        +int knowledge_base_id
        +int document_id
        +int position
        +str content
        +int word_count
        +int token_count
        +int hit_count
    }
    class KnowledgeService {
        +create_kb(data KnowledgeBaseCreate) KnowledgeBaseRead
        +upload_document(kb_id int, file) DocumentRead
        +delete_document(kb_id int, doc_id int) None
        +update_segment(kb_id int, seg_id int, data SegmentUpdate) SegmentRead
        +retrieval_test(kb_id int, data RetrievalTestRequest) list
    }
    KnowledgeService ..> KnowledgeBase : 管理
    KnowledgeBase "1" *-- "0..*" Document : 包含
    KnowledgeBase "1" *-- "0..*" Segment : 包含
    Document "1" *-- "0..*" Segment : 切分
```

### 4.2 物理模型（ER 模型）

```mermaid
erDiagram
    KNOWLEDGE_BASES ||--o{ DOCUMENTS : "包含"
    KNOWLEDGE_BASES ||--o{ SEGMENTS : "包含"
    DOCUMENTS ||--o{ SEGMENTS : "切分"

    KNOWLEDGE_BASES {
        bigint id PK
        varchar name
        varchar description
        varchar status
        int document_count
        int segment_count
        varchar embedding_model
        varchar chunk_method
        int chunk_size
        int chunk_overlap
        varchar retrieval_strategy
        int top_k
        float similarity_threshold
        varchar created_by
        datetime created_at
        datetime updated_at
    }
    DOCUMENTS {
        bigint id PK
        bigint knowledge_base_id FK
        varchar file_name
        varchar file_type
        varchar file_size
        varchar minio_path
        varchar status
        int segment_count
        int word_count
        text error_message
        varchar uploaded_by
        datetime processed_at
        datetime created_at
        datetime updated_at
    }
    SEGMENTS {
        bigint id PK
        bigint knowledge_base_id FK
        bigint document_id FK
        int position
        text content
        int word_count
        int token_count
        int hit_count
        datetime created_at
        datetime updated_at
    }
```

### 4.3 表结构

#### knowledge_bases

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|---|---|---|---|---|
| id | BIGINT（SQLite 为 INTEGER 变体） | PK，自增 | — | 主键 |
| name | VARCHAR(200) | NOT NULL | — | 知识库名称 |
| description | VARCHAR(500) | NULL | NULL | 描述 |
| status | VARCHAR(50) | NOT NULL | `empty` | `ready` / `indexing` / `error` / `empty` |
| document_count | INTEGER | NOT NULL | 0 | 文档数量 |
| segment_count | INTEGER | NOT NULL | 0 | 分段数量 |
| embedding_model | VARCHAR(100) | NOT NULL | `text-embedding-ada-002` | 向量化模型 |
| chunk_method | VARCHAR(20) | NOT NULL | `fixed` | 分段方式：`fixed` / `sentence` / `paragraph` |
| chunk_size | INTEGER | NOT NULL | 500 | 分段大小（tokens），API 校验 100–2000 |
| chunk_overlap | INTEGER | NOT NULL | 50 | 重叠大小（tokens），API 校验 0–500 |
| retrieval_strategy | VARCHAR(20) | NOT NULL | `hybrid` | 检索策略：`vector` / `fulltext` / `hybrid` |
| top_k | INTEGER | NOT NULL | 5 | 返回结果数，API 校验 1–20 |
| similarity_threshold | FLOAT | NOT NULL | 0.7 | 相似度阈值，API 校验 0–1 |
| created_by | VARCHAR(100) | NULL | NULL | 创建者 |
| created_at | DATETIME | NOT NULL | now() | 创建时间 |
| updated_at | DATETIME | NOT NULL | now() | 更新时间 |

#### documents

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|---|---|---|---|---|
| id | BIGINT（SQLite 为 INTEGER 变体） | PK，自增 | — | 主键 |
| knowledge_base_id | BIGINT | NOT NULL, FK → `knowledge_bases.id` ON DELETE CASCADE | — | 所属知识库 ID |
| file_name | VARCHAR(500) | NOT NULL | — | 原始文件名 |
| file_type | VARCHAR(50) | NOT NULL | — | 扩展名（小写，如 `pdf`/`docx`/`md`） |
| file_size | VARCHAR(50) | NULL | NULL | 人类可读大小（如 `12.3KB`） |
| minio_path | VARCHAR(1000) | NULL | NULL | MinIO 对象路径 `kb/{kb_id}/{uuid}.{ext}` |
| status | VARCHAR(50) | NOT NULL | `pending` | `pending` / `processing` / `completed` / `failed` |
| segment_count | INTEGER | NOT NULL | 0 | 分段数量 |
| word_count | INTEGER | NOT NULL | 0 | 字数 |
| error_message | TEXT | NULL | NULL | 错误信息 |
| uploaded_by | VARCHAR(100) | NULL | NULL | 上传者用户 ID（字符串） |
| processed_at | DATETIME | NULL | NULL | 处理完成时间 |
| created_at | DATETIME | NOT NULL | now() | 上传时间（API 中别名为 `uploaded_at`） |
| updated_at | DATETIME | NOT NULL | now() | 更新时间 |

#### segments

| 字段 | 类型 | 约束 | 默认值 | 说明 |
|---|---|---|---|---|
| id | BIGINT（SQLite 为 INTEGER 变体） | PK，自增 | — | 主键 |
| knowledge_base_id | BIGINT | NOT NULL, FK → `knowledge_bases.id` ON DELETE CASCADE | — | 所属知识库 ID |
| document_id | BIGINT | NOT NULL, FK → `documents.id` ON DELETE CASCADE | — | 所属文档 ID |
| position | INTEGER | NOT NULL | — | 在文档中的位置序号 |
| content | TEXT | NOT NULL | — | 分段内容 |
| word_count | INTEGER | NOT NULL | 0 | 字数（当前按 `len(content)` 更新） |
| token_count | INTEGER | NOT NULL | 0 | Token 数（当前按 `len(content)` 占位） |
| hit_count | INTEGER | NOT NULL | 0 | 检索命中次数 |
| created_at | DATETIME | NOT NULL | now() | 创建时间 |
| updated_at | DATETIME | NOT NULL | now() | 更新时间 |

### 4.4 索引与约束

- 三张表的外键 DDL 均声明 `ON DELETE CASCADE`；同时 ORM 关系配置 `cascade="all, delete-orphan"`（`KnowledgeBase.documents`、`Document.segments`），`delete_kb` / `delete_document` / `delete_segment` 走 ORM `delete`，子行由 ORM 级联删除（不依赖 SQLite 外键 PRAGMA）。
- 查询排序：文档列表按 `id DESC`；知识库分段按 `(document_id, position)`；文档分段按 `position`。
- `DocumentRead.uploaded_at` 由 `from_orm_with_alias` 取 `doc.created_at`。
- MinIO 对象不与事务同生命周期：删除文档/知识库时仅文档删除路径调用 `delete_object`（知识库删除当前不清理 MinIO 对象，列为待补齐）。

## 五、Review Focus（验收关注点）

- 上传校验：MIME 不在白名单 → 43002「不支持的文件类型」；知识库不存在 → 43001；上传成功 `status="pending"`、`document_count + 1`、返回 `uploaded_at`。
- 上传 `file_type` 存扩展名（小写）而非完整 MIME；`minio_path` 形如 `kb/{kb_id}/{hex}.{ext}`。
- 删除文档：`document_count`、`segment_count` 回退时不为负（`max(0, …)`）；MinIO 对象删除失败不应导致已删除行残留（现状为同步调用）。
- 重试仅允许 `status="failed"` 文档，否则 43011；重试后清空旧分段、`error_message=None`、`segment_count=0`。
- 分段越权访问：`kb_id` 与 `seg_id` 不匹配 → 43003；`doc_id` 与 `kb_id` 不匹配 → 43002。
- 配置校验边界：`chunk_size` 100–2000、`chunk_overlap` 0–500、`top_k` 1–20、`similarity_threshold` 0–1（越界由 Pydantic 返回校验错误）。
- 检索测试接口当前 `retrieval_test` 返回 `None`（`ResponseSchema[list[RetrievalTestResult]]` 下 `data` 为 `null`），为已知 TODO；调用需 `knowledge:manage`。
- 列表搜索：知识库 `keyword` 匹配 `name` / `description`；文档 `keyword` 匹配 `file_name`（`LIKE`）。
- 权限：`knowledge:manage` 控制写操作与检索测试，`knowledge:list` 控制读取；仅持 `knowledge:list` 调用写接口 → 403；列表页「创建 / 删除」由 `<PermGate>` 隐藏。
- 前端详情 / 文档 / 分段 / 检索测试页的写按钮（上传 / 重试 / 删除 / 编辑保存 / 检索测试）均未包 `<PermGate>`（依赖后端 403），列为后续对齐 PRD §7.3 的已知补齐项（README §6 #4）。
