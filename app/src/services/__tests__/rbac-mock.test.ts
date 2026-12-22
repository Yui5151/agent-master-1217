import { describe, it, expect, beforeEach } from 'vitest'
import { rbacMockStore, resolvePermissionCodes } from '@/services/mock/rbac'
import type { RbacUser, RbacRole, RbacPermission } from '@/services/types/rbac'

beforeEach(() => rbacMockStore.reset())

describe('resolvePermissionCodes — 有效权限码解析（镜像后端 effective_permission_codes + D3）', () => {
  const perms: RbacPermission[] = [
    { id: 1, code: 'agent:list', name: 'a', description: null },
    { id: 2, code: 'agent:manage', name: 'b', description: null },
    { id: 3, code: 'user:list', name: 'c', description: null },
  ]
  const roles: RbacRole[] = [
    { id: 10, code: 'r1', name: 'R1', description: null, permission_ids: [1, 2] },
    { id: 11, code: 'r2', name: 'R2', description: null, permission_ids: [3] },
  ]

  it('多角色取并集', () => {
    const user: RbacUser = { id: 1, username: 'u', email: 'e', is_active: true, is_superuser: false, role_ids: [10, 11] }
    expect(resolvePermissionCodes(user, roles, perms)).toEqual(['agent:list', 'agent:manage', 'user:list'])
  })

  it('超管返回 [*:*]（不查角色）', () => {
    const user: RbacUser = { id: 2, username: 's', email: 'e', is_active: true, is_superuser: true, role_ids: [] }
    expect(resolvePermissionCodes(user, roles, perms)).toEqual(['*:*'])
  })

  it('无角色用户返回空', () => {
    const user: RbacUser = { id: 3, username: 'n', email: 'e', is_active: true, is_superuser: false, role_ids: [] }
    expect(resolvePermissionCodes(user, roles, perms)).toEqual([])
  })

  it('null 用户返回空', () => {
    expect(resolvePermissionCodes(null, roles, perms)).toEqual([])
  })
})

describe('rbacMockStore — 内置三角色权限矩阵（与 init_data.py 一致）', () => {
  it('admin 为超管，解析为 [*:*]', () => {
    rbacMockStore.setCurrentUser('admin')
    expect(rbacMockStore.currentPermissionCodes()).toEqual(['*:*'])
  })

  it('viewer 持 9 个只读码，不含任何 :manage', () => {
    rbacMockStore.setCurrentUser('viewer')
    const codes = rbacMockStore.currentPermissionCodes()
    expect(codes).toContain('user:list')
    expect(codes).toContain('knowledge:list')
    expect(codes).not.toContain('agent:manage')
    expect(codes).not.toContain('knowledge:manage')
    expect(codes).toHaveLength(9)
  })

  it('operator 持业务模块 list/manage，不含 user/role/permission 管理', () => {
    rbacMockStore.setCurrentUser('operator')
    const codes = rbacMockStore.currentPermissionCodes()
    expect(codes).toContain('agent:manage')
    expect(codes).toContain('knowledge:manage')
    expect(codes).not.toContain('user:list')
    expect(codes).not.toContain('permission:list')
  })
})

describe('rbacMockStore — 用户 / 角色 / 权限 CRUD 行为', () => {
  it('创建用户并分页查询', async () => {
    const created = await rbacMockStore.createUser({ username: 'newbie', email: 'n@b.com', password: 'x' })
    const page = await rbacMockStore.getUsers({ page: 1, page_size: 50 })
    expect(page.items.map(u => u.username)).toContain('newbie')
    expect(created.is_active).toBe(true)
  })

  it('创建重复用户名抛错', async () => {
    await expect(rbacMockStore.createUser({ username: 'admin', email: 'x@x.com' })).rejects.toThrow('用户名已存在')
  })

  it('为用户分配角色后，其有效权限即时变化', async () => {
    // zhangsan 初始持 viewer 角色
    const zhangsan = rbacMockStore.users.find(u => u.username === 'zhangsan')!
    rbacMockStore.currentUserId = zhangsan.id
    expect(rbacMockStore.currentPermissionCodes()).not.toContain('agent:manage')
    // 分配 operator 角色（id=2）
    await rbacMockStore.assignUserRoles(zhangsan.id, [2])
    expect(rbacMockStore.currentPermissionCodes()).toContain('agent:manage')
  })

  it('内置角色不可删除，自定义角色可删除并级联清理用户引用', async () => {
    await expect(rbacMockStore.deleteRole(1)).rejects.toThrow('内置角色不可删除')
    const custom = await rbacMockStore.createRole({ code: 'auditor', name: '审计' })
    await rbacMockStore.assignUserRoles(2, [custom.id])
    await rbacMockStore.deleteRole(custom.id)
    expect(rbacMockStore.users.find(u => u.id === 2)!.role_ids).not.toContain(custom.id)
  })

  it('全量虚拟码不可删除；自定义权限可删除并级联从角色移除', async () => {
    const star = rbacMockStore.permissions.find(p => p.code === '*:*')!
    await expect(rbacMockStore.deletePermission(star.id)).rejects.toThrow('全量虚拟码不可删除')
    const perm = await rbacMockStore.createPermission({ code: 'report:list', name: '报表' })
    await rbacMockStore.assignRolePermissions(2, [perm.id])
    await rbacMockStore.deletePermission(perm.id)
    expect(rbacMockStore.roles.find(r => r.id === 2)!.permission_ids).not.toContain(perm.id)
  })

  it('权限项分页搜索按编码/名称过滤', async () => {
    const res = await rbacMockStore.getPermissionsPaged({ keyword: 'agent', page: 1, page_size: 50 })
    expect(res.items.length).toBeGreaterThan(0)
    expect(res.items.every(p => p.code.includes('agent') || p.name.toLowerCase().includes('agent') || p.name.includes('Agent'))).toBe(true)
  })
})
