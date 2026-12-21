"""提示词领域：prompts / prompt_versions。"""

from __future__ import annotations

from .base import (
    AUDIT_COLUMNS,
    BIGINT,
    BOOL,
    CASCADE,
    Column,
    DATETIME,
    ForeignKey,
    ID,
    JSON,
    Table,
    TEXT,
    VARCHAR,
)

DOMAIN = "提示词"


def tables() -> list[Table]:
    return [_prompts(), _prompt_versions()]


def _prompts() -> Table:
    return Table(
        "prompts", "Prompt 模板", DOMAIN,
        [
            ID(),
            Column("name", VARCHAR(200), comment="Prompt 名称"),
            Column("description", VARCHAR(500), nullable=True, comment="描述"),
            Column("category", VARCHAR(50), default="'general'", comment="分类"),
            Column("tags", JSON, nullable=True, comment="标签列表，JSON 数组"),
            Column("content", TEXT, comment="Prompt 正文内容"),
            Column("variables", JSON, nullable=True, comment="变量定义，JSON 数组"),
            Column("version", VARCHAR(50), default="'v0.1'", comment="当前版本号"),
            Column("status", VARCHAR(50), default="'draft'", comment="状态：draft / published"),
            Column("created_by", VARCHAR(100), nullable=True, comment="创建者"),
            *AUDIT_COLUMNS(),
        ],
        unique={"uk_prompts_name": ("name",)},
        indexes={"idx_prompts_category_status": ("category", "status")},
    )


def _prompt_versions() -> Table:
    return Table(
        "prompt_versions", "Prompt 版本快照", DOMAIN,
        [
            ID(),
            Column("prompt_id", BIGINT, comment="所属 Prompt ID"),
            Column("version", VARCHAR(50), comment="版本号"),
            Column("content", TEXT, comment="该版本的内容快照"),
            Column("changelog", VARCHAR(500), nullable=True, comment="变更说明"),
            Column("is_current", BOOL, default="0", comment="是否为当前版本"),
            Column("published_by", VARCHAR(100), nullable=True, comment="发布者"),
            Column("published_at", DATETIME, nullable=True, comment="发布时间"),
            *AUDIT_COLUMNS(),
        ],
        unique={"uk_prompt_versions_prompt_version": ("prompt_id", "version")},
        fks={
            "fk_prompt_versions_prompt": ForeignKey(
                "prompt_id", "prompts", "id", CASCADE
            ),
        },
    )
