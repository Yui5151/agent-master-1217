import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { PermGate } from '@/components/PermGate'
import RequirePermission from '@/components/RouteGuard'
import { setPermissionCodes, resetPermissions } from '@/services/permission'
import { rbacMockStore } from '@/services/mock/rbac'

beforeEach(() => {
  cleanup()
  resetPermissions()
  rbacMockStore.reset()
})

describe('PermGate — 组件级权限门（无权限隐藏，不置灰）', () => {
  const Secret = () => <div>SECRET-BUTTON</div>

  it('未持所需权限码 → 渲染为空', () => {
    setPermissionCodes(['user:list'])
    render(<PermGate code="agent:manage"><Secret /></PermGate>)
    expect(screen.queryByText('SECRET-BUTTON')).toBeNull()
  })

  it('持精确码 → 渲染子节点', () => {
    setPermissionCodes(['agent:manage'])
    render(<PermGate code="agent:manage"><Secret /></PermGate>)
    expect(screen.getByText('SECRET-BUTTON')).toBeTruthy()
  })

  it('持模块通配 agent:* → 命中 agent:manage', () => {
    setPermissionCodes(['agent:*'])
    render(<PermGate code="agent:manage"><Secret /></PermGate>)
    expect(screen.getByText('SECRET-BUTTON')).toBeTruthy()
  })

  it('持全量通配 *:* → 命中任意码', () => {
    setPermissionCodes(['*:*'])
    render(<PermGate code="user:delete"><Secret /></PermGate>)
    expect(screen.getByText('SECRET-BUTTON')).toBeTruthy()
  })

  it('持 agent:list 但要求 agent:manage（同模块不同操作）→ 隐藏', () => {
    setPermissionCodes(['agent:list'])
    render(<PermGate code="agent:manage"><Secret /></PermGate>)
    expect(screen.queryByText('SECRET-BUTTON')).toBeNull()
  })
})

describe('RequirePermission（路由级门禁）— 直接访问受保护路由', () => {
  const wrap = (code: string) => (
    <MemoryRouter>
      <RequirePermission code={code}><div>PAGE-CONTENT</div></RequirePermission>
    </MemoryRouter>
  )

  it('超管（*:*）访问 → 放行', async () => {
    rbacMockStore.setCurrentUser('admin')
    render(wrap('user:list'))
    expect(await screen.findByText('PAGE-CONTENT')).toBeTruthy()
  })

  it('viewer 访问其可见的 user:list → 放行', async () => {
    rbacMockStore.setCurrentUser('viewer')
    render(wrap('user:list'))
    expect(await screen.findByText('PAGE-CONTENT')).toBeTruthy()
  })

  it('viewer 访问 user:create（未持）→ 渲染 403 而非页面', async () => {
    rbacMockStore.setCurrentUser('viewer')
    render(wrap('user:create'))
    expect(await screen.findByText('无访问权限')).toBeTruthy()
    expect(screen.queryByText('PAGE-CONTENT')).toBeNull()
  })

  it('operator 访问 user:list（系统管理不可见）→ 渲染 403', async () => {
    rbacMockStore.setCurrentUser('operator')
    render(wrap('user:list'))
    expect(await screen.findByText('无访问权限')).toBeTruthy()
  })

  it('403 页面提供「返回工作台」入口', async () => {
    rbacMockStore.setCurrentUser('operator')
    render(wrap('permission:list'))
    expect(await screen.findByText('返回工作台')).toBeTruthy()
  })
})
