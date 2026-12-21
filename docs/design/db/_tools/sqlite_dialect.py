"""把表结构规格渲染为 SQLite 方言（开发环境），用于真实验证 DDL 与约束。"""

from __future__ import annotations

import sqlite3

from .spec.base import Column, Table
from .spec import all_tables

_BOOL_TYPES = {"TINYINT(1)"}


def _column(col: Column, is_pk: bool) -> str:
    if col.autoincrement:
        return f'"{col.name}" INTEGER PRIMARY KEY AUTOINCREMENT'
    parts = [f'"{col.name}"', col.type.sqlite]
    if not col.nullable or is_pk:
        parts.append("NOT NULL")
    if col.default is not None:
        if col.type.mysql in _BOOL_TYPES:
            parts.append(f"DEFAULT {1 if col.default == '1' else 0}")
        else:
            parts.append(f"DEFAULT {col.default}")
    return " ".join(parts)


def render(table: Table) -> str:
    body = [_column(c, c.name in table.pk_columns) for c in table.columns]
    if len(table.pk) > 1:
        cols = ", ".join(f'"{c}"' for c in table.pk)
        body.append(f"PRIMARY KEY ({cols})")
    for cols in table.unique.values():
        body.append(f"UNIQUE ({', '.join(f'\"{c}\"' for c in cols)})")
    for fk in table.fks.values():
        body.append(
            f'FOREIGN KEY ("{fk.column}") REFERENCES "{fk.ref_table}" ("{fk.ref_column}") '
            f"ON DELETE {fk.on_delete}"
        )
    lines = ",\n  ".join(body)
    out = f'CREATE TABLE "{table.name}" (\n  {lines}\n);'
    for name, cols in table.indexes.items():
        out += f'\nCREATE INDEX "{name}" ON "{table.name}" ({", ".join(f"\"{c}\"" for c in cols)});'
    return out


def build(db: sqlite3.Connection) -> None:
    """在已开启外键的连接上按依赖顺序建表。"""
    for table in all_tables():
        db.executescript(render(table))
