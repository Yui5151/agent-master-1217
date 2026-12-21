"""表结构规格的公共构件：列类型、公共列、表与列的数据类。"""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Type:
    """一种列类型在 MySQL 与 SQLite 下的写法。"""

    mysql: str
    sqlite: str


@dataclass(frozen=True)
class Column:
    name: str
    type: Type
    nullable: bool = False
    default: str | None = None
    autoincrement: bool = False
    comment: str = ""
    on_update_now: bool = False


@dataclass(frozen=True)
class ForeignKey:
    column: str
    ref_table: str
    ref_column: str
    on_delete: str


@dataclass
class Table:
    name: str
    comment: str
    domain: str
    columns: list[Column]
    pk: tuple[str, ...] = ()
    unique: dict[str, tuple[str, ...]] = field(default_factory=dict)
    indexes: dict[str, tuple[str, ...]] = field(default_factory=dict)
    fks: dict[str, ForeignKey] = field(default_factory=dict)

    @property
    def pk_columns(self) -> tuple[str, ...]:
        return self.pk or (self.columns[0].name,)

    def fk_for(self, column: str) -> ForeignKey | None:
        return next((fk for fk in self.fks.values() if fk.column == column), None)


BIGINT = Type("BIGINT", "INTEGER")
INT = Type("INT", "INTEGER")
BOOL = Type("TINYINT(1)", "INTEGER")
DATETIME = Type("DATETIME", "TEXT")
TEXT = Type("TEXT", "TEXT")
JSON = Type("JSON", "TEXT")


def VARCHAR(n: int) -> Type:
    return Type(f"VARCHAR({n})", "TEXT")


def DECIMAL(precision: int, scale: int) -> Type:
    return Type(f"DECIMAL({precision},{scale})", "NUMERIC")


FLOAT = Type("FLOAT", "REAL")


def ID() -> Column:
    return Column("id", BIGINT, autoincrement=True, comment="主键")


def CREATED_AT() -> Column:
    return Column("created_at", DATETIME, default="CURRENT_TIMESTAMP", comment="创建时间")


def UPDATED_AT() -> Column:
    return Column(
        "updated_at", DATETIME, default="CURRENT_TIMESTAMP", on_update_now=True, comment="更新时间"
    )


def AUDIT_COLUMNS() -> list[Column]:
    return [CREATED_AT(), UPDATED_AT()]


CASCADE = "CASCADE"
SET_NULL = "SET NULL"
RESTRICT = "RESTRICT"
