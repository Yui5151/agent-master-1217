"""物理模型图的共用构件：带列类型与约束标记的表方框、列到列的外键连线。"""

from __future__ import annotations

from ..spec.base import Column, Table

ROW_H = 24
HEADER_H = 28
PAD_X = 12


def table_width(table: Table) -> int:
    """列名区 + 约束标记区 + 类型区，按实际字符宽度估算并留出间距。"""
    name_w = max(len(c.name) for c in table.columns) * 7 + 16
    chips_w = max(len(column_chips(table, c)) for c in table.columns) * 24 + 16
    type_w = max(len(c.type.mysql) for c in table.columns) * 6 + 24
    width = PAD_X + name_w + chips_w + type_w + PAD_X
    return ((width + 7) // 8) * 8


def table_height(table: Table, shown: int | None = None) -> int:
    rows = len(table.columns) if shown is None else shown
    return HEADER_H + rows * ROW_H


def unique_sets(table: Table) -> list[tuple[str, ...]]:
    """显式声明的单列唯一约束，用于给列标注 UQ；主键已由 PK 标记，不重复标注。"""
    return [cols for cols in table.unique.values() if len(cols) == 1]


def column_chips(table: Table, col: Column) -> list[str]:
    chips: list[str] = []
    if col.name in table.pk_columns:
        chips.append("PK")
    if table.fk_for(col.name):
        chips.append("FK")
    if any(col.name in s for s in unique_sets(table)):
        chips.append("UQ")
    if not col.nullable and col.name not in table.pk_columns:
        chips.append("NN")
    return chips


def render_table(table: Table, x: int, y: int, *, focal_header: bool = False,
                 width: int | None = None) -> str:
    """渲染一张表：表头带 TABLE 标记，每行依次为列名、约束标记、SQL 类型。"""
    w = width or table_width(table)
    h = table_height(table)
    tint = "#f8e4dd" if focal_header else "rgba(45,49,66,0.04)"
    out = [
        f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="6" fill="#ffffff" stroke="#2d3142"/>',
        f'<path d="M{x + 6},{y} h{w - 12} a6,6 0 0 1 6,6 v{HEADER_H - 6} h{-w} v{-(HEADER_H - 6)} a6,6 0 0 1 6,-6 z" fill="{tint}"/>',
        f'<line x1="{x}" y1="{y + HEADER_H}" x2="{x + w}" y2="{y + HEADER_H}" stroke="rgba(45,49,66,0.22)"/>',
        f'<text x="{x + PAD_X}" y="{y + 19}" fill="#2d3142" font-size="12" font-weight="600" '
        f'font-family="\'Geist\', \'Noto Sans SC\', \'Microsoft YaHei\', sans-serif">{table.name}</text>',
        f'<rect x="{x + w - 52}" y="{y + 8}" width="40" height="12" rx="2" fill="none" '
        f'stroke="rgba(45,49,66,0.40)" stroke-width="0.8"/>',
        f'<text x="{x + w - 32}" y="{y + 17}" fill="#2d3142" opacity="0.8" font-size="8" '
        f'font-family="\'Geist Mono\', monospace" text-anchor="middle" letter-spacing="0.08em">TABLE</text>',
    ]
    for index, col in enumerate(table.columns):
        top = y + HEADER_H + index * ROW_H
        if index % 2 == 0:
            out.append(f'<rect x="{x}" y="{top}" width="{w}" height="{ROW_H}" fill="rgba(45,49,66,0.02)"/>')
        cy = top + ROW_H / 2 + 4
        out.append(
            f'<text x="{x + PAD_X}" y="{cy}" fill="#2d3142" font-size="12" '
            f'font-family="\'Geist\', \'Noto Sans SC\', \'Microsoft YaHei\', sans-serif">{col.name}</text>'
        )
        chip_x = x + PAD_X + max(len(c.name) for c in table.columns) * 7 + 16
        for chip in column_chips(table, col):
            out.append(
                f'<rect x="{chip_x}" y="{top + 6}" width="20" height="12" rx="2" fill="none" '
                f'stroke="rgba(45,49,66,0.35)" stroke-width="0.8"/>'
            )
            out.append(
                f'<text x="{chip_x + 10}" y="{top + 15}" fill="#2d3142" opacity="0.75" font-size="8" '
                f'font-family="\'Geist Mono\', monospace" text-anchor="middle">{chip}</text>'
            )
            chip_x += 24
        out.append(
            f'<text x="{x + w - PAD_X}" y="{cy}" fill="#4f5d75" font-size="9" text-anchor="end" '
            f'font-family="\'Geist Mono\', monospace">{col.type.mysql}</text>'
        )
    return "\n".join(out)


def column_center(table: Table, name: str, x: int, y: int) -> tuple[float, float]:
    """某一列所在行的竖直中心（x 为表方框左边，返回值用于定位连线的行高）。"""
    index = next(i for i, c in enumerate(table.columns) if c.name == name)
    return float(x), y + HEADER_H + index * ROW_H + ROW_H / 2


def row_y(table: Table, name: str, y: int) -> float:
    return column_center(table, name, 0, y)[1]


def right_edge(table: Table, x: int) -> float:
    return x + table_width(table)
