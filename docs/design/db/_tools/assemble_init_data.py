"""把 init_data.sql 的访问控制部分与 _tools/parts 下的业务片段合并为完整脚本。

用法：在 docs/design/db 目录下执行 python -m _tools.assemble_init_data
访问控制部分（权限、角色、授权、演示账号，即第 1–4 节）直接写在 init_data.sql
的开头，拼接时原样保留；业务数据（第 5–12 节）来自 _tools/parts 下的片段，
按文件名顺序追加。片段编号从 02 开始，01 留给上面直接写在主文件里的访问控制部分。
"""

from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PARTS = Path(__file__).resolve().parent / "parts"
MARKER = "\n-- ----------------------------------------------------------------------------\n-- 5. 模型供应商"


def main() -> None:
    target = ROOT / "init_data.sql"
    text = target.read_text(encoding="utf-8")
    head = text.split(MARKER)[0].rstrip() + "\n"
    body = "\n".join(
        p.read_text(encoding="utf-8").rstrip() + "\n"
        for p in sorted(PARTS.glob("*.sql.part"))
    )
    target.write_text(head + body, encoding="utf-8", newline="\n")
    parts = sorted(p.name for p in PARTS.glob("*.sql.part"))
    print(f"assembled init_data.sql from {len(parts)} parts: {parts}")


if __name__ == "__main__":
    main()
