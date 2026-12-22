// Vitest 独立配置：与 vite.config.ts 分离，避免把 `test` 字段混入 Vite 7 的 UserConfig
// （vitest 2.x 捆绑自带 Vite 5 类型，混用会触发 tsc 的 TS2769）。
// 本文件不纳入 tsconfig 的 `tsc -b` 工程（tsconfig.node 仅含 vite.config.ts），由 vitest 自行加载。
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    css: false,
    // 测试强制走 mock 模式：授权闭环在无后端时用内存库演示与校验
    env: { VITE_USE_MOCK: 'true' },
  },
})
