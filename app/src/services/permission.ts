import { useSyncExternalStore } from 'react'
import { apiClient } from './api/client'
import { USE_MOCK } from './config'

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

/** 经 apiClient（带 token）拉取 /auth/permissions，结果存内存（V2 不做缓存） */
export function loadPermissions(): Promise<void> {
  if (USE_MOCK) {
    // mock 演示模式：直接全量放行
    if (!loaded) {
      codes = ['*:*']
      loaded = true
      listeners.forEach((l) => l())
      listeners = []
    }
    return Promise.resolve()
  }
  if (loaded) return Promise.resolve()
  if (!loadingPromise) {
    loadingPromise = (async () => {
      try {
        codes = await apiClient.get<string[]>('/auth/permissions')
      } catch {
        // 拉取失败 → 空权限集（Review Focus #4 降级）
        codes = []
      } finally {
        loaded = true
        listeners.forEach((l) => l())
        listeners = []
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
  return codes.join(',')
}

/** 权限加载完成后自动重渲染；加载前返回空数组（fail-closed 隐藏） */
export function usePermissions(): string[] {
  useSyncExternalStore(subscribe, getSnapshot)
  return codes
}
