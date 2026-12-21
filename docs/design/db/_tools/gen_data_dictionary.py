"""生成数据字典 data_dictionary.md。

表结构只存在于 _tools/spec 一处，字典、script.sql 与 ER 图都由它派生，
因此这里的列、类型、约束与建表脚本保持一致。

用法：在 docs/design/db 目录下执行 python -m _tools.gen_data_dictionary
"""

from __future__ import annotations

from collections import defaultdict
from pathlib import Path

from .spec import all_tables
from .spec.base import Column, Table

ROOT = Path(__file__).resolve().parent.parent
TARGET = ROOT / "data_dictionary.md"

FK_NOTE = "FK"  # 列表头中「键」一栏的外键标记


def _default_text(column: Column) -> str:
    if column.autoincrement:
        return "自增"
    if column.default is None:
        return ""
    return f"`{column.default}`"


def _key_text(table: Table, column: Column) -> str:
    keys = []
    if column.name in table.pk_columns:
        keys.append("PK")
    if table.fk_for(column.name):
        keys.append(FK_NOTE)
    for columns in table.unique.values():
        if column.name in columns:
            keys.append("UQ")
    return " / ".join(keys)


def _column_row(table: Table, column: Column, sqlite_names: set[str]) -> list[str]:
    nullable = "是" if column.nullable else "否"
    return [
        f"`{column.name}`",
        column.type.mysql,
        column.type.sqlite if column.name in sqlite_names else "",
        _key_text(table, column),
        nullable,
        _default_text(column),
        column.comment,
    ]


def _table_section(table: Table) -> list[str]:
    # 列表头已分别写明 MySQL 与 SQLite 类型，只有写法不同的列才值得填 SQLite 一栏。
    sqlite_names = _sqlite_differing_names(table)
    lines = [
        f"### {table.name} · {table.comment}",
        "",
        f"所属领域：{table.domain}。",
        "",
    ]
    lines += [
        "| 列名 | MySQL 类型 | SQLite 类型 | 键 | 可空 | 默认值 | 说明 |",
        "|---|---|---|---|---|---|---|",
    ]
    lines += ["| " + " | ".join(_column_row(table, c, sqlite_names)) + " |" for c in table.columns]
    if table.unique:
        unique_rows = [
            f"- `{name}`：({', '.join(f'`{c}`' for c in columns)})"
            for name, columns in table.unique.items()
        ]
        lines += ["", "唯一键：", *unique_rows]
    if table.indexes:
        index_rows = [
            f"- `{name}`：({', '.join(f'`{c}`' for c in columns)})"
            for name, columns in table.indexes.items()
        ]
        lines += ["", "二级索引：", *index_rows]
    if table.fks:
        lines += ["", "外键："]
        for name, fk in table.fks.items():
            lines.append(
                f"- `{name}`：`{fk.column}` → `{fk.ref_table}.{fk.ref_column}`，"
                f"删除被引用行时 {fk.on_delete}"
            )
    lines.append("")
    return lines


def _sqlite_differing_names(table: Table) -> set[str]:
    """返回在 SQLite 中类型写法与 MySQL 不同的列名。

    列表头本身已写明「MySQL 类型」和「SQLite 类型」两个列名，逐列重复写一遍
    纯属多余，所以只有写法不同的列才填 SQLite 类型。
    """
    sqlite_names: set[str] = set()
    for column in table.columns:
        if column.type.mysql != column.type.sqlite:
            sqlite_names.add(column.name)
    return sqlite_names


def main() -> None:
    tables = all_tables()
    domains: dict[str, list[Table]] = defaultdict(list)
    for table in tables:
        domains[table.domain].append(table)

    column_total = sum(len(t.columns) for t in tables)
    fk_total = sum(len(t.fks) for t in tables)
    unique_total = sum(len(t.unique) for t in tables)
    index_total = sum(len(t.indexes) for t in tables)
    table_index = [
        "| 表名 | 中文名 | 领域 | 列数 | 外键 |",
        "|---|---|---|---|---|",
    ]
    table_index += [
        f"| `{t.name}` | {t.comment} | {t.domain} | {len(t.columns)} | {len(t.fks)} |"
        for t in tables
    ]
    table_index += [
        f"| **合计 {len(tables)} 张表** | | | **{column_total}** | **{fk_total}** |",
    ]

    lines = [
        "# 数据字典",
        "",
        "本字典由 `_tools/gen_data_dictionary.py` 根据 `_tools/spec` 生成，与 [script.sql](script.sql) 使用同一份表结构定义。",
        "修改表结构时请改 `_tools/spec`，然后重新生成本文件，不要手工编辑。",
        "",
        "阅读说明：",
        "",
        "- 「键」一栏：PK 主键，FK 外键，UQ 唯一键成员列。",
        "- 「SQLite 类型」只在与 MySQL 写法不同的列上填写，其余列两种数据库的写法相同。",
        "- 可空列为「否」表示该列带 `NOT NULL`。",
        "",
        "## 表清单",
        "",
        *table_index,
        "",
    ]
    for domain, domain_tables in domains.items():
        lines += [f"## {domain}", ""]
        for table in domain_tables:
            lines += _table_section(table)

    TARGET.write_text("\n".join(lines) + "\n", encoding="utf8", newline="\n")
    print(f"wrote {TARGET.name} ({len(lines)} lines)")


if __name__ == "__main__":
    main()
