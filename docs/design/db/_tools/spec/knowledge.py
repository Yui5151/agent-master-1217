"""知识库领域：knowledge_bases / documents / segments。"""

from __future__ import annotations

from .base import (
    AUDIT_COLUMNS,
    BIGINT,
    CASCADE,
    Column,
    DATETIME,
    FLOAT,
    ForeignKey,
    ID,
    INT,
    Table,
    TEXT,
    VARCHAR,
)

DOMAIN = "知识库"


def tables() -> list[Table]:
    return [_knowledge_bases(), _documents(), _segments()]


def _knowledge_bases() -> Table:
    return Table(
        "knowledge_bases", "知识库", DOMAIN,
        [
            ID(),
            Column("name", VARCHAR(200), comment="知识库名称"),
            Column("description", VARCHAR(500), nullable=True, comment="描述"),
            Column(
                "status", VARCHAR(50), default="'empty'",
                comment="状态：ready / indexing / error / empty",
            ),
            Column("document_count", INT, default="0", comment="文档数量"),
            Column("segment_count", INT, default="0", comment="分段数量"),
            Column(
                "embedding_model", VARCHAR(100), default="'text-embedding-ada-002'",
                comment="向量化模型",
            ),
            Column(
                "chunk_method", VARCHAR(20), default="'fixed'",
                comment="分段方式：fixed / sentence / paragraph",
            ),
            Column("chunk_size", INT, default="500", comment="分段大小（tokens）"),
            Column("chunk_overlap", INT, default="50", comment="重叠大小（tokens）"),
            Column(
                "retrieval_strategy", VARCHAR(20), default="'hybrid'",
                comment="检索策略：vector / fulltext / hybrid",
            ),
            Column("top_k", INT, default="5", comment="检索返回结果数"),
            Column("similarity_threshold", FLOAT, default="0.7", comment="相似度阈值"),
            Column("created_by", VARCHAR(100), nullable=True, comment="创建者"),
            *AUDIT_COLUMNS(),
        ],
        unique={"uk_knowledge_bases_name": ("name",)},
        indexes={"idx_knowledge_bases_status": ("status",)},
    )


def _documents() -> Table:
    return Table(
        "documents", "知识库文档", DOMAIN,
        [
            ID(),
            Column("knowledge_base_id", BIGINT, comment="所属知识库 ID"),
            Column("file_name", VARCHAR(500), comment="原始文件名"),
            Column("file_type", VARCHAR(50), comment="扩展名（小写），如 pdf / docx / md"),
            Column("file_size", VARCHAR(50), nullable=True, comment="人类可读的文件大小，如 12.3KB"),
            Column("minio_path", VARCHAR(1000), nullable=True, comment="MinIO 对象路径"),
            Column(
                "status", VARCHAR(50), default="'pending'",
                comment="处理状态：pending / processing / completed / failed",
            ),
            Column("segment_count", INT, default="0", comment="分段数量"),
            Column("word_count", INT, default="0", comment="字数"),
            Column("error_message", TEXT, nullable=True, comment="错误信息"),
            Column("uploaded_by", VARCHAR(100), nullable=True, comment="上传者用户 ID"),
            Column("processed_at", DATETIME, nullable=True, comment="处理完成时间"),
            *AUDIT_COLUMNS(),
        ],
        indexes={"idx_documents_kb_status": ("knowledge_base_id", "status")},
        fks={
            "fk_documents_knowledge_base": ForeignKey(
                "knowledge_base_id", "knowledge_bases", "id", CASCADE
            ),
        },
    )


def _segments() -> Table:
    return Table(
        "segments", "文档分段", DOMAIN,
        [
            ID(),
            Column("knowledge_base_id", BIGINT, comment="所属知识库 ID"),
            Column("document_id", BIGINT, comment="所属文档 ID"),
            Column("position", INT, comment="在文档中的位置序号"),
            Column("content", TEXT, comment="分段内容"),
            Column("word_count", INT, default="0", comment="字数"),
            Column("token_count", INT, default="0", comment="Token 数"),
            Column("hit_count", INT, default="0", comment="检索命中次数"),
            *AUDIT_COLUMNS(),
        ],
        unique={"uk_segments_document_position": ("document_id", "position")},
        indexes={"idx_segments_knowledge_base": ("knowledge_base_id",)},
        fks={
            "fk_segments_knowledge_base": ForeignKey(
                "knowledge_base_id", "knowledge_bases", "id", CASCADE
            ),
            "fk_segments_document": ForeignKey("document_id", "documents", "id", CASCADE),
        },
    )
