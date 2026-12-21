"""四张物理模型分领域详图的布局。

每条外键连线都指定一条竖直通道（via），通道位于两张表之间的空隙里。
"""

from __future__ import annotations

from .physical import table_height, table_width
from .physical_pages import TABLES, Layout

GAP = 200  # 左右相邻两张表之间的空隙宽度，连线与标签都放在这里


def _x_after(name: str, x: int) -> int:
    return x + table_width(TABLES[name]) + GAP


def _gap_center(left_table: str, x_left: int) -> float:
    return x_left + table_width(TABLES[left_table]) + GAP / 2


def access_control() -> Layout:
    """两行布局，避免五张表横排把图拉得过于扁长。

    上排：users — roles — permissions（三张主表）
    下排：user_roles、role_permissions（两张关联表），各自位于所引用的两张主表之间。
    每个关联表的两列分别引用左边和右边的主表：连线先向上离开关联表，
    再沿主表之间的空隙水平分开，最后向上进入各自的主表，两条连线互不重叠。
    """
    layout = Layout()
    top = 40
    xs = {"users": 40}
    xs["roles"] = xs["users"] + table_width(TABLES["users"]) + 320
    xs["permissions"] = xs["roles"] + table_width(TABLES["roles"]) + 320
    for name in ("users", "roles", "permissions"):
        layout.place(name, xs[name], top)
    lower = top + max(table_height(TABLES[n]) for n in xs) + 120
    xs["user_roles"] = xs["users"] + table_width(TABLES["users"]) + 72
    xs["role_permissions"] = xs["roles"] + table_width(TABLES["roles"]) + 72
    layout.place("user_roles", xs["user_roles"], lower)
    layout.place("role_permissions", xs["role_permissions"], lower)
    for child, left_parent, right_parent in (
        ("user_roles", "users", "roles"),
        ("role_permissions", "roles", "permissions"),
    ):
        gap_left = xs[left_parent] + table_width(TABLES[left_parent])
        gap_right = xs[right_parent]
        lanes = (gap_left + 64, gap_right - 64)
        for parent, lane in zip((left_parent, right_parent), lanes):
            column = next(fk.column for fk in TABLES[child].fks.values() if fk.ref_table == parent)
            layout.link_up(child, column, lane=lane)
    return layout


def model_agent() -> Layout:
    """model_providers — models — agents — agent_versions 一行排开。"""
    layout = Layout()
    row: dict[str, int] = {"model_providers": 40}
    for prev, name in (("model_providers", "models"), ("models", "agents"), ("agents", "agent_versions")):
        row[name] = _x_after(prev, row[prev])
    for name, x in row.items():
        layout.place(name, x, 60)
    layout.link("models", "provider_id", via=_gap_center("model_providers", row["model_providers"]))
    layout.link("agents", "model_id", via=_gap_center("models", row["models"]))
    layout.link("agent_versions", "agent_id", via=_gap_center("agents", row["agents"]))
    return layout


def prompt_tool() -> Layout:
    """prompts — prompt_versions 一行；tools 独立，放在下一行。"""
    layout = Layout()
    layout.place("prompts", 40, 40)
    layout.place("prompt_versions", _x_after("prompts", 40), 40)
    layout.link("prompt_versions", "prompt_id", via=_gap_center("prompts", 40))
    layout.place("tools", 40, 40 + max(table_height(TABLES["prompts"]), table_height(TABLES["prompt_versions"])) + 64)
    return layout


def knowledge() -> Layout:
    """knowledge_bases — documents — segments 一行排开。

    segments 同时引用 documents 与 knowledge_bases：指向 documents 的连线走两表之间的通道；
    指向 knowledge_bases 的连线从 segments 左侧引出，需要绕过 documents，
    因此走 documents 上方的通道。
    """
    layout = Layout()
    x_docs = _x_after("knowledge_bases", 40)
    x_segs = _x_after("documents", x_docs)
    layout.place("knowledge_bases", 40, 120)
    layout.place("documents", x_docs, 120)
    layout.place("segments", x_segs, 120)
    layout.link("documents", "knowledge_base_id", via=_gap_center("knowledge_bases", 40))
    layout.link("segments", "document_id", via=_gap_center("documents", x_docs))
    layout.link("segments", "knowledge_base_id", via=_gap_center("knowledge_bases", 40), detour="above")
    return layout
