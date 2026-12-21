"""表结构规格（单一事实来源）。

`script.sql`、`init_data.sql`、ER 图与设计报告的数据字典均由本包生成或核对。
修改表结构时只改这里，再重新运行 tools/ 下的生成脚本。
"""

from __future__ import annotations

from . import access, agent, knowledge, model, prompt, tool
from .base import Table

__all__ = ["access", "agent", "all_tables", "knowledge", "model", "prompt", "tool"]


def all_tables() -> list[Table]:
    """按外键依赖顺序返回全部表（被引用表排在引用表之前）。"""
    return [
        *access.tables(),
        *model.tables(),
        *prompt.tables(),
        *knowledge.tables(),
        *tool.tables(),
        *agent.tables(),
    ]
