"""在 SQLite 内存库中验证表结构的约束行为。

用法：在 docs/design/db 目录下执行 python -m _tools.verify_sqlite
全部断言通过时退出码为 0，否则为 1。
"""

from __future__ import annotations

import sqlite3
import sys
import traceback

from . import sqlite_dialect
from .spec import all_tables


def _fails(db: sqlite3.Connection, sql: str, params: tuple, label: str) -> None:
    """断言语句因违反约束而失败。"""
    try:
        db.execute(sql, params)
    except sqlite3.IntegrityError as exc:
        print(f"  ok   {label}: {exc}")
        return
    raise AssertionError(f"{label}：期望违反约束，但语句执行成功了")


def verify_schema(db: sqlite3.Connection) -> None:
    expected = sorted(t.name for t in all_tables())
    actual = sorted(
        r[0] for r in db.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name <> 'sqlite_sequence'"
        )
    )
    assert actual == expected, (actual, expected)
    print(f"ok   建表：{len(actual)} 张表")

    fk_count = 0
    tables = {t.name: t for t in all_tables()}
    for table in all_tables():
        # PRAGMA foreign_key_list 的列：id, seq, 引用表, 本表列, 引用列, on_update, on_delete, match
        for fk in db.execute(f"PRAGMA foreign_key_list('{table.name}')"):
            fk_count += 1
            ref_table, column, ref_column, on_delete = fk[2], fk[3], fk[4], fk[6]
            spec = table.fk_for(column)
            assert spec is not None, (table.name, fk)
            assert spec.ref_table == ref_table, (table.name, fk, spec)
            assert spec.ref_column == ref_column, (table.name, fk, spec)
            assert spec.on_delete == on_delete, (table.name, fk, spec)
            assert ref_column in tables[ref_table].pk_columns, (table.name, fk)
    print(f"ok   外键：{fk_count} 个，引用列、引用表、删除动作均与规格一致")
    assert not db.execute("PRAGMA foreign_key_check").fetchall()


def verify_unique(db: sqlite3.Connection) -> None:
    user_sql = "INSERT INTO users (username, email, hashed_password) VALUES (?, ?, 'h')"
    db.execute(user_sql, ("u1", "u1@example.com"))
    _fails(db, user_sql, ("u1", "u2@example.com"), "用户名唯一")
    _fails(db, user_sql, ("u2", "u1@example.com"), "邮箱唯一")
    print("ok   唯一约束：users.username / users.email")


def verify_cascade_and_set_null(db: sqlite3.Connection) -> None:
    db.execute("INSERT INTO roles (code, name) VALUES ('r1', '角色一')")
    db.execute(
        "INSERT INTO user_roles (user_id, role_id) VALUES (1, 1)"
    )
    db.execute("DELETE FROM roles WHERE id = 1")
    assert db.execute("SELECT count(*) FROM user_roles").fetchone()[0] == 0
    print("ok   级联删除：roles -> user_roles")

    db.execute("INSERT INTO model_providers (name, type, endpoint) VALUES ('p', 'openai', 'x')")
    db.execute(
        "INSERT INTO models (name, model_id, provider_id) VALUES ('m', 'm-1', 1)"
    )
    db.execute(
        "INSERT INTO agents (name, type, model_id) VALUES ('a', 'conversation', 1)"
    )
    db.execute("DELETE FROM models WHERE id = 1")
    assert db.execute("SELECT model_id FROM agents").fetchone()[0] is None
    print("ok   删除置空：models -> agents.model_id")

    db.execute(
        "INSERT INTO knowledge_bases (name) VALUES ('kb')"
    )
    db.execute(
        "INSERT INTO documents (knowledge_base_id, file_name, file_type) VALUES (1, 'a.md', 'md')"
    )
    db.execute(
        "INSERT INTO segments (knowledge_base_id, document_id, position, content) "
        "VALUES (1, 1, 1, 'x')"
    )
    db.execute("DELETE FROM knowledge_bases WHERE id = 1")
    for table in ("documents", "segments"):
        count = db.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
        assert count == 0, (table, count)
    print("ok   两级级联删除：knowledge_bases -> documents -> segments")


def verify_single_current_version(db: sqlite3.Connection) -> None:
    """版本表的 (父记录, 版本号) 唯一约束：同一 Prompt 不能有两个同号版本。"""
    db.execute("INSERT INTO prompts (name, content) VALUES ('p', 'c')")
    version_sql = (
        "INSERT INTO prompt_versions (prompt_id, version, content, is_current) "
        "VALUES (1, 'v1.0', 'c', 1)"
    )
    db.execute(version_sql)
    _fails(db, version_sql, (), "同一 Prompt 的版本号唯一")
    print("ok   版本唯一约束：prompt_versions (prompt_id, version)")


def main() -> int:
    db = sqlite3.connect(":memory:")
    db.execute("PRAGMA foreign_keys = ON")
    sqlite_dialect.build(db)
    try:
        verify_schema(db)
        verify_unique(db)
        verify_cascade_and_set_null(db)
        verify_single_current_version(db)
    except Exception:
        traceback.print_exc()
        return 1
    print("全部约束验证通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
