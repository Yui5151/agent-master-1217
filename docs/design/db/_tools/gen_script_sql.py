"""由表结构规格生成 MySQL 建库建表脚本 script.sql。

运行：在 docs/design/db 目录下执行 python -m _tools.gen_script_sql
"""

from __future__ import annotations

from pathlib import Path

from .spec import Table, all_tables
from .spec.base import Column

DATABASE = "chenguang"

HEADER = """\
-- ============================================================================
--  荣创 / 辰光 Agent 平台 · 数据库建库建表脚本
-- ============================================================================
--  目标数据库 : MySQL 8.0+（开发环境使用 SQLite，见文件末尾「附录 A」）
--  字符集     : utf8mb4 / utf8mb4_0900_ai_ci
--  字符集说明 : docker/docker-compose.yaml 中的 MySQL 镜像默认使用
--               utf8mb4_unicode_ci；两种排序规则只在个别语种的比较规则上
--               有差别，本库的等值比较（编码、名称、登录名）不受影响。
--               如需与容器保持一致，把下面的 COLLATE 改为 utf8mb4_unicode_ci。
--  执行方式   : mysql -uroot -p < script.sql
--               然后执行初始化数据：mysql -uroot -p chenguang < init_data.sql
--  生成方式   : 本文件由 _tools/gen_script_sql.py 根据 _tools/spec 生成，
--               请勿手工修改；调整表结构请修改 _tools/spec 后重新生成。
--  依据文档   : docs/PROJECT_SPEC.md（V1）
--               docs/prd/PROJECT_SPEC_V2.md（V2.1，RBAC 访问控制）
--               docs/design/plans/*.md（11 个模块设计计划书）
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. 建库
-- ----------------------------------------------------------------------------
CREATE DATABASE IF NOT EXISTS {database}
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_0900_ai_ci;

USE {database};
SET NAMES utf8mb4;

-- 建表阶段关闭外键检查，保证表的书写顺序不影响执行
SET FOREIGN_KEY_CHECKS = 0;

"""

FOOTER = """
-- ----------------------------------------------------------------------------
-- 恢复外键检查，并校验外键完整性
-- ----------------------------------------------------------------------------
SET FOREIGN_KEY_CHECKS = 1;

-- ============================================================================
--  附录 A · SQLite 开发环境的对应关系
-- ============================================================================
--  当前代码在开发环境使用 SQLite（src/core/config.py 的 DATABASE_URL 为
--  sqlite+aiosqlite:///./chenguang.db），建表由 SQLAlchemy 的
--  Base.metadata.create_all 完成，不执行本脚本。
--  若需要在 SQLite 中手工执行与本文件等价的 DDL，差异只有四点：
--    1. 去掉 CREATE DATABASE / USE / SET NAMES / SET FOREIGN_KEY_CHECKS；
--    2. AUTO_INCREMENT -> INTEGER PRIMARY KEY AUTOINCREMENT；
--    3. TINYINT(1) -> INTEGER，JSON -> TEXT，DATETIME -> TEXT；
--    4. 删除所有 CONSTRAINT ... FOREIGN KEY 行，改为在每条 CREATE TABLE 末尾
--       用逗号追加 FOREIGN KEY (列) REFERENCES 表 (列) ON DELETE 动作，
--       并在建表前执行 PRAGMA foreign_keys = ON。
--  SQLite 默认不启用外键约束，必须显式执行 PRAGMA foreign_keys = ON，
--  否则 ON DELETE CASCADE / SET NULL 不会生效。
-- ============================================================================
"""


def _render_column(col: Column, name_width: int) -> str:
    parts = [f"`{col.name}`".ljust(name_width + 2), col.type.mysql]
    if col.autoincrement:
        parts.append("NOT NULL AUTO_INCREMENT")
    else:
        parts.append("NULL" if col.nullable else "NOT NULL")
        if col.default is not None:
            parts.append(f"DEFAULT {col.default}")
    if col.on_update_now:
        parts.append("ON UPDATE CURRENT_TIMESTAMP")
    if col.comment:
        escaped = col.comment.replace("'", "''")
        parts.append(f"COMMENT '{escaped}'")
    return " ".join(parts)


def _render_table(table: Table) -> str:
    lines = [
        f"DROP TABLE IF EXISTS `{table.name}`;",
        f"CREATE TABLE `{table.name}` (",
    ]
    body: list[str] = []
    name_width = max(len(col.name) for col in table.columns)
    for col in table.columns:
        body.append(f"  {_render_column(col, name_width)}")
    pk = ", ".join(f"`{c}`" for c in table.pk_columns)
    body.append(f"  PRIMARY KEY ({pk})")
    for name, cols in table.unique.items():
        body.append(f"  UNIQUE KEY `{name}` ({', '.join(f'`{c}`' for c in cols)})")
    for name, cols in table.indexes.items():
        body.append(f"  KEY `{name}` ({', '.join(f'`{c}`' for c in cols)})")
    for name, fk in table.fks.items():
        body.append(
            f"  CONSTRAINT `{name}` FOREIGN KEY (`{fk.column}`) "
            f"REFERENCES `{fk.ref_table}` (`{fk.ref_column}`) ON DELETE {fk.on_delete}"
        )
    lines.append(",\n".join(body))
    comment = table.comment.replace("'", "''")
    lines.append(
        f") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci "
        f"COMMENT='{comment}';"
    )
    return "\n".join(lines)


def render() -> str:
    tables = all_tables()
    sections: list[str] = []
    seen: set[str] = set()
    number = 0
    for table in tables:
        if table.domain not in seen:
            seen.add(table.domain)
            number += 1
            sections.append(
                f"\n-- ----------------------------------------------------------------------------\n"
                f"-- {number}. {table.domain}\n"
                f"-- ----------------------------------------------------------------------------\n"
            )
        sections.append(f"-- {table.comment}（{len(table.columns)} 列）\n{_render_table(table)}\n")
    return HEADER.format(database=DATABASE) + "\n".join(sections) + FOOTER


def write(path: str) -> None:
    with open(path, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(render())


if __name__ == "__main__":
    import sys

    target = Path(__file__).resolve().parent.parent / "script.sql"
    if len(sys.argv) > 1:
        target = Path(sys.argv[1])
    write(str(target))
    print(f"wrote {target} ({len(all_tables())} tables)")
