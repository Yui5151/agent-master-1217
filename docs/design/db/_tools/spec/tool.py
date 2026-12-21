"""工具领域：tools。"""

from __future__ import annotations

from .base import (
    AUDIT_COLUMNS,
    Column,
    DECIMAL,
    ID,
    INT,
    JSON,
    Table,
    TEXT,
    VARCHAR,
)

DOMAIN = "工具"


def tables() -> list[Table]:
    return [_tools()]


def _tools() -> Table:
    return Table(
        "tools", "工具", DOMAIN,
        [
            ID(),
            Column("name", VARCHAR(200), comment="工具名称"),
            Column("description", TEXT, nullable=True, comment="工具描述"),
            Column(
                "type", VARCHAR(50),
                comment="类型：builtin / http_api / custom_function",
            ),
            Column(
                "status", VARCHAR(50), default="'disabled'",
                comment="状态：enabled / disabled / error",
            ),
            Column("config", JSON, nullable=True, comment="工具配置（因类型而异）"),
            Column(
                "function_definition", JSON, nullable=True,
                comment="Function Calling 定义（OpenAI 格式）",
            ),
            Column("call_count_7d", INT, default="0", comment="近 7 天调用次数"),
            Column("success_rate", DECIMAL(5, 2), default="0", comment="成功率 %"),
            Column("avg_latency", INT, default="0", comment="平均延迟（ms）"),
            Column("created_by", VARCHAR(100), nullable=True, comment="创建者"),
            *AUDIT_COLUMNS(),
        ],
        unique={"uk_tools_name": ("name",)},
        indexes={"idx_tools_type_status": ("type", "status")},
    )
