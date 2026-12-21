"""访问控制领域：users / roles / permissions / user_roles / role_permissions。"""

from __future__ import annotations

from .base import (
    AUDIT_COLUMNS,
    BIGINT,
    BOOL,
    CASCADE,
    Column,
    DATETIME,
    ForeignKey,
    ID,
    Table,
    VARCHAR,
)

DOMAIN = "访问控制"


def tables() -> list[Table]:
    return [_users(), _roles(), _permissions(), _user_roles(), _role_permissions()]


def _users() -> Table:
    return Table(
        "users", "用户", DOMAIN,
        [
            ID(),
            Column("username", VARCHAR(50), comment="登录名"),
            Column("email", VARCHAR(100), comment="邮箱"),
            Column("hashed_password", VARCHAR(255), comment="密码哈希（bcrypt）"),
            Column("is_active", BOOL, default="1", comment="是否启用：0 停用 / 1 启用"),
            Column("is_superuser", BOOL, default="0", comment="是否超级管理员（绕过全部权限校验）"),
            Column("last_login", DATETIME, nullable=True, comment="最后登录时间"),
            *AUDIT_COLUMNS(),
        ],
        unique={"uk_users_username": ("username",), "uk_users_email": ("email",)},
    )


def _roles() -> Table:
    return Table(
        "roles", "角色", DOMAIN,
        [
            ID(),
            Column("code", VARCHAR(100), comment="角色编码，如 admin / operator / viewer"),
            Column("name", VARCHAR(100), comment="角色名称"),
            Column("description", VARCHAR(200), nullable=True, comment="角色描述"),
            *AUDIT_COLUMNS(),
        ],
        unique={"uk_roles_code": ("code",)},
    )


def _permissions() -> Table:
    return Table(
        "permissions", "权限", DOMAIN,
        [
            ID(),
            Column("code", VARCHAR(100), comment="权限编码，格式 模块:操作，如 agent:manage"),
            Column("name", VARCHAR(100), comment="权限名称"),
            Column("description", VARCHAR(200), nullable=True, comment="权限描述"),
            *AUDIT_COLUMNS(),
        ],
        unique={"uk_permissions_code": ("code",)},
    )


def _user_roles() -> Table:
    return Table(
        "user_roles", "用户-角色关联", DOMAIN,
        [
            Column("user_id", BIGINT, comment="用户 ID"),
            Column("role_id", BIGINT, comment="角色 ID"),
        ],
        pk=("user_id", "role_id"),
        indexes={"idx_user_roles_role": ("role_id",)},
        fks={
            "fk_user_roles_user": ForeignKey("user_id", "users", "id", CASCADE),
            "fk_user_roles_role": ForeignKey("role_id", "roles", "id", CASCADE),
        },
    )


def _role_permissions() -> Table:
    return Table(
        "role_permissions", "角色-权限关联", DOMAIN,
        [
            Column("role_id", BIGINT, comment="角色 ID"),
            Column("permission_id", BIGINT, comment="权限 ID"),
        ],
        pk=("role_id", "permission_id"),
        indexes={"idx_role_permissions_permission": ("permission_id",)},
        fks={
            "fk_role_permissions_role": ForeignKey("role_id", "roles", "id", CASCADE),
            "fk_role_permissions_permission": ForeignKey(
                "permission_id", "permissions", "id", CASCADE
            ),
        },
    )
