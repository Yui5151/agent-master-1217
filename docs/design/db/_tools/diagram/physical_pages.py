"""物理模型图的布局与连线：外键从引用列连到被引用列，并标注删除动作。

连线规则（diagram-design 技能 §6）：只用水平与竖直的直角线段；
每条连线经过一条明确的竖直通道（两张表之间的空隙），标签放在通道内的线段旁。
"""

from __future__ import annotations

from ..spec import Table, all_tables
from .physical import column_center, render_table, table_height, table_width

TABLES: dict[str, Table] = {t.name: t for t in all_tables()}
MUTED, ACCENT, PAPER, INK = "#4f5d75", "#bf4520", "#f5f5f5", "#2d3142"
SANS = "'Geist', 'Noto Sans SC', 'Microsoft YaHei', sans-serif"
MONO = "'Geist Mono', monospace"
LEGEND_H = 88
MARGIN = 40
R = 8  # 直角连线的圆角半径


def _num(value: float) -> str:
    return f"{value:g}"


class Layout:
    """一张物理图：先摆放表，再按「列到列」连线。"""

    def __init__(self) -> None:
        self.pos: dict[str, tuple[int, int]] = {}
        self.edges: list[str] = []
        self.nodes: list[str] = []
        self.width = 0
        self.height = 0

    def place(self, name: str, x: int, y: int, *, focal: bool = False) -> "Layout":
        self.pos[name] = (x, y)
        table = TABLES[name]
        self.nodes.append(render_table(table, x, y, width=table_width(table), focal_header=focal))
        self.width = max(self.width, x + table_width(table) + MARGIN)
        self.height = max(self.height, y + table_height(table) + MARGIN)
        return self

    def _row(self, name: str, column: str) -> float:
        x, y = self.pos[name]
        return column_center(TABLES[name], column, x, y)[1]

    def _left(self, name: str) -> float:
        return float(self.pos[name][0])

    def _right(self, name: str) -> float:
        x = self.pos[name][0]
        return x + table_width(TABLES[name])

    def link(self, child: str, column: str, *, via: float, leave: str = "auto",
             detour: str | None = None) -> "Layout":
        """把 child.column 连到它引用的父表列。

        via     竖直通道的 x 坐标，必须位于两张表之间的空隙里
        leave   连线从子表的哪一侧引出：left / right / auto
        detour  父表与子表之间隔着别的表时，从上方（above）或下方（below）绕行
        """
        if detour:
            return self._detour(child, column, via=via, side=detour, leave=leave)
        fk = TABLES[child].fk_for(column)
        parent = fk.ref_table
        y1 = self._row(child, column)
        y2 = self._row(parent, fk.ref_column)
        if leave == "auto":
            leave = "right" if via > self._right(child) else "left"
        x1 = self._right(child) if leave == "right" else self._left(child)
        x2 = self._left(parent) if via < self._left(parent) else self._right(parent)
        on_delete = f"ON DELETE {fk.on_delete}"
        color = ACCENT if fk.on_delete != "CASCADE" else MUTED

        # 从子表列行出发，到通道，沿通道移动，再进入父表列行
        if abs(y1 - y2) < 1:
            path = f"M{_num(x1)},{_num(y1)} H{_num(x2)}"
            label_y = y1 - 9
        else:
            direction = 1 if y2 > y1 else -1
            reach_x = min(abs(via - x1), abs(via - x2)) - 2
            r = max(0.0, min(R, reach_x, abs(y1 - y2) / 2))
            path = (
                f"M{_num(x1)},{_num(y1)} "
                f"H{_num(via - direction * r)} Q{_num(via)},{_num(y1)} {_num(via)},{_num(y1 + direction * r)} "
                f"V{_num(y2 - direction * r)} Q{_num(via)},{_num(y2)} {_num(via + direction * r)},{_num(y2)} "
                f"H{_num(x2)}"
            )
            label_y = y1 + direction * (r + 2)
        self.edges.append(f'<path d="{path}" fill="none" stroke="{color}" stroke-width="1.2"/>')

        # 标签在线路上方 6px，水平方向以通道为中心；若会伸出通道压到方框，则夹回通道内
        width = len(on_delete) * 6 + 12
        low, high = sorted((x1, x2))
        label_x = min(max(via, low + width / 2 + 4), high - width / 2 - 4)
        self._tag(label_x, label_y, on_delete, color, anchor="middle")
        # 被引用列上的端点标记
        self.edges.append(f'<circle cx="{_num(x2)}" cy="{_num(y2)}" r="2.5" fill="{color}"/>')
        return self

    def link_up(self, child: str, column: str, *, lane: float) -> "Layout":
        """子表在下方、父表在上方时的连线。

        路线：从子表顶部（列行对应的 x 附近）向上 → 在两张上排表之间的空隙里水平移动到
        通道 lane → 沿通道向上 → 从侧面水平进入父表被引用列所在行。
        """
        fk = TABLES[child].fk_for(column)
        parent = fk.ref_table
        cx, cy = self.pos[child]
        px, py = self.pos[parent]
        y_parent = self._row(parent, fk.ref_column)
        x_end = self._right(parent) if lane > px else self._left(parent)
        # 子表顶部引出点：通道所在的一侧
        x_start = min(max(lane, cx + 12), cx + table_width(TABLES[child]) - 12)
        toward = 1 if lane > x_end else -1
        color = ACCENT if fk.on_delete != "CASCADE" else MUTED
        on_delete = f"ON DELETE {fk.on_delete}"
        # 子表顶部引出点向上，在父表下方 24px 处转为水平，沿通道向上，再从侧面进入父表
        corner = R if lane > x_start else -R
        run_y = y_parent - 24
        path = (
            f"M{_num(x_start)},{_num(cy)} V{_num(run_y - R)} "
            f"Q{_num(x_start)},{_num(run_y)} {_num(x_start + corner)},{_num(run_y)} "
            f"H{_num(lane - toward * R)} Q{_num(lane)},{_num(run_y)} {_num(lane)},{_num(run_y + R)} "
            f"V{_num(y_parent - R)} Q{_num(lane)},{_num(y_parent)} {_num(lane + toward * R)},{_num(y_parent)} "
            f"H{_num(x_end)}"
        )
        self.edges.append(f'<path d="{path}" fill="none" stroke="{color}" stroke-width="1.2"/>')
        self._tag(lane, run_y - 6, on_delete, color, anchor="middle")
        self.edges.append(f'<circle cx="{_num(x_end)}" cy="{_num(y_parent)}" r="2.5" fill="{color}"/>')
        return self

    def _detour(self, child: str, column: str, *, via: float, side: str, leave: str) -> "Layout":
        """绕行连线：子表与父表之间隔着别的表，连线从所有表的上方或下方通过。

        路线：子表列行 → 子表外侧 → 绕行高度 → 父表上方（或下方）的通道 → 父表列行。
        父表一侧的通道 via 位于父表与被绕过的表之间。
        """
        fk = TABLES[child].fk_for(column)
        parent = fk.ref_table
        table_child = TABLES[child]
        cx, cy = self.pos[child]
        px, py = self.pos[parent]
        y_child = self._row(child, column)
        y_parent = self._row(parent, fk.ref_column)
        on_delete = f"ON DELETE {fk.on_delete}"
        color = ACCENT if fk.on_delete != "CASCADE" else MUTED

        if side == "above":
            lane = min(cy, py) - 44
        else:
            lane = max(cy + table_height(table_child), py + table_height(TABLES[parent])) + 44
        if leave == "auto":
            leave = "left" if px < cx else "right"
        x_start = self._left(child) if leave == "left" else self._right(child)
        direction = -1 if leave == "left" else 1
        outer = x_start + direction * 28
        # 进入父表：从父表靠近 via 的一侧水平进入
        x_end = self._right(parent) if via > px else self._left(parent)
        toward = 1 if via > px else -1
        r = R
        path = (
            f"M{_num(x_start)},{_num(y_child)} "
            f"H{_num(outer - direction * r)} Q{_num(outer)},{_num(y_child)} {_num(outer)},{_num(y_child - r)} "
            f"V{_num(lane + r)} Q{_num(outer)},{_num(lane)} {_num(outer - direction * r)},{_num(lane)} "
            f"H{_num(via + toward * r)} Q{_num(via)},{_num(lane)} {_num(via)},{_num(lane + r)} "
            f"V{_num(y_parent - r)} Q{_num(via)},{_num(y_parent)} {_num(via - toward * r)},{_num(y_parent)} "
            f"H{_num(x_end)}"
        )
        label_x = (outer + via) / 2
        self.edges.append(f'<path d="{path}" fill="none" stroke="{color}" stroke-width="1.2"/>')
        self._tag(label_x, lane, on_delete, color, anchor="middle")
        self.edges.append(f'<circle cx="{_num(x_end)}" cy="{_num(y_parent)}" r="2.5" fill="{color}"/>')
        self.width = max(self.width, int(max(outer, via) + MARGIN))
        return self

    def _tag(self, x: float, y: float, label: str, color: str, *, anchor: str) -> None:
        width = len(label) * 6 + 12
        left = x - width if anchor == "end" else x - width / 2
        self.edges.append(f'<rect x="{_num(left)}" y="{_num(y - 10)}" width="{width}" height="13" rx="2" fill="{PAPER}"/>')
        self.edges.append(
            f'<text x="{_num(x)}" y="{_num(y)}" fill="{color}" font-size="8" font-family="{MONO}" '
            f'text-anchor="{anchor}" letter-spacing="0.06em">{label}</text>'
        )

    def render(self) -> str:
        return "\n".join([*self.edges, *self.nodes])

    def legend(self) -> str:
        """图例独占画布最下方的一条横带；画布宽度至少要放得下图例。"""
        self.width = max(self.width, MARGIN + 760 + 14 * 12 + MARGIN)
        self.height += LEGEND_H
        y = self.height - LEGEND_H + 16
        row = y + 30
        items = (
            (MARGIN, "图例", MUTED, "start"),
            (MARGIN + 80, "PK 主键", INK, "start"),
            (MARGIN + 184, "FK 外键", INK, "start"),
            (MARGIN + 288, "UQ 唯一", INK, "start"),
            (MARGIN + 392, "NN 非空", INK, "start"),
            (MARGIN + 520, "连线：引用列 → 被引用列", MUTED, "start"),
            (MARGIN + 760, "线上文字：删除被引用行时的动作", MUTED, "start"),
        )
        out = [
            f'<rect x="0" y="{self.height - LEGEND_H}" width="{self.width}" height="{LEGEND_H}" fill="{PAPER}"/>',
            f'<line x1="{MARGIN}" y1="{y - 8}" x2="{self.width - MARGIN}" y2="{y - 8}" '
            f'stroke="rgba(45,49,66,0.10)" stroke-width="0.8"/>',
        ]
        for x, label, color, anchor in items:
            weight = ' font-weight="500"' if label == "图例" else ""
            out.append(f'<text x="{x}" y="{row}" fill="{color}" font-size="12"{weight} font-family="{SANS}">{label}</text>')
        return "\n".join(out)
