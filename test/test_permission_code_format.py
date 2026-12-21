"""权限码格式：创建权限时，code 必须符合「模块:操作」格式。

权限门禁按「冒号前的部分是模块名」解析权限码，用于匹配模块通配码（如 agent:*）。
格式不规范的权限码无法被通配码命中，会造成已授权却被拒绝的问题。
"""

import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete

from src.infra.database import AsyncSessionLocal
from src.main import app
from src.modules.permission.model import Permission
from src.utils.jwt_utils import encode_jwt

INVALID_CODES = [
    "userlist",         # 缺少冒号
    "user:",            # 缺少操作名
    ":list",            # 缺少模块名
    "user:list:extra",  # 多于一个冒号
    "user:l st",        # 含空格
    " user:list",       # 含首尾空格
    ":",
    "用户:查看",         # 只允许英文字母、数字、下划线
    "user",             # 只有模块名，没有通配符
]


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="module")
def admin_token() -> str:
    import asyncio

    from sqlalchemy import select

    from src.modules.user.model import User

    async def _superadmin_id() -> int:
        async with AsyncSessionLocal() as db:
            return (await db.execute(
                select(User.id).where(User.is_superuser.is_(True)).limit(1)  # noqa: E712
            )).scalar_one()

    return encode_jwt({"sub": str(asyncio.run(_superadmin_id())), "username": "admin"})


@pytest.mark.parametrize("code", INVALID_CODES)
def test_create_permission_rejects_malformed_code(client, admin_token, code):
    response = client.post(
        "/api/v1/permissions",
        json={"code": code, "name": "格式测试"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert response.json()["code"] == 30002, response.json()
    assert "格式" in response.json()["message"]


def test_create_permission_accepts_valid_code(client, admin_token):
    suffix = uuid.uuid4().hex[:8]
    code = f"fmt{suffix}:list"
    try:
        response = client.post(
            "/api/v1/permissions",
            json={"code": code, "name": "格式测试"},
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert response.json()["code"] == 200, response.json()
        assert response.json()["data"]["code"] == code
    finally:
        import asyncio

        async def _cleanup():
            async with AsyncSessionLocal() as db:
                await db.execute(delete(Permission).where(Permission.code == code))
                await db.commit()

        asyncio.run(_cleanup())


@pytest.mark.parametrize("code", ["*:*", "agent:*", "role:assign", "x1:y2"])
def test_wildcard_and_regular_codes_are_valid(client, admin_token, code):
    """合法格式但不落库：通过服务层校验后因权限码已存在或校验通过即可。"""
    from src.modules.permission.schema import PermissionCreate

    schema = PermissionCreate(code=code, name="名称")
    assert schema.code == code
