// RBAC 后端真实模型（与 src/modules/{user,role,permission}/schema.py 对齐）。
// 仅描述前端实际消费的字段。分页统一使用 PageResult（snake_case，与后端 PageResult 一致）。

export interface RbacUser {
  id: number
  username: string
  email: string
  is_active: boolean
  is_superuser: boolean
  role_ids: number[]
}

export interface RbacRole {
  id: number
  code: string
  name: string
  description: string | null
  permission_ids: number[]
}

export interface RbacPermission {
  id: number
  code: string
  name: string
  description: string | null
}

export interface RbacPage<T> {
  items: T[]
  total: number
  page: number
  page_size: number
}
