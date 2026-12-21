"""智能体领域：agents / agent_versions。"""

from __future__ import annotations

from .base import (
    AUDIT_COLUMNS,
    BIGINT,
    BOOL,
    CASCADE,
    Column,
    DATETIME,
    DECIMAL,
    ForeignKey,
    ID,
    INT,
    JSON,
    SET_NULL,
    Table,
    TEXT,
    VARCHAR,
)

DOMAIN = "智能体"


def tables() -> list[Table]:
    return [_agents(), _agent_versions()]


def _agents() -> Table:
    return Table(
        "agents", "智能体", DOMAIN,
        [
            ID(),
            Column("name", VARCHAR(200), comment="Agent 名称"),
            Column("description", TEXT, nullable=True, comment="描述"),
            Column(
                "type", VARCHAR(50),
                comment="类型：conversation / tool / analysis / creative / workflow",
            ),
            Column(
                "status", VARCHAR(50), default="'draft'",
                comment="状态：active / inactive / error / draft",
            ),
            Column("model_id", BIGINT, nullable=True, comment="关联的模型 ID"),
            Column("config", JSON, nullable=True, comment="完整配置：model / prompt / rag / tools / advanced"),
            Column("success_rate", DECIMAL(5, 2), default="0", comment="成功率 %"),
            Column("call_count_7d", INT, default="0", comment="近 7 天调用次数"),
            Column("version", VARCHAR(50), default="'v0.1'", comment="当前版本号"),
            Column("created_by", VARCHAR(100), nullable=True, comment="创建者"),
            *AUDIT_COLUMNS(),
        ],
        indexes={"idx_agents_status": ("status",), "idx_agents_type_status": ("type", "status")},
        fks={
            "fk_agents_model": ForeignKey("model_id", "models", "id", SET_NULL),
        },
    )


def _agent_versions() -> Table:
    return Table(
        "agent_versions", "智能体版本快照", DOMAIN,
        [
            ID(),
            Column("agent_id", BIGINT, comment="所属 Agent ID"),
            Column("version", VARCHAR(50), comment="版本号"),
            Column("config", JSON, nullable=True, comment="该版本的配置快照"),
            Column("changelog", VARCHAR(500), nullable=True, comment="变更说明"),
            Column("is_current", BOOL, default="0", comment="是否为当前版本"),
            Column("published_by", VARCHAR(100), nullable=True, comment="发布者"),
            Column("published_at", DATETIME, nullable=True, comment="发布时间"),
            *AUDIT_COLUMNS(),
        ],
        unique={"uk_agent_versions_agent_version": ("agent_id", "version")},
        fks={
            "fk_agent_versions_agent": ForeignKey("agent_id", "agents", "id", CASCADE),
        },
    )
