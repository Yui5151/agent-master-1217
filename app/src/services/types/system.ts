// 系统管理类型。注意：本文件同时服务两类消费者——
// ① 新 RBAC 页面（已改用 services/rbac.ts 与 types/rbac.ts）；
// ② 既有系统管理页面（用户「旧」列表 / API Key / 审计 / 告警 / 系统配置）与 legacy mock 数据。
// 下方 User/Role/ApiKey/AuditLog/SystemSettings 的形态以②的实际字段（页面读取 + mock 数据）为准。

export interface User {
  id: string
  username: string
  email: string
  name: string
  avatar?: string
  role: string
  status: 'active' | 'inactive' | 'disabled'
  department: string
  lastLoginAt?: string
  createdAt: string
  updatedAt?: string
}

export interface Role {
  id: string
  name: string
  displayName: string
  description: string
  permissions: string[]
  userCount: number
  isSystem?: boolean
  createdAt: string
  updatedAt: string
}

export interface Permission {
  module: string
  actions: ('view' | 'create' | 'edit' | 'delete' | 'publish')[]
}

export interface ApiKey {
  id: string
  name: string
  key: string
  permissions: string[]
  status: 'active' | 'disabled' | 'expired'
  rateLimit: number
  usageCount: number
  lastUsedAt?: string
  expiresAt?: string
  createdBy: string
  createdAt: string
}

export interface AuditLog {
  id: string
  userId: string
  userName: string
  action: string
  resource: string
  resourceName: string
  detail?: string
  details: Record<string, unknown>
  ipAddress?: string
  ip: string
  userAgent: string
  status: 'success' | 'failed'
  module?: string
  timestamp: string
  createdAt?: string
}

export interface AlertRule {
  id: string
  name: string
  description: string
  condition: {
    metric: string
    operator: 'gt' | 'lt' | 'eq' | 'gte' | 'lte'
    threshold: number
    duration: number
  }
  status: 'enabled' | 'disabled'
  createdBy: string
  createdAt: string
  updatedAt: string
}

export interface ActiveAlert {
  id: string
  ruleId: string
  ruleName: string
  level: 'info' | 'warning' | 'error' | 'critical'
  message: string
  triggeredAt: string
  duration: string
  status: 'active' | 'acknowledged' | 'resolved'
}

export interface SystemAlert {
  id: string
  type: 'error' | 'warning' | 'info'
  title: string
  message: string
  source: string
  severity: 'low' | 'medium' | 'high' | 'critical'
  status: 'active' | 'acknowledged' | 'resolved'
  count: number
  firstOccurredAt: string
  lastOccurredAt: string
  acknowledgedBy: string | null
  acknowledgedAt?: string
  resolvedAt?: string
}

export interface SystemSettings {
  systemName: string
  systemDescription: string
  defaultLanguage: string
  defaultModel: string
  defaultTemperature: number
  defaultMaxTokens: number
  smtpServer: string
  smtpPort: number
  senderEmail: string
  // legacy mock 额外分组的可选字段（页面当前未直接读取，保留以兼容 mock 数据）
  basic?: Record<string, unknown>
  security?: Record<string, unknown>
  notification?: Record<string, unknown>
  storage?: Record<string, unknown>
  model?: Record<string, unknown>
  rateLimit?: Record<string, unknown>
}
