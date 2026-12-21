"""概念模型图（ER 图）：实体、属性与带基数的关系。

布局：三行，每行内的实体顶部对齐。关系线只有两种——
同一行内左右相邻实体之间的水平线，以及跨行的直角连线。
"""

from __future__ import annotations

from . import base as b
from .concept import BY_KEY, ENTITIES, Entity

HEADER_H = 40
ATTR_H = 20
PAD_X = 16
VIEW_W = 1640
VIEW_H = 880
CARD_H = 14
CARD_GAP = 6


def _height(entity: Entity) -> int:
    return HEADER_H + len(entity.attrs) * ATTR_H + 12


def _right(key: str) -> int:
    return BY_KEY[key].x + BY_KEY[key].width


def _bottom(key: str) -> int:
    return BY_KEY[key].y + _height(BY_KEY[key])


def _mid_y(key: str) -> int:
    return BY_KEY[key].y + _height(BY_KEY[key]) // 2


def _box(entity: Entity, focal: bool) -> str:
    h, w = _height(entity), entity.width
    tint = b.ACCENT_TINT if focal else b.INK_04
    stroke = b.ACCENT if focal else b.INK
    out = [
        b.rect(entity.x, entity.y, w, h, fill=b.ACCENT_TINT if focal else b.WHITE, stroke=stroke),
        b.rect(entity.x, entity.y, w, HEADER_H, fill=tint),
        b.rect(entity.x, entity.y + HEADER_H - 8, w, 8, fill=tint, radius=0),
        b.line(entity.x, entity.y + HEADER_H, entity.x + w, entity.y + HEADER_H,
               stroke=b.ACCENT if focal else b.RULE_STRONG),
        b.text(entity.x + PAD_X, entity.y + 15, "实体 · 聚合根" if focal else "实体",
               size=8, fill=stroke, family=b.MONO, spacing=0.14),
        b.text(entity.x + PAD_X, entity.y + 31, entity.cn, size=14, weight=600),
        b.text(entity.x + w - PAD_X, entity.y + 31, entity.key, size=10, family=b.MONO,
               fill=stroke if focal else b.MUTED, anchor="end"),
    ]
    y = entity.y + HEADER_H + 15
    for i, attr in enumerate(entity.attrs):
        out.append(b.text(entity.x + PAD_X, y, "#" if i == 0 else "·", size=11, family=b.MONO,
                          weight=600, fill=stroke))
        out.append(b.text(entity.x + PAD_X + 14, y, attr, size=11))
        y += ATTR_H
    return "\n".join(out)


def _card_width(label: str) -> int:
    return len(label) * 8 + 12


def _card(x: float, y: float, label: str) -> str:
    w = _card_width(label)
    return "\n".join([
        b.rect(x - w / 2, y - CARD_H / 2, w, CARD_H, fill=b.PAPER, radius=2),
        b.text(x, y, label, size=11, family=b.MONO, weight=600, fill=b.MUTED, anchor="middle"),
    ])


def _card_out(edge: float, y: float, label: str, *, rightward: bool) -> str:
    """基数标记紧贴方框的竖直边缘外侧。"""
    offset = _card_width(label) / 2 + CARD_GAP
    return _card(edge + offset if rightward else edge - offset, y, label)


def _label(x: float, y: float, label: str) -> str:
    width = len(label) * 12 + 16
    return "\n".join([
        b.rect(x - width / 2, y - 12, width, 16, fill=b.PAPER, radius=2),
        b.text(x, y, label, size=12, weight=500, fill=b.MUTED, anchor="middle"),
    ])


def _hlink(parent: str, child: str, name: str, *, parent_card: str = "1") -> str:
    """同一行内左右相邻的两个实体。

    两端方框高度可能不同，连线取两者底边的较小值再上移 20px，
    保证整条连线及其两端的基数标记都落在两个方框的范围之内。
    """
    y = min(_bottom(parent), _bottom(child)) - 20
    x1, x2 = _right(parent), BY_KEY[child].x
    return "\n".join([
        b.line(x1, y, x2, y, stroke=b.MUTED),
        _card_out(x1, y, parent_card, rightward=True),
        _card_out(x2, y, "N", rightward=False),
        _label((x1 + x2) / 2, y - 12, name),
    ])


def _vlink(parent: str, child: str, name: str, *, child_card: str = "N") -> str:
    """上下相邻两行中左右对齐的两个实体之间的竖直关系线。"""
    x = BY_KEY[parent].x + BY_KEY[parent].width // 2
    y1, y2 = _bottom(parent), BY_KEY[child].y
    return "\n".join([
        b.line(x, y1, x, y2, stroke=b.MUTED),
        _card(x, y1 + CARD_H / 2 + CARD_GAP, "1"),
        _card(x, y2 - CARD_H / 2 - CARD_GAP, child_card),
        _label(x - (48 if x == BY_KEY["agents"].x + BY_KEY["agents"].width // 2 else -48),
               (y1 + y2) / 2, name),
    ])


def _detour_link(source: str, target: str, name: str, *, dashed: bool = False) -> str:
    """同行内不相邻的两个实体之间的直角连线。

    source 与 target 之间隔着另一个方框，连线先从 source 右侧出发，
    在两个领域区块之间的通道里向下，再沿 target 下方的空隙向右，
    最后向上进入 target 的底边。
    """
    src, dst = BY_KEY[source], BY_KEY[target]
    y1 = _mid_y(source)
    gap_x = (src.x + src.width + dst.x) // 2   # 两个领域区块之间的通道
    y2 = max(_bottom(source), _bottom(target)) + 24
    x2 = dst.x + dst.width - 56
    stroke, dash = b.MUTED, ("5,4" if dashed else None)
    return "\n".join([
        b.line(src.x + src.width, y1, gap_x, y1, stroke=stroke, dash=dash),
        b.line(gap_x, y1, gap_x, y2, stroke=stroke, dash=dash),
        b.line(gap_x, y2, x2, y2, stroke=stroke, dash=dash),
        b.line(x2, y2, x2, _bottom(target), stroke=stroke, dash=dash),
        _card_out(src.x + src.width, y1, "0..N", rightward=True),
        _card(x2, _bottom(target) + CARD_H / 2 + CARD_GAP, "0..N"),
        _label((gap_x + x2) / 2, y2 - 12, name),
    ])


def _zones() -> str:
    """领域区块：范围由该领域实体的位置自动计算，四周留 32px。"""
    out = []
    pad = 32
    for domain in dict.fromkeys(e.domain for e in ENTITIES):
        members = [e for e in ENTITIES if e.domain == domain]
        left = min(e.x for e in members) - pad
        top = min(e.y for e in members) - pad
        right = max(e.x + e.width for e in members) + pad
        bottom = max(e.y + _height(e) for e in members) + pad
        out.append(b.rect(left, top, right - left, bottom - top, fill=b.INK_02,
                          stroke=b.INK_20, radius=8, dash="4,4"))
        out.append(b.text(left + 12, top + 18, domain, size=12, weight=500, fill=b.MUTED))
    return "\n".join(out)


def _legend() -> str:
    y = VIEW_H - 116
    row = y + 40
    out = [
        b.line(40, y, VIEW_W - 40, y, stroke=b.RULE),
        b.text(40, y + 18, "图例", size=12, weight=500, fill=b.MUTED),
        b.rect(40, row - 10, 14, 10, fill=b.ACCENT_TINT, stroke=b.ACCENT, radius=2),
        b.text(60, row, "聚合根实体", size=11, fill=b.MUTED),
        b.rect(168, row - 10, 14, 10, fill=b.WHITE, stroke=b.INK, radius=2),
        b.text(188, row, "实体", size=11, fill=b.MUTED),
        b.text(272, row, "#", size=11, family=b.MONO, weight=600),
        b.text(288, row, "标识属性", size=11, fill=b.MUTED),
        b.line(376, row - 5, 408, row - 5, stroke=b.MUTED),
        b.text(416, row, "实体间关系", size=11, fill=b.MUTED),
        b.line(528, row - 5, 560, row - 5, stroke=b.MUTED, dash="5,4"),
        b.text(568, row, "逻辑引用（无外键，经配置 JSON 引用）", size=11, fill=b.MUTED),
        b.text(880, row, "1 / N / 0..N", size=11, family=b.MONO, weight=600),
        b.text(972, row, "基数（靠近哪一端即表示哪一端的数量）", size=11, fill=b.MUTED),
    ]
    return "\n".join(out)


def render() -> str:
    links = [
        _hlink("users", "roles", "拥有", parent_card="N"),
        _hlink("roles", "permissions", "包含", parent_card="N"),
        _hlink("model_providers", "models", "提供"),
        _hlink("prompts", "prompt_versions", "版本"),
        _hlink("agents", "agent_versions", "版本"),
        _hlink("knowledge_bases", "documents", "包含"),
        _hlink("documents", "segments", "切分"),
        _vlink("models", "agents", "被选用", child_card="0..N"),
        _detour_link("tools", "agents", "逻辑引用", dashed=True),
    ]
    boxes = "\n".join(_box(e, focal=(e.key == "agents")) for e in ENTITIES)
    return "\n".join(
        [b.rect(0, 0, VIEW_W, VIEW_H, fill=b.PAPER, radius=0), _zones(), *links, boxes, _legend()]
    )
