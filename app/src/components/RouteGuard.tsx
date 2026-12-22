import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ShieldX, ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { matchPermission, usePermissionState, loadPermissions } from '@/services/permission'

interface RequirePermissionProps {
  /** 访问该路由所需权限码，如 'user:list' */
  code: string
  children: ReactNode
}

/** 内联 403 页面：已登录但无该路由权限（不放行、不跳登录） */
export function Forbidden({ code }: { code?: string }) {
  return (
    <div className="flex min-h-[70vh] items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col items-center gap-4 pt-8 pb-8 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-50">
            <ShieldX className="h-8 w-8 text-amber-600" />
          </div>
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-gray-900">无访问权限</h2>
            <p className="text-sm text-muted-foreground">
              你当前的角色没有访问该页面的权限，如需访问请联系管理员为你开通。
            </p>
            {code && <p className="text-xs text-gray-400">所需权限：{code}</p>}
          </div>
          <Button asChild variant="outline" className="mt-2">
            <Link to="/">
              <ArrowLeft className="mr-2 h-4 w-4" />返回工作台
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}

/**
 * 路由级授权门（PRD V2 D5 配套）：直接输入 URL 也必须校验权限。
 * - 权限未加载：先拉取，期间显示加载态（避免把「还没拉到」误判成「无权限」）；
 * - 已加载且命中 D2 规则：放行；
 * - 已加载但未命中：渲染内联 403（不放行、不跳登录）。
 */
export default function RequirePermission({ code, children }: RequirePermissionProps) {
  const { codes: owned, loaded } = usePermissionState()

  // 权限未加载则触发拉取；加载完成后由 usePermissionState 触发重渲染（本组件无需自持 state）
  useEffect(() => {
    if (!loaded) void loadPermissions()
  }, [loaded])

  if (!loaded) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center p-6 text-sm text-muted-foreground">
        正在校验访问权限...
      </div>
    )
  }

  if (!matchPermission(owned, code)) return <Forbidden code={code} />
  return <>{children}</>
}
