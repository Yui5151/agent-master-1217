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
        email=f"{suffix}{tag}@rbac-test.com",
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
    # 同模块内不同操作互不包含：agent:manage 不满足 agent:list，反之亦然
    assert permission_granted({"agent:manage"}, "agent:list") is False
    assert permission_granted({"agent:list"}, "agent:manage") is False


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


# ---------- Task 1：guard.py 基础能力 ----------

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


# ---------- Task 2：401 归一 + /auth/permissions + PUT /users/{id} ----------

import pytest
import pytest_asyncio
from fastapi.testclient import TestClient

from src.infra.database import AsyncSessionLocal
from src.main import app
from src.modules.permission.model import Permission
from src.modules.role.model import Role
from src.modules.user.model import User
from src.utils.jwt_utils import encode_jwt


def _token_for(user_id: int, username: str = "t") -> str:
    return encode_jwt({"sub": str(user_id), "username": username})


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


@pytest_asyncio.fixture
async def disabled_user():
    suffix = uuid.uuid4().hex[:8]
    async with AsyncSessionLocal() as db:
        u = User(username=f"dis_{suffix}", email=f"dis_{suffix}@t.com",
                 hashed_password="x", is_active=False)
        db.add(u)
        await db.flush()
        await db.commit()
        yield u
        await _delete_user_with_roles(db, u.id)


@pytest_asyncio.fixture
async def plain_user():
    """无角色无权限的普通用户。"""
    suffix = uuid.uuid4().hex[:8]
    async with AsyncSessionLocal() as db:
        u = _make_user(suffix, "p")
        db.add(u)
        await db.flush()
        await db.commit()
        yield u
        await _delete_user_with_roles(db, u.id)


async def _delete_user_with_roles(db, user_id: int) -> None:
    """删除测试用户及其 user_roles 关联行，避免残留数据污染后续测试。"""
    loaded = await db.get(User, user_id)
    if loaded:
        # 会话内新建的用户其 roles 关系尚未加载，同步赋值会触发隐式 lazyload
        # （AsyncSession 下报 MissingGreenlet），先显式加载再清空
        await db.refresh(loaded, ["roles"])
        loaded.roles = []
        await db.delete(loaded)
        await db.commit()


def test_anonymous_get_returns_biz_401(client):
    """缺 token 头：归一后为 HTTP 200 + code:401（现状是原生 HTTP 401，本测试先红）。"""
    r = client.get("/api/v1/users/me")
    assert r.status_code == 200
    assert r.json()["code"] == 401


def test_disabled_user_gets_401_not_403(client, disabled_user):
    """被禁用账号调受保护接口 → code:401 且文案含『禁用』（Review Focus #1）。"""
    r = client.get("/api/v1/users/me",
                   headers={"Authorization": f"Bearer {_token_for(disabled_user.id)}"})
    assert r.json()["code"] == 401
    assert "禁用" in r.json()["message"]


def test_auth_permissions_superadmin_returns_star(client):
    """/auth/permissions：超管（种子 admin）返回 ["*:*"]（4.3）。"""
    async def _admin_id() -> int:
        from sqlalchemy import select
        async with AsyncSessionLocal() as db:
            u = (await db.execute(
                select(User).where(User.is_superuser == True).limit(1)  # noqa: E712
            )).scalar_one()
            return u.id
    from src.infra.database import AsyncSessionLocal
    import asyncio
    admin_id = asyncio.run(_admin_id())
    r = client.get("/api/v1/auth/permissions",
                   headers={"Authorization": f"Bearer {_token_for(admin_id, 'admin')}"})
    assert r.json()["data"] == ["*:*"]


def test_auth_permissions_returns_role_codes(client):
    """/auth/permissions：非超管返回角色持有的权限码。"""
    import asyncio

    def setup() -> tuple[int, str, int, int]:
        suffix = uuid.uuid4().hex[:8]
        code = f"x{suffix}:list"

        async def _run():
            async with AsyncSessionLocal() as db:
                p = Permission(code=code, name="临时码")
                db.add(p)
                await db.flush()
                role = Role(code=f"r_{suffix}", name="临时角色", description="t")
                role.permissions = [p]
                db.add(role)
                await db.flush()
                u = _make_user(suffix, "x")
                u.roles = [role]
                db.add(u)
                await db.flush()
                await db.commit()
                return u.id, code, role.id, p.id

        return asyncio.run(_run())

    user_id, code, role_id, perm_id = setup()

    def cleanup():
        async def _run():
            async with AsyncSessionLocal() as db:
                loaded = await db.get(User, user_id)
                loaded.roles = []
                await db.delete(loaded)
                role_obj = await db.get(Role, role_id)
                role_obj.permissions = []
                await db.delete(role_obj)
                await db.delete(await db.get(Permission, perm_id))
                await db.flush()
                await db.commit()

        asyncio.run(_run())

    # 断言失败时也要清理，避免残留数据
    try:
        r = client.get("/api/v1/auth/permissions",
                       headers={"Authorization": f"Bearer {_token_for(user_id)}"})
        assert code in r.json()["data"]
    finally:
        cleanup()


def test_update_user_requires_user_update_code(client, plain_user):
    """PUT /users/{id} 无码 → code:403（Review Focus #3 语义）。"""
    r = client.put(f"/api/v1/users/{plain_user.id}", json={"email": "a@b.c"},
                   headers={"Authorization": f"Bearer {_token_for(plain_user.id)}"})
    assert r.json()["code"] == 403


def test_update_user_with_code_succeeds(client):
    """持 user:update 码可改 email。"""
    from sqlalchemy import select
    from src.infra.database import AsyncSessionLocal
    import asyncio

    async def _setup() -> tuple[int, int, list, bool]:
        sfx = uuid.uuid4().hex[:8]
        async with AsyncSessionLocal() as db:
            existed = (await db.execute(
                select(Permission).where(Permission.code == "user:update"))).scalar_one_or_none()
            created_perm = False
            if existed:
                p_id = existed.id
                p = existed
            else:
                p = Permission(code="user:update", name="修改用户")
                db.add(p)
                await db.flush()
                p_id = p.id
                created_perm = True
            role = Role(code=f"ru_{sfx}", name="持码角色", description="t")
            role.permissions = [p]
            db.add(role)
            await db.flush()
            u1 = _make_user(sfx, "w")   # 持码者
            u1.roles = [role]
            u2 = _make_user(sfx, "w2")  # 被改者
            db.add_all([u1, u2])
            await db.flush()
            await db.commit()
            return u1.id, u2.id, [role.id, p_id], created_perm

    w1, w2, ids, created_perm = asyncio.run(_setup())
    try:
        new_email = f"upd_{uuid.uuid4().hex[:6]}@t.com"
        r = client.put(f"/api/v1/users/{w2}", json={"email": new_email},
                       headers={"Authorization": f"Bearer {_token_for(w1)}"})
        assert r.json()["code"] == 200
        assert r.json()["data"]["email"] == new_email
    finally:
        async def _cleanup():
            from src.modules.role.model import Role as R2
            async with AsyncSessionLocal() as db:
                for uid in (w1, w2):
                    obj = await db.get(User, uid)
                    if obj:
                        obj.roles = []
                        await db.delete(obj)
                role_obj = await db.get(R2, ids[0])
                if role_obj:
                    role_obj.permissions = []
                    await db.delete(role_obj)
                # 仅清理自建权限，不动已存在的种子权限
                if created_perm:
                    pobj = await db.get(Permission, ids[1])
                    if pobj:
                        await db.delete(pobj)
                await db.flush()
                await db.commit()
        asyncio.run(_cleanup())
# ---------- Task 3：全模块路由门禁冒烟 ----------

def test_admin_token_passes_all_list_endpoints(client):
    """超管 token 遍历第六节全部 GET 端点：门禁不得返回 401/403（防挂码路径拼错）。

    详情类端点若数据缺失可能返回业务 404，属正常；断言只看权限通道。
    """
    import asyncio

    async def _admin_id() -> int:
        from sqlalchemy import select
        async with AsyncSessionLocal() as db:
            u = (await db.execute(
                select(User).where(User.is_superuser == True).limit(1)  # noqa: E712
            )).scalar_one()
            return u.id

    admin_id = asyncio.run(_admin_id())
    h = {"Authorization": f"Bearer {_token_for(admin_id, 'admin')}"}

    get_endpoints = [
        "/api/v1/users/search", "/api/v1/users", "/api/v1/users/me",
        "/api/v1/users/1", "/api/v1/users/1/roles",
        "/api/v1/roles/search", "/api/v1/roles/", "/api/v1/roles/1",
        "/api/v1/permissions/search", "/api/v1/permissions/", "/api/v1/permissions/1",
        "/api/v1/agents/", "/api/v1/agents/1", "/api/v1/agents/1/versions",
        "/api/v1/models/", "/api/v1/models/1",
        "/api/v1/providers/", "/api/v1/providers/1",
        "/api/v1/prompts/", "/api/v1/prompts/1", "/api/v1/prompts/1/versions",
        "/api/v1/knowledge-bases/", "/api/v1/knowledge-bases/1",
        "/api/v1/knowledge-bases/1/documents",
        "/api/v1/knowledge-bases/1/segments",
        "/api/v1/tools/", "/api/v1/tools/1",
    ]
    for url in get_endpoints:
        r = client.get(url, headers=h)
        assert r.status_code == 200, (url, r.status_code, r.text[:200])
        body = r.json()
        assert body.get("code") in (200, 404), (url, body)


def test_no_code_user_blocked_on_write_endpoints(client):
    """operator 语义用户（持 agent:* 通配）：agent 写操作放行、user 写操作 403。"""
    import asyncio

    def setup() -> tuple[int, int, int, int, bool]:
        sfx = uuid.uuid4().hex[:8]

        async def _run():
            async with AsyncSessionLocal() as db:
                existed = None
                from sqlalchemy import select
                obj = (await db.execute(
                    select(Permission).where(Permission.code == "agent:*")
                )).scalar_one_or_none()
                created = False
                if obj:
                    p_id = obj.id
                else:
                    obj = Permission(code="agent:*", name="agent通配（测试）")
                    db.add(obj)
                    await db.flush()
                    p_id = obj.id
                    created = True
                role = Role(code=f"op_{sfx}", name="操作员（测试）", description="t")
                role.permissions = [obj]
                db.add(role)
                await db.flush()
                u = _make_user(sfx, "op")
                u.roles = [role]
                db.add(u)
                await db.flush()
                await db.commit()
                return u.id, role.id, p_id, u.id, created

        return asyncio.run(_run())

    user_id, role_id, p_id, _, created = setup()
    try:
        h = {"Authorization": f"Bearer {_token_for(user_id)}"}
        # 持 agent:* → 模块通配命中 agent:list，GET /agents 放行
        r = client.get("/api/v1/agents/", headers=h)
        assert r.json()["code"] in (200, 404), r.json()
        # 不持 user:* → 写用户被 403 拦截
        r = client.post("/api/v1/users",
                        json={"username": "blocked_x", "email": "b@t.com",
                              "password": "123456"},
                        headers=h)
        assert r.json()["code"] == 403
        assert r.json()["message"] == "权限不足"
    finally:
        def cleanup():
            async def _run():
                async with AsyncSessionLocal() as db:
                    u = await db.get(User, user_id)
                    if u:
                        u.roles = []
                        await db.delete(u)
                    role_obj = await db.get(Role, role_id)
                    if role_obj:
                        role_obj.permissions = []
                        await db.delete(role_obj)
                    if created:
                        await db.delete(await db.get(Permission, p_id))
                    await db.flush()
                    await db.commit()
            asyncio.run(_run())
        cleanup()
# ---------- Task 6：PRD 八验收 2/3/4/5 条 ----------

def _role_user(suffix: str, perm_codes: list) -> tuple[int, list, bool]:
    """造一个持有指定权限码的用户，返回 (user_id, [role_id, perm_ids...], created_perms)。"""
    import asyncio

    async def _run() -> tuple[int, list, bool]:
        from sqlalchemy import select
        async with AsyncSessionLocal() as db:
            ids: list[int] = []
            created = False
            perms = []
            for c in perm_codes:
                obj = (await db.execute(select(Permission).where(Permission.code == c))).scalar_one_or_none()
                if obj:
                    perms.append(obj)
                else:
                    obj = Permission(code=c, name=f"临时{c}")
                    db.add(obj)
                    await db.flush()
                    perms.append(obj)
                    created = True
            role = Role(code=f"acc_{suffix}", name="验收角色", description="t")
            role.permissions = perms
            db.add(role)
            await db.flush()
            ids.append(role.id)
            ids.extend(p.id for p in perms)
            u = _make_user(suffix, "acc")
            u.roles = [role]
            db.add(u)
            await db.flush()
            await db.commit()
            return u.id, ids, created

    return asyncio.run(_run())


def _cleanup_acc(user_id: int, ids: list, created: bool) -> None:
    import asyncio

    async def _run():
        async with AsyncSessionLocal() as db:
            u = await db.get(User, user_id)
            if u:
                u.roles = []
                await db.delete(u)
            role_obj = await db.get(Role, ids[0])
            if role_obj:
                role_obj.permissions = []
                await db.delete(role_obj)
            if created:
                for pid in ids[1:]:
                    pobj = await db.get(Permission, pid)
                    if pobj:
                        await db.delete(pobj)
            await db.flush()
            await db.commit()

    asyncio.run(_run())


AGENT_BODY = {"name": "验收Agent", "description": "rbac 验收", "type": "conversation"}


def test_post_agents_no_code_403(client, plain_user):
    """八.2：无权限用户 POST /agents → code:403 文案『权限不足』。"""
    r = client.post("/api/v1/agents", json=AGENT_BODY,
                    headers={"Authorization": f"Bearer {_token_for(plain_user.id)}"})
    assert r.json()["code"] == 403
    assert r.json()["message"] == "权限不足"


def test_post_agents_module_wildcard_passes(client):
    """八.3：持 agent:* 模块通配码的用户 POST /agents → code:200。"""
    user_id, ids, created = _role_user(uuid.uuid4().hex[:8], ["agent:*"])
    try:
        r = client.post("/api/v1/agents", json=AGENT_BODY,
                        headers={"Authorization": f"Bearer {_token_for(user_id)}"})
        assert r.json()["code"] == 200
    finally:
        _cleanup_acc(user_id, ids, created)


def test_post_agents_star_code_non_superuser_passes(client):
    """八.4：持 *:* 码的非超管用户 POST /agents → code:200（D2 全量通配）。"""
    user_id, ids, created = _role_user(uuid.uuid4().hex[:8], ["*:*"])
    try:
        r = client.post("/api/v1/agents", json=AGENT_BODY,
                        headers={"Authorization": f"Bearer {_token_for(user_id)}"})
        assert r.json()["code"] == 200
        r2 = client.get("/api/v1/users", headers={"Authorization": f"Bearer {_token_for(user_id)}"})
        assert r2.json()["code"] == 200
    finally:
        _cleanup_acc(user_id, ids, created)


def test_permission_change_takes_effect_immediately(client, plain_user):
    """八.5：授权变更后即时生效（V2 无缓存）——先 403，挂角色后 200，摘除后立即回 403。"""
    import asyncio
    sfx = uuid.uuid4().hex[:8]

    def grant() -> int:
        """给 plain_user 挂一个持 agent:* 通配码的新角色（覆盖 agent:list）。"""
        async def _run() -> int:
            async with AsyncSessionLocal() as db:
                p = (await db.execute(
                    __import__("sqlalchemy").select(Permission).where(Permission.code == "agent:*")
                )).scalar_one_or_none()
                if p is None:
                    p = Permission(code="agent:*", name="agent通配（验收临时）")
                    db.add(p)
                    await db.flush()
                role = Role(code=f"imm_{sfx}", name="即时角色", description="t")
                role.permissions = [p]
                db.add(role)
                await db.flush()
                u = await db.get(User, plain_user.id)
                u.roles.append(role)
                await db.flush()
                await db.commit()
                return role.id

        return asyncio.run(_run())

    def revoke(role_id: int) -> None:
        async def _run():
            async with AsyncSessionLocal() as db:
                u = await db.get(User, plain_user.id)
                u.roles = [r for r in u.roles if r.id != role_id]
                role_obj = await db.get(Role, role_id)
                role_obj.permissions = []
                await db.delete(role_obj)
                await db.flush()
                await db.commit()

        asyncio.run(_run())

    h = {"Authorization": f"Bearer {_token_for(plain_user.id)}"}
    assert client.get("/api/v1/agents/", headers=h).json()["code"] == 403
    rid = grant()
    assert client.get("/api/v1/agents/", headers=h).json()["code"] == 200
    revoke(rid)
    assert client.get("/api/v1/agents/", headers=h).json()["code"] == 403
def test_agent_rollback_requires_manage_code(client, plain_user):
    """终审修复回归：POST /agents/{id}/rollback 必须挂 agent:manage（此前漏挂）。"""
    r = client.post("/api/v1/agents/1/rollback", json={"version_id": 1},
                    headers={"Authorization": f"Bearer {_token_for(plain_user.id)}"})
    assert r.json()["code"] == 403
    assert r.json()["message"] == "权限不足"
