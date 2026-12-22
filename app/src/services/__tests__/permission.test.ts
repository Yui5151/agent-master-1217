import { describe, it, expect, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import {
  matchPermission,
  hasPermission,
  loadPermissions,
  resetPermissions,
  setPermissionCodes,
  isPermissionLoaded,
  usePermissions,
} from '@/services/permission'
import { rbacMockStore } from '@/services/mock/rbac'

describe('matchPermission — D2 三规则（与后端 guard.permission_granted 一致）', () => {
  it('精确码命中', () => {
    expect(matchPermission(['user:list'], 'user:list')).toBe(true)
  })

  it('模块通配 agent:* 命中 agent 模块任意操作', () => {
    expect(matchPermission(['agent:*'], 'agent:manage')).toBe(true)
    expect(matchPermission(['agent:*'], 'agent:list')).toBe(true)
  })

  it('全量通配 *:* 命中任意码', () => {
    expect(matchPermission(['*:*'], 'anything:go')).toBe(true)
  })

  it('同模块不同操作互不包含（agent:manage 不满足 agent:list）', () => {
    expect(matchPermission(['agent:manage'], 'agent:list')).toBe(false)
    expect(matchPermission(['agent:list'], 'agent:manage')).toBe(false)
  })

  it('无交集时拒绝', () => {
    expect(matchPermission(['agent:list'], 'user:delete')).toBe(false)
    expect(matchPermission([], 'user:list')).toBe(false)
  })
})

describe('菜单/按钮显隐判定（复用 matchPermission 的过滤逻辑）', () => {
  const viewer = ['user:list', 'role:list', 'permission:list', 'agent:list', 'model:list', 'provider:list', 'prompt:list', 'knowledge:list', 'tool:list']
  const operator = ['agent:list', 'agent:manage', 'model:list', 'provider:list', 'prompt:list', 'knowledge:list', 'knowledge:manage', 'tool:list', 'tool:manage']

  it('viewer：可见各列表菜单，但写操作按钮（:manage）全部隐藏', () => {
    expect(matchPermission(viewer, 'agent:list')).toBe(true) // 菜单可见
    expect(matchPermission(viewer, 'agent:manage')).toBe(false) // 新建按钮隐藏
    expect(matchPermission(viewer, 'knowledge:manage')).toBe(false) // 检索测试按钮隐藏
  })

  it('operator：业务模块全功能，但系统管理（user/role/permission）不可见', () => {
    expect(matchPermission(operator, 'agent:manage')).toBe(true)
    expect(matchPermission(operator, 'knowledge:manage')).toBe(true)
    expect(matchPermission(operator, 'user:list')).toBe(false) // 用户管理菜单隐藏
    expect(matchPermission(operator, 'role:list')).toBe(false)
  })

  it('超管 *:*：全部可见', () => {
    expect(matchPermission(['*:*'], 'user:delete')).toBe(true)
    expect(matchPermission(['*:*'], 'permission:manage')).toBe(true)
  })
})

describe('loadPermissions / hasPermission / usePermissions（mock 模式按登录用户解析）', () => {
  beforeEach(() => {
    rbacMockStore.reset()
    resetPermissions()
  })

  it('未加载时 fail-closed：hasPermission 返回 false', () => {
    expect(isPermissionLoaded()).toBe(false)
    expect(hasPermission('user:list')).toBe(false)
  })

  it('viewer 登录后加载：持 user:list，不持 user:create', async () => {
    rbacMockStore.setCurrentUser('viewer')
    await loadPermissions()
    expect(isPermissionLoaded()).toBe(true)
    expect(hasPermission('user:list')).toBe(true)
    expect(hasPermission('user:create')).toBe(false)
  })

  it('超管登录后加载：任意权限皆为 true（*:*）', async () => {
    rbacMockStore.setCurrentUser('admin')
    await loadPermissions()
    expect(hasPermission('user:delete')).toBe(true)
    expect(hasPermission('permission:manage')).toBe(true)
  })

  it('resetPermissions 后回到 fail-closed', async () => {
    rbacMockStore.setCurrentUser('admin')
    await loadPermissions()
    expect(hasPermission('user:list')).toBe(true)
    resetPermissions()
    expect(isPermissionLoaded()).toBe(false)
    expect(hasPermission('user:list')).toBe(false)
  })
})

describe('usePermissions — 订阅 store，权限变化后自动重渲染', () => {
  beforeEach(() => {
    rbacMockStore.reset()
    resetPermissions()
  })

  it('初始为空，setPermissionCodes 后 hook 返回新权限集', () => {
    const { result } = renderHook(() => usePermissions())
    expect(result.current).toEqual([])
    act(() => setPermissionCodes(['agent:list']))
    expect(result.current).toEqual(['agent:list'])
  })
})
