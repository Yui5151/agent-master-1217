// RBAC 演示数据的内存实现（mock 模式专用）。
// 数据结构镜像后端 init_data.py（24 个权限码 + admin/operator/viewer 三角色矩阵），
// 用于在没有后端时真实演示「登录 → 拉取权限码 → 菜单/按钮/路由按权限显隐」的授权闭环。
// 注意：不使用既有 data/system.ts（其权限码为旧口径），避免污染无关模块的类型基线。
import type { RbacUser, RbacRole, RbacPermission, RbacPage } from '../types/rbac'

const STAR = '*:*'

// ---- 权限码种子（PRD V2 §5.1，共 24 行）----
interface PermSeed { code: string; name: string; description: string }
const PERM_SEEDS: PermSeed[] = [
  { code: 'user:list', name: '用户列表', description: '查看用户列表与详情' },
  { code: 'user:create', name: '用户创建', description: '创建用户账号' },
  { code: 'user:update', name: '用户编辑', description: '编辑用户资料' },
  { code: 'user:delete', name: '用户删除', description: '删除用户账号' },
  { code: 'role:list', name: '角色列表', description: '查看角色列表与详情' },
  { code: 'role:create', name: '角色创建', description: '创建角色' },
  { code: 'role:update', name: '角色编辑', description: '编辑角色' },
  { code: 'role:delete', name: '角色删除', description: '删除角色' },
  { code: 'role:assign', name: '角色授权', description: '为角色分配权限、为用户分配角色' },
  { code: 'permission:list', name: '权限列表', description: '查看权限项' },
  { code: 'permission:manage', name: '权限管理', description: '创建 / 编辑 / 删除权限项' },
  { code: 'agent:list', name: 'Agent查看', description: '查看 Agent 列表与详情' },
  { code: 'agent:manage', name: 'Agent管理', description: '创建 / 编辑 / 删除 / 发布 Agent' },
  { code: 'model:list', name: '模型查看', description: '查看模型列表' },
  { code: 'model:manage', name: '模型管理', description: '创建 / 编辑 / 删除模型' },
  { code: 'provider:list', name: '供应商查看', description: '查看供应商列表' },
  { code: 'provider:manage', name: '供应商管理', description: '创建 / 编辑 / 删除供应商' },
  { code: 'prompt:list', name: 'Prompt查看', description: '查看 Prompt 列表' },
  { code: 'prompt:manage', name: 'Prompt管理', description: '创建 / 编辑 / 删除 Prompt' },
  { code: 'knowledge:list', name: '知识库查看', description: '查看知识库' },
  { code: 'knowledge:manage', name: '知识库管理', description: '创建 / 编辑 / 删除知识库、检索测试' },
  { code: 'tool:list', name: '工具查看', description: '查看工具列表' },
  { code: 'tool:manage', name: '工具管理', description: '创建 / 编辑 / 删除工具、测试' },
  { code: STAR, name: '全量权限', description: '命中所有权限码（超管虚拟码）' },
]

// ---- 角色矩阵（与 init_data.py:ROLE_PERM_MATRIX 一致）----
const VIEWER_CODES = [
  'user:list', 'role:list', 'permission:list', 'agent:list', 'model:list',
  'provider:list', 'prompt:list', 'knowledge:list', 'tool:list',
]
const OPERATOR_CODES = [
  'agent:list', 'agent:manage', 'model:list', 'provider:list', 'prompt:list',
  'knowledge:list', 'knowledge:manage', 'tool:list', 'tool:manage',
]

// ---- 构造初始内存数据 ----
function buildPermissions(): RbacPermission[] {
  return PERM_SEEDS.map((p, i) => ({ id: i + 1, code: p.code, name: p.name, description: p.description }))
}

function buildRoles(perms: RbacPermission[]): RbacRole[] {
  const idOf = (code: string) => perms.find((p) => p.code === code)!.id
  const ids = (codes: string[]) => codes.map(idOf)
  return [
    { id: 1, code: 'admin', name: '系统管理员', description: '拥有全部权限', permission_ids: [idOf(STAR)] },
    { id: 2, code: 'operator', name: '运营人员', description: '管理 Agent / 知识库 / 工具等业务模块', permission_ids: ids(OPERATOR_CODES) },
    { id: 3, code: 'viewer', name: '只读访客', description: '仅可查看各模块列表', permission_ids: ids(VIEWER_CODES) },
  ]
}

function buildUsers(): RbacUser[] {
  return [
    { id: 1, username: 'admin', email: 'admin@example.com', is_active: true, is_superuser: true, role_ids: [1] },
    { id: 2, username: 'operator', email: 'operator@example.com', is_active: true, is_superuser: false, role_ids: [2] },
    { id: 3, username: 'viewer', email: 'viewer@example.com', is_active: true, is_superuser: false, role_ids: [3] },
    { id: 4, username: 'zhangsan', email: 'zhangsan@example.com', is_active: false, is_superuser: false, role_ids: [3] },
  ]
}

// ---- 纯函数：由用户解析有效权限码（镜像后端 effective_permission_codes + D3 超管绕过）----
export function resolvePermissionCodes(
  user: RbacUser | null | undefined,
  roles: RbacRole[],
  permissions: RbacPermission[],
): string[] {
  if (!user) return []
  if (user.is_superuser) return [STAR]
  const codeById = new Map(permissions.map((p) => [p.id, p.code]))
  const codes = new Set<string>()
  for (const role of roles) {
    if (!user.role_ids.includes(role.id)) continue
    for (const pid of role.permission_ids) {
      const code = codeById.get(pid)
      if (code) codes.add(code)
    }
  }
  return Array.from(codes).sort()
}

const delay = (ms = 150) => new Promise((r) => setTimeout(r, ms))
const norm = (s: string) => s.trim().toLowerCase()

// 持久化当前登录用户 id：mock 模式下登录态需跨页面刷新保持（真实后端由 token 承载）
const STORAGE_KEY = 'rbac_mock_uid'
function readStoredUid(): number | null {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
    return raw ? Number(raw) : null
  } catch { return null }
}
function writeStoredUid(id: number | null): void {
  try {
    if (typeof localStorage === 'undefined') return
    if (id == null) localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, String(id))
  } catch { /* ignore */ }
}

class RbacMockStore {
  users: RbacUser[]
  roles: RbacRole[]
  permissions: RbacPermission[]
  /** 当前登录用户 id（mock 登录时设置；默认超管，便于直接进入后台观察） */
  currentUserId: number | null = readStoredUid() ?? 1
  private nextUserId = 100
  private nextRoleId = 100
  private nextPermId = 100

  constructor() {
    this.permissions = buildPermissions()
    this.roles = buildRoles(this.permissions)
    this.users = buildUsers()
  }

  // ---------- 登录态 ----------
  getCurrentUser(): RbacUser | null {
    return this.users.find((u) => u.id === this.currentUserId) ?? null
  }
  setCurrentUser(username: string): RbacUser | null {
    const u = this.users.find((x) => x.username === username) ?? null
    this.currentUserId = u ? u.id : null
    writeStoredUid(this.currentUserId)
    return u
  }
  /** 退出登录：清空当前用户与持久化记录 */
  logout(): void {
    this.currentUserId = null
    writeStoredUid(null)
  }
  currentPermissionCodes(): string[] {
    return resolvePermissionCodes(this.getCurrentUser(), this.roles, this.permissions)
  }

  // ---------- 用户 ----------
  async getUsers(params?: { page?: number; page_size?: number; keyword?: string }): Promise<RbacPage<RbacUser>> {
    await delay()
    const kw = norm(params?.keyword ?? '')
    let list = [...this.users]
    if (kw) list = list.filter((u) => norm(u.username).includes(kw) || norm(u.email).includes(kw))
    const page = params?.page ?? 1
    const pageSize = params?.page_size ?? 10
    const start = (page - 1) * pageSize
    return { items: list.slice(start, start + pageSize), total: list.length, page, page_size: pageSize }
  }

  async getUser(id: number): Promise<RbacUser> {
    await delay()
    const u = this.users.find((x) => x.id === id)
    if (!u) throw new Error('用户不存在')
    return u
  }

  async createUser(data: { username: string; email: string; password?: string }): Promise<RbacUser> {    await delay()
    if (this.users.some((u) => u.username === data.username)) throw new Error('用户名已存在')
    const user: RbacUser = {
      id: this.nextUserId++, username: data.username, email: data.email,
      is_active: true, is_superuser: false, role_ids: [],
    }
    this.users.push(user)
    return user
  }

  async deleteUser(id: number): Promise<void> {
    await delay()
    if (id === this.currentUserId) throw new Error('不能删除当前登录用户')
    this.users = this.users.filter((u) => u.id !== id)
  }

  async assignUserRoles(userId: number, roleIds: number[]): Promise<RbacUser> {
    await delay()
    const u = this.users.find((x) => x.id === userId)
    if (!u) throw new Error('用户不存在')
    u.role_ids = [...roleIds]
    return u
  }

  // ---------- 角色 ----------
  async getRoles(): Promise<RbacRole[]> {
    await delay()
    return [...this.roles]
  }

  async getRolesPaged(params?: { page?: number; page_size?: number; keyword?: string }): Promise<RbacPage<RbacRole>> {
    await delay()
    const kw = norm(params?.keyword ?? '')
    let list = [...this.roles]
    if (kw) list = list.filter((r) => norm(r.name).includes(kw) || norm(r.code).includes(kw))
    const page = params?.page ?? 1
    const pageSize = params?.page_size ?? 10
    const start = (page - 1) * pageSize
    return { items: list.slice(start, start + pageSize), total: list.length, page, page_size: pageSize }
  }

  async createRole(data: { code: string; name: string; description?: string }): Promise<RbacRole> {
    await delay()
    if (this.roles.some((r) => r.code === data.code)) throw new Error('角色编码已存在')
    const role: RbacRole = {
      id: this.nextRoleId++, code: data.code, name: data.name,
      description: data.description ?? null, permission_ids: [],
    }
    this.roles.push(role)
    return role
  }

  async updateRole(id: number, data: { name?: string; description?: string }): Promise<RbacRole> {
    await delay()
    const r = this.roles.find((x) => x.id === id)
    if (!r) throw new Error('角色不存在')
    if (data.name !== undefined) r.name = data.name
    if (data.description !== undefined) r.description = data.description
    return r
  }

  async deleteRole(id: number): Promise<void> {
    await delay()
    const r = this.roles.find((x) => x.id === id)
    if (!r) throw new Error('角色不存在')
    if (r.code === 'admin' || r.code === 'operator' || r.code === 'viewer') throw new Error('内置角色不可删除')
    this.roles = this.roles.filter((x) => x.id !== id)
    // 级联：清空用户对该角色的引用
    this.users.forEach((u) => { u.role_ids = u.role_ids.filter((rid) => rid !== id) })
  }

  async assignRolePermissions(roleId: number, permissionIds: number[]): Promise<RbacRole> {
    await delay()
    const r = this.roles.find((x) => x.id === roleId)
    if (!r) throw new Error('角色不存在')
    r.permission_ids = [...permissionIds]
    return r
  }

  // ---------- 权限项 ----------
  async getPermissions(): Promise<RbacPermission[]> {
    await delay()
    return [...this.permissions]
  }

  async getPermissionsPaged(params?: { page?: number; page_size?: number; keyword?: string }): Promise<RbacPage<RbacPermission>> {
    await delay()
    const kw = norm(params?.keyword ?? '')
    let list = [...this.permissions]
    if (kw) list = list.filter((p) => norm(p.code).includes(kw) || norm(p.name).includes(kw))
    const page = params?.page ?? 1
    const pageSize = params?.page_size ?? 10
    const start = (page - 1) * pageSize
    return { items: list.slice(start, start + pageSize), total: list.length, page, page_size: pageSize }
  }

  async createPermission(data: { code: string; name: string; description?: string }): Promise<RbacPermission> {
    await delay()
    if (this.permissions.some((p) => p.code === data.code)) throw new Error('权限码已存在')
    const perm: RbacPermission = {
      id: this.nextPermId++, code: data.code, name: data.name, description: data.description ?? null,
    }
    this.permissions.push(perm)
    return perm
  }

  async updatePermission(id: number, data: { name?: string; description?: string }): Promise<RbacPermission> {
    await delay()
    const p = this.permissions.find((x) => x.id === id)
    if (!p) throw new Error('权限不存在')
    if (data.name !== undefined) p.name = data.name
    if (data.description !== undefined) p.description = data.description
    return p
  }

  async deletePermission(id: number): Promise<void> {
    await delay()
    const p = this.permissions.find((x) => x.id === id)
    if (!p) throw new Error('权限不存在')
    if (p.code === STAR) throw new Error('全量虚拟码不可删除')
    this.permissions = this.permissions.filter((x) => x.id !== id)
    // 级联：从角色中移除
    this.roles.forEach((r) => { r.permission_ids = r.permission_ids.filter((pid) => pid !== id) })
  }

  /** 仅供测试：重置为初始种子数据 */
  reset(): void {
    this.permissions = buildPermissions()
    this.roles = buildRoles(this.permissions)
    this.users = buildUsers()
    this.currentUserId = 1
    writeStoredUid(1)
    this.nextUserId = 100
    this.nextRoleId = 100
    this.nextPermId = 100
  }
}

export const rbacMockStore = new RbacMockStore()
