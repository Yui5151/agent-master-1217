"""授权数据的完整性：删除角色、权限、用户后，关联表中不能残留指向已删除记录的行。

这些测试对应 PRD V2 的授权模型（用户-角色-权限）和数据库设计报告 6.1 节的删除规则。
关联行残留本身不会立刻造成越权，但在会复用自增主键的数据库（如 SQLite）上，
新建的角色或权限可能拿到被删除记录的编号，使用户意外获得权限。
"""

import uuid

import pytest
import pytest_asyncio
from sqlalchemy import delete, func, select

from src.infra.database import AsyncSessionLocal
from src.modules.permission.model import Permission
from src.modules.permission.service import PermissionService
from src.modules.role.model import Role, role_permissions
from src.modules.role.service import RoleService
from src.modules.user.model import User, user_roles
from src.modules.user.service import UserService


@pytest_asyncio.fixture
async def rbac_graph():
    """创建「用户 — 角色 — 权限」一条完整的关系链，测试结束后清理残留。"""
    suffix = uuid.uuid4().hex[:8]
    async with AsyncSessionLocal() as db:
        permission = Permission(code=f"it{suffix}:list", name="完整性权限")
        db.add(permission)
        await db.flush()
        role = Role(code=f"it_{suffix}", name="完整性角色", description="t")
        role.permissions = [permission]
        db.add(role)
        await db.flush()
        user = User(
            username=f"it_{suffix}", email=f"it_{suffix}@t.com",
            hashed_password="x", is_active=True,
        )
        user.roles = [role]
        db.add(user)
        await db.flush()
        await db.commit()
        ids = (user.id, role.id, permission.id)

    yield ids

    async with AsyncSessionLocal() as db:
        await db.execute(delete(user_roles).where(user_roles.c.user_id == ids[0]))
        await db.execute(delete(role_permissions).where(role_permissions.c.role_id == ids[1]))
        for model, row_id in ((User, ids[0]), (Role, ids[1]), (Permission, ids[2])):
            await db.execute(delete(model).where(model.id == row_id))
        await db.commit()


async def _count(db, table, column, value) -> int:
    return (await db.execute(select(func.count()).select_from(table).where(column == value))).scalar()


@pytest.mark.asyncio
async def test_delete_role_removes_user_and_permission_links(rbac_graph):
    user_id, role_id, permission_id = rbac_graph

    async with AsyncSessionLocal() as db:
        await RoleService(db).delete_role(role_id)
        await db.commit()

    async with AsyncSessionLocal() as db:
        assert await _count(db, user_roles, user_roles.c.role_id, role_id) == 0
        assert await _count(db, role_permissions, role_permissions.c.role_id, role_id) == 0
        assert await db.get(Role, role_id) is None
        # 只删除了角色，用户和权限本身保留
        assert await db.get(User, user_id) is not None
        assert await db.get(Permission, permission_id) is not None


@pytest.mark.asyncio
async def test_delete_permission_removes_role_links(rbac_graph):
    _, role_id, permission_id = rbac_graph

    async with AsyncSessionLocal() as db:
        await PermissionService(db).delete_permission(permission_id)
        await db.commit()

    async with AsyncSessionLocal() as db:
        assert await _count(db, role_permissions, role_permissions.c.permission_id, permission_id) == 0
        assert await db.get(Permission, permission_id) is None
        assert await db.get(Role, role_id) is not None


@pytest.mark.asyncio
async def test_delete_user_removes_role_links(rbac_graph):
    user_id, role_id, _ = rbac_graph

    async with AsyncSessionLocal() as db:
        operator = User(
            username=f"op_{uuid.uuid4().hex[:8]}", email=f"op_{uuid.uuid4().hex[:8]}@t.com",
            hashed_password="x", is_active=True, is_superuser=True,
        )
        db.add(operator)
        await db.flush()
        await UserService(db).delete_user(user_id, operator)
        await db.delete(operator)
        await db.commit()

    async with AsyncSessionLocal() as db:
        assert await _count(db, user_roles, user_roles.c.user_id, user_id) == 0
        assert await db.get(User, user_id) is None
        assert await db.get(Role, role_id) is not None


@pytest.mark.asyncio
async def test_revoked_role_grants_nothing_when_id_is_reused(rbac_graph):
    """删除角色后新建的角色拿到同一个编号时，原用户不能因此获得新角色的权限。"""
    from src.modules.permission.guard import effective_permission_codes

    user_id, role_id, permission_id = rbac_graph
    async with AsyncSessionLocal() as db:
        await RoleService(db).delete_role(role_id)
        await db.commit()

    suffix = uuid.uuid4().hex[:8]
    async with AsyncSessionLocal() as db:
        new_permission = Permission(code=f"it{suffix}:manage", name="新权限")
        db.add(new_permission)
        await db.flush()
        new_role = Role(code=f"it_{suffix}", name="新角色", description="t")
        new_role.permissions = [new_permission]
        db.add(new_role)
        await db.flush()
        await db.commit()
        new_role_id, new_permission_id = new_role.id, new_permission.id

    try:
        async with AsyncSessionLocal() as db:
            user = await db.get(User, user_id)
            codes = await effective_permission_codes(user, db)
        if new_role_id != role_id:
            pytest.skip(f"数据库没有复用角色编号（旧 {role_id}，新 {new_role_id}），本用例不适用")
        assert codes == set(), f"用户通过残留的关联行获得了新角色的权限：{codes}"
    finally:
        async with AsyncSessionLocal() as db:
            await db.execute(delete(user_roles).where(user_roles.c.user_id == user_id))
            await db.execute(delete(role_permissions).where(role_permissions.c.role_id == new_role_id))
            await db.execute(delete(Role).where(Role.id == new_role_id))
            await db.execute(delete(Permission).where(Permission.id == new_permission_id))
            await db.commit()
    assert permission_id is not None
