"""RBAC 权限门禁（PRD V2 4.1）。

提供：
- permission_granted(owned, code)：D2 三规则的唯一实现点（精确 / 模块通配 / *:* 全量）
- effective_permission_codes(user, db)：用户全部角色权限码并集
- require_permission(code)：FastAPI 依赖工厂，未登录 401、无权限 403、超管绕过
- is_valid_permission_code(code)：权限码格式是否规范（模块:操作 / 模块:* / *:*）
"""
import re

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.deps import get_current_user
from src.core.exceptions import BizException
from src.infra.database import get_db
from src.modules.user.model import User

# 全量通配权限码（虚拟码：超管 /auth/permissions 返回它；也可授给管理型角色）
STAR = "*:*"

# 权限码格式：模块名和操作名由字母、数字、下划线组成；操作名可以是 * 表示模块通配
_PERMISSION_CODE = re.compile(r"^(?:[A-Za-z0-9_]+:(?:[A-Za-z0-9_]+|\*)|\*:\*)$")


def is_valid_permission_code(code: str) -> bool:
    """权限码是否符合「模块:操作」格式。

    通配匹配以冒号前的部分作为模块名，格式不规范的权限码无法被通配码命中。
    """
    return bool(_PERMISSION_CODE.match(code))


def permission_granted(owned: set[str], code: str) -> bool:
    """D2 匹配规则：精确码 / 模块通配 `module:*` / 全量通配 `*:*`，三者任一命中即放行。"""
    if code in owned or STAR in owned:
        return True
    module = code.split(":")[0]
    return f"{module}:*" in owned


async def effective_permission_codes(user: User, db: AsyncSession) -> set[str]:
    """展开用户全部角色持有的权限码（selectin 已立即加载，无额外查询）。"""
    codes: set[str] = set()
    for role in user.roles:
        for perm in role.permissions:
            codes.add(perm.code)
    return codes


def require_permission(code: str):
    """返回 FastAPI 依赖：校验当前用户是否持有权限码 code。

    规则（PRD 4.1）：
    1. 未登录 / token 失效 → BizException(401)（由 get_current_user 抛出）
    2. is_superuser → 放行
    3. permission_granted(effective_permission_codes(user), code) → 放行
    4. 否则 → BizException(403, "权限不足")
    """

    async def checker(user: User = Depends(get_current_user),
                      db: AsyncSession = Depends(get_db)):
        if user.is_superuser:
            return user
        owned = await effective_permission_codes(user, db)
        if permission_granted(owned, code):
            return user
        raise BizException(code=403, message="权限不足")

    return checker
