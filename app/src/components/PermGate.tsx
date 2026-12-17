import type { ReactNode } from 'react'
import { matchPermission, usePermissions } from '@/services/permission'

interface PermGateProps {
  code: string
  children: ReactNode
}

/**
 * 权限门（PRD V2 D5：无权限时隐藏，不置灰）。
 * 加载前 fail-closed 隐藏；权限加载完成后自动重渲染。
 */
export function PermGate({ code, children }: PermGateProps) {
  const owned = usePermissions()
  if (!matchPermission(owned, code)) return null
  return <>{children}</>
}
