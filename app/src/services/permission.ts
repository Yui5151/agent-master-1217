import { useSyncExternalStore } from 'react'
import { apiClient } from './api/client'
import { USE_MOCK } from './config'
import { rbacMockStore } from './mock/rbac'

let codes: string[] = []
let loaded = false
let listeners: Array<() => void> = []
let loadingPromise: Promise<void> | null = null

/**
 * 与后端 guard.py permission_granted（PRD V2 D2）逐条一致的匹配规则：
 * 精确码命中 / 模块通配 `mod:*` / 全量通配 `*:*`。
 */
export function matchPermission(owned: string[], code: string): boolean {
  if (owned.includes(code) || owned.includes('*:*')) return true
  return owned.includes(`${code.split(':')[0]}:*`)
}

/** 命令式判断（无权限/未加载时 fail-closed 返回 false） */
export function hasPermission(code: string): boolean {
  return matchPermission(codes, code)
}

/** 权限是否已加载完成（供 RouteGuard 区分「加载中」与「确实无权限」） */
export function isPermissionLoaded(): boolean {
  return loaded
}

function emit(): void {
  listeners.forEach((l) => l())
  listeners = []
}

/** 同步 setter：测试与 mock 登录态切换时使用（真实模式仅 loadPermissions 调用） */
export function setPermissionCodes(next: string[]): void {
  codes = [...next]
  loaded = true
  emit()
}

/**
 * 经 apiClient（带 token）拉取 /auth/permissions，结果存内存（V2 不做缓存）。
 * mock 模式：从 rbacMockStore 按「当前登录用户」解析有效权限码（含超管 -> ["*:*"]）。
 */
export function loadPermissions(): Promise<void> {
  if (USE_MOCK) {
    // mock 演示模式：按当前登录用户解析权限码，真实演示菜单/按钮/路由显隐
    setPermissionCodes(rbacMockStore.currentPermissionCodes())
    return Promise.resolve()
  }
  if (loaded) return Promise.resolve()
  if (!loadingPromise) {
    loadingPromise = (async () => {
      try {
        codes = await apiClient.get<string[]>('/auth/permissions')
      } catch {
        // 拉取失败 → 空权限集（fail-closed 降级）
        codes = []
      } finally {
        loaded = true
        emit()
        loadingPromise = null
      }
    })()
  }
  return loadingPromise
}

/** 退出登录时调用，清空内存权限 */
export function resetPermissions(): void {
  codes = []
  loaded = false
}

// ---------- React 集成 ----------

function subscribe(listener: () => void): () => void {
  listeners.push(listener)
  return () => {
    listeners = listeners.filter((l) => l !== listener)
  }
}

function getSnapshot(): string {
  // 把 loaded 纳入快照：即使加载完成但权限集为空（拉取失败降级），也能触发订阅者重渲染
  return `${loaded ? 1 : 0}:${codes.join(',')}`
}

/** 订阅「权限码 + 是否已加载」；加载完成后自动重渲染（fail-closed：加载前 loaded=false） */
export function usePermissionState(): { codes: string[]; loaded: boolean } {
  useSyncExternalStore(subscribe, getSnapshot)
  return { codes, loaded }
}

/** 仅取权限码数组（加载前为空数组，fail-closed 隐藏） */
export function usePermissions(): string[] {
  return usePermissionState().codes
}
