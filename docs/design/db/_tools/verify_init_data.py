"""在 SQLite 内存库中执行 init_data.sql，验证其逻辑、关联与幂等性。

init_data.sql 是 MySQL 方言。本机没有 MySQL 时，这里把它转换成 SQLite 可执行的
等价语句后真实执行，因此验证的是脚本的数据逻辑（关联、行数、幂等），
不涉及 MySQL 特有的函数与 JSON 类型行为，后者需要在 MySQL 上执行确认。

用法：在 docs/design/db 目录下执行 python -m _tools.verify_init_data
"""

from __future__ import annotations

import re
import sqlite3
import sys
import traceback
from pathlib import Path

from . import sqlite_dialect

ROOT = Path(__file__).resolve().parent.parent


VARS = "_session_vars"  # 模拟 MySQL 会话变量的临时表
SET_VAR = re.compile(r"^SET @(\w+) = \((SELECT .*?)\);$", re.S | re.M)
# 只匹配 WHERE / AND 之后的变量。数据值里也可能有 @（如邮箱），不能一律替换。
USE_VAR = re.compile(r"\b(WHERE|AND) @(\w+)")


def translate(sql: str) -> str:
    """把 MySQL 方言的初始化脚本转换为 SQLite 可执行的语句。

    只替换会话命令、四个函数，以及会话变量。脚本用 ``SET @n = (SELECT COUNT(*) ...)``
    先取行数、再在 ``WHERE @n = 0`` 中比较，这样一条语句不会同时读写同一张表
    （MySQL 不允许，报 1093 错误）。SQLite 没有会话变量，这里用一张临时表代替：
    ``SET`` 变成写入临时表，``@n`` 变成从临时表取值，因此被验证的仍是脚本里的守卫逻辑。
    """
    out = sql
    for line in ("USE chenguang;", "SET NAMES utf8mb4;"):
        out = out.replace(line, "")
    replacements = [
        (r"\bCONCAT\(", "CONCAT_SQLITE("),
        (r"\bCHAR_LENGTH\(", "LENGTH("),
        (r"\bGREATEST\(", "MAX("),
        (r"\bNOW\(\)", "CURRENT_TIMESTAMP"),
    ]
    for pattern, repl in replacements:
        out = re.sub(pattern, repl, out)
    out = SET_VAR.sub(
        lambda m: f"INSERT OR REPLACE INTO {VARS} (var, val) VALUES ('{m.group(1)}', ({m.group(2)}));",
        out,
    )
    out = USE_VAR.sub(
        lambda m: f"{m.group(1)} (SELECT val FROM {VARS} WHERE var = '{m.group(2)}')", out
    )
    return out


def assert_no_self_reference(sql: str) -> None:
    """确认没有语句在读写同一张表。

    ``INSERT INTO t ... WHERE (SELECT COUNT(*) FROM t) = 0`` 或
    ``... NOT EXISTS (SELECT 1 FROM t ...)`` 在 MySQL 上会报 1093 错误，
    而 SQLite 允许，所以在 SQLite 上跑通并不能证明脚本可用于 MySQL，这里静态检查。
    """
    statements = [s for s in sql.split(";") if "INSERT INTO" in s]
    assert len(statements) == 15, f"应有 15 条 INSERT，实际 {len(statements)}"
    for statement in statements:
        table = re.search(r"INSERT INTO (\w+)", statement).group(1)
        head, _, tail = statement.partition("SELECT")
        assert not re.search(rf"\b{table}\b", tail), (
            f"INSERT INTO {table} 的查询部分又读取了 {table}，MySQL 会报 1093 错误"
        )


def _concat(*args: str) -> str:
    return "".join(str(a) for a in args)


EXPECTED = {
    "permissions": 24,
    "roles": 3,
    "role_permissions": 19,
    "users": 1,
    "user_roles": 1,
    "model_providers": 5,
    "models": 10,
    "prompts": 4,
    "prompt_versions": 4,
    "knowledge_bases": 3,
    "documents": 4,
    "segments": 8,
    "tools": 4,
    "agents": 4,
    "agent_versions": 4,
}


def verify() -> None:
    raw = (ROOT / "init_data.sql").read_text(encoding="utf-8")
    sql = translate(raw)
    db = sqlite3.connect(":memory:")
    db.create_function("CONCAT_SQLITE", -1, _concat)
    db.execute("PRAGMA foreign_keys = ON")
    sqlite_dialect.build(db)
    db.execute(f"CREATE TEMP TABLE {VARS} (var TEXT PRIMARY KEY, val INTEGER)")

    assert_no_self_reference(raw)
    print("ok   无同语句读写同一张表：15 条 INSERT 均不会触发 MySQL 1093 错误")

    db.executescript(sql)
    db.execute("PRAGMA foreign_keys = ON")
    assert not db.execute("PRAGMA foreign_key_check").fetchall(), "初始化数据存在外键违规"
    print("ok   外键完整性：无违规")

    for table, expected in EXPECTED.items():
        actual = db.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
        assert actual == expected, f"{table}: 期望 {expected} 行，实际 {actual} 行"
    print(f"ok   行数：{len(EXPECTED)} 张表的行数均符合预期")

    db.executescript(sql)
    for table, expected in EXPECTED.items():
        actual = db.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
        assert actual == expected, f"重复执行后 {table}: 期望 {expected} 行，实际 {actual} 行"
    print("ok   幂等性：重复执行后行数不变")

    defaults = db.execute("SELECT count(*) FROM models WHERE is_default = 1").fetchone()[0]
    assert defaults == 1, f"默认模型应为 1 个，实际 {defaults} 个"
    print("ok   默认模型唯一：GPT-4o")

    agent_models = db.execute(
        "SELECT a.name, m.model_id FROM agents a JOIN models m ON m.id = a.model_id ORDER BY a.id"
    ).fetchall()
    assert [m for _, m in agent_models] == [
        "gpt-4o", "deepseek-coder", "qwen-plus", "claude-3-5-sonnet-20241022"
    ], agent_models
    print("ok   智能体与模型的关联正确（按 model_id 而非自增主键）")

    # 守卫只在整张表为空时才插入。删掉一部分数据后重新执行，不应补回被删的行，
    # 也不应改动其余数据。
    db.execute("DELETE FROM models WHERE model_id = 'deepseek-coder'")
    db.execute("DELETE FROM permissions WHERE code = 'tool:manage'")
    db.executescript(sql)
    assert db.execute("SELECT count(*) FROM models").fetchone()[0] == 9, "不应向非空表补数据"
    assert db.execute("SELECT count(*) FROM permissions").fetchone()[0] == 23, "不应向非空表补数据"
    print("ok   守卫生效：目标表非空时整段跳过")


def main() -> int:
    try:
        verify()
    except Exception:
        traceback.print_exc()
        return 1
    print("初始化数据验证通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
