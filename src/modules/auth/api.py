from src.modules.captcha.api import get_captcha_service
from src.modules.captcha.service import CaptchaService
from src.modules.auth.service import AuthService
from src.infra.redis_cache import get_redis_client
from redis.asyncio.client import Redis
from src.infra.database import get_db
from sqlalchemy.ext.asyncio import AsyncSession
from fastapi import APIRouter, Depends
from src.modules.auth.schema import LoginRequest, TokenResponse
from src.core.base_schema import ResponseSchema
from src.core.deps import get_current_user
from src.modules.permission.guard import effective_permission_codes



router = APIRouter(prefix="/auth", tags=["Auth"])

# 依赖注入 AuthService
def get_auth_service(db: AsyncSession = Depends(get_db),
        redis: Redis = Depends(get_redis_client)) -> AuthService:
    return AuthService(db,redis)

@router.post("/login", response_model=ResponseSchema[TokenResponse], summary="用户登录")
async def login(
    data: LoginRequest,
    svc: AuthService = Depends(get_auth_service),
):
    resp =  await svc.login(data)
    return ResponseSchema(data=resp)


# GET /api/v1/auth/permissions  当前登录用户的有效权限码（PRD V2 4.3）
# 仅需登录；超管返回 ["*:*"]（虚拟全量码，不要求数据库存在该权限行）
@router.get("/permissions", response_model=ResponseSchema[list[str]], summary="查询当前用户有效权限")
async def my_permissions(
    user = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if user.is_superuser:
        return ResponseSchema(data=["*:*"])
    codes = await effective_permission_codes(user, db)
    return ResponseSchema(data=sorted(codes))

