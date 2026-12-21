"""模型领域：model_providers / models。"""

from __future__ import annotations

from .base import (
    AUDIT_COLUMNS,
    BIGINT,
    BOOL,
    CASCADE,
    Column,
    DECIMAL,
    ForeignKey,
    ID,
    INT,
    Table,
    TEXT,
    VARCHAR,
)

DOMAIN = "模型"


def tables() -> list[Table]:
    return [_model_providers(), _models()]


def _model_providers() -> Table:
    return Table(
        "model_providers", "模型供应商", DOMAIN,
        [
            ID(),
            Column("name", VARCHAR(100), comment="供应商名称"),
            Column(
                "type", VARCHAR(50),
                comment="类型：openai / anthropic / aliyun / azure / local / custom",
            ),
            Column(
                "status", VARCHAR(50), default="'disconnected'",
                comment="连接状态：connected / disconnected / error",
            ),
            Column("endpoint", VARCHAR(500), comment="API 端点地址"),
            Column("api_key", TEXT, nullable=True, comment="API 密钥（应加密后存储）"),
            Column("description", VARCHAR(500), nullable=True, comment="供应商描述"),
            *AUDIT_COLUMNS(),
        ],
        unique={"uk_model_providers_name": ("name",)},
    )


def _models() -> Table:
    return Table(
        "models", "大语言模型", DOMAIN,
        [
            ID(),
            Column("name", VARCHAR(100), comment="模型显示名称"),
            Column("model_id", VARCHAR(100), comment="模型标识符，如 gpt-4o"),
            Column("provider_id", BIGINT, comment="所属供应商 ID"),
            Column(
                "capabilities", VARCHAR(500), nullable=True,
                comment="能力标签，逗号分隔：function_call,vision,streaming",
            ),
            Column("context_length", INT, default="4096", comment="上下文窗口大小（tokens）"),
            Column(
                "status", VARCHAR(50), default="'available'",
                comment="状态：available / unavailable / rate_limited",
            ),
            Column("input_price", DECIMAL(10, 6), default="0", comment="输入价格（每 1K tokens）"),
            Column("output_price", DECIMAL(10, 6), default="0", comment="输出价格（每 1K tokens）"),
            Column("currency", VARCHAR(10), default="'USD'", comment="货币单位"),
            Column("is_default", BOOL, default="0", comment="是否为默认模型（全局至多一个）"),
            Column("description", TEXT, nullable=True, comment="模型描述"),
            *AUDIT_COLUMNS(),
        ],
        unique={"uk_models_model_id": ("model_id",)},
        indexes={"idx_models_provider": ("provider_id",)},
        fks={"fk_models_provider": ForeignKey("provider_id", "model_providers", "id", CASCADE)},
    )
