// RBAC 服务门面：按 USE_MOCK 切换「后端真实接口」与「内存 mock」，
// 对外统一暴露 Rbac* 类型（见 types/rbac.ts），页面不关心数据来源。
//
// 真实模式映射到 apiSystemService（/users /roles /permissions）；
// mock 模式委托 rbacMockStore（可在无后端时完整演示授权闭环）。
import { USE_MOCK } from './config'
import { apiSystemService } from './api/system'
import type { BackendUser, BackendRole, BackendPermission } from './api/system'
import { rbacMockStore } from './mock/rbac'
import type { RbacUser, RbacRole, RbacPermission, RbacPage } from './types/rbac'

// ---- 真实后端返回 → 统一 Rbac* 映射 ----
function mapUser(u: BackendUser | (BackendUser & { roles?: BackendRole[] })): RbacUser {
  const roles = (u as { roles?: BackendRole[] }).roles
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    is_active: u.is_active,
    is_superuser: false,
    role_ids: roles ? roles.map((r) => r.id) : [],
  }
}
function mapRole(r: BackendRole): RbacRole {
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    description: r.description,
    permission_ids: r.permissions.map((p) => p.id),
  }
}
function mapPermission(p: BackendPermission): RbacPermission {
  return { id: p.id, code: p.code, name: p.name, description: p.description }
}

interface PageParams { page?: number; page_size?: number; keyword?: string }

const realRbacService = {
  async getUsers(p?: PageParams): Promise<RbacPage<RbacUser>> {
    const res = await apiSystemService.getUsers(p)
    return { items: res.items.map(mapUser), total: res.total, page: res.page, page_size: res.page_size }
  },
  async createUser(data: { username: string; email: string; password?: string }): Promise<RbacUser> {
    return mapUser(await apiSystemService.createUser({ username: data.username, email: data.email, password: data.password ?? '' }))
  },
  async getUser(id: number): Promise<RbacUser> {
    return mapUser(await apiSystemService.getUser(id))
  },
  async deleteUser(id: number): Promise<void> {
    return apiSystemService.deleteUser(id)
  },
  async assignUserRoles(userId: number, roleIds: number[]): Promise<RbacUser> {
    return mapUser(await apiSystemService.assignUserRoles(userId, roleIds))
  },

  async getRoles(): Promise<RbacRole[]> {
    return (await apiSystemService.getRoles()).map(mapRole)
  },
  async getRolesPaged(p?: PageParams): Promise<RbacPage<RbacRole>> {
    const res = await apiSystemService.searchRoles(p)
    return { items: res.items.map(mapRole), total: res.total, page: res.page, page_size: res.page_size }
  },
  async createRole(data: { code: string; name: string; description?: string }): Promise<RbacRole> {
    return mapRole(await apiSystemService.createRole(data))
  },
  async updateRole(id: number, data: { name?: string; description?: string }): Promise<RbacRole> {
    return mapRole(await apiSystemService.updateRole(id, data))
  },
  async deleteRole(id: number): Promise<void> {
    return apiSystemService.deleteRole(id)
  },
  async assignRolePermissions(roleId: number, permissionIds: number[]): Promise<RbacRole> {
    return mapRole(await apiSystemService.assignRolePermissions(roleId, permissionIds))
  },

  async getPermissions(): Promise<RbacPermission[]> {
    return (await apiSystemService.getPermissions()).map(mapPermission)
  },
  async getPermissionsPaged(p?: PageParams): Promise<RbacPage<RbacPermission>> {
    const res = await apiSystemService.searchPermissions(p)
    return { items: res.items.map(mapPermission), total: res.total, page: res.page, page_size: res.page_size }
  },
  async createPermission(data: { code: string; name: string; description?: string }): Promise<RbacPermission> {
    return mapPermission(await apiSystemService.createPermission(data))
  },
  async updatePermission(id: number, data: { name?: string; description?: string }): Promise<RbacPermission> {
    return mapPermission(await apiSystemService.updatePermission(id, data))
  },
  async deletePermission(id: number): Promise<void> {
    return apiSystemService.deletePermission(id)
  },
}

export const rbacService = USE_MOCK ? rbacMockStore : realRbacService
