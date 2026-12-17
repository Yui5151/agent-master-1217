"""RBAC V2 验收测试（对照 docs/prd/PROJECT_SPEC_V2.md 第八节）。

说明：测试使用当前项目真实 DB（SQLite chenguang.db + fakeredis）。
Task 1 的守卫逻辑测试自建临时用户/角色/权限并在测试内清理，不污染种子数据。
"""
import uuid

import pytest
from src.infra.database import AsyncSessionLocal
from src.modules.permission.model import Permission
from src.modules.role.model import Role
from src.modules.user.model import User


def _make_user(suffix: str, tag: str = "") -> User:
    return User(
        username=f"user_{suffix}{tag}",
        email=f"{suffix}{tag}@rbac-test.local",
        hashed_password="x",
        is_active=True,
        is_superuser=False,
    )


# ---------- Task 1：guard.py 基础能力 ----------

def test_wildcard_match_rules():
    """D2 三规则：精确 / 模块通配 / 全量通配（Review Focus #5 后端规则来源）。"""
    from src.modules.permission.guard import permission_granted

    assert permission_granted({"agent:*"}, "agent:create") is True
    assert permission_granted({"*:*"}, "user:delete") is True
    assert permission_granted({"user:list"}, "user:delete") is False
    assert permission_granted({"agent:list"}, "agent:create") is False


@pytest.mark.asyncio
async def test_effective_codes_unions_roles():
    """用户多个角色的权限码取并集。"""
    from src.modules.permission.guard import effective_permission_codes

    suffix = uuid.uuid4().hex[:8]
    codes = {f"t{suffix}:list", f"t{suffix}:manage", f"u{suffix}:list"}
    user_id = None
    async with AsyncSessionLocal() as db:
        # 会话一：造数并提交
        perms = [Permission(code=c, name=c) for c in sorted(codes)]
        db.add_all(perms)
        await db.flush()
        r1 = Role(code=f"role_{suffix}a", name="测试角色A", description="t")
        r2 = Role(code=f"role_{suffix}b", name="测试角色B", description="t")
        r1.permissions = [perms[0], perms[1]]
        r2.permissions = [perms[2]]
        db.add_all([r1, r2])
        await db.flush()
        user = _make_user(suffix)
        user.roles = [r1, r2]
        db.add(user)
        await db.flush()
        user_id = user.id
        await db.commit()

    # 会话二：模拟真实请求路径（新会话 get → selectin 立即加载 roles）
    async with AsyncSessionLocal() as db:
        loaded = await db.get(User, user_id)
        assert await effective_permission_codes(loaded, db) == codes

        # 清理（会话二内重新取对象）
        loaded.roles = []
        await db.delete(loaded)
        for rid in (r1.id, r2.id):
            role_obj = await db.get(Role, rid)
            role_obj.permissions = []
            await db.delete(role_obj)
        for p in perms:
            perm_obj = await db.get(Permission, p.id)
            await db.delete(perm_obj)
        await db.flush()
        await db.commit()


@pytest.mark.asyncio
async def test_user_without_roles_gets_empty_set():
    """无角色用户权限集为空 → 上层判定必 403（Review Focus #2）。"""
    from src.modules.permission.guard import effective_permission_codes

    suffix = uuid.uuid4().hex[:8]
    user_id = None
    async with AsyncSessionLocal() as db:
        user = _make_user(suffix, "n")
        db.add(user)
        await db.flush()
        user_id = user.id
        await db.commit()

    async with AsyncSessionLocal() as db:
        loaded = await db.get(User, user_id)
        assert await effective_permission_codes(loaded, db) == set()
        loaded.roles = []
        await db.delete(loaded)
        await db.flush()
        await db.commit()
