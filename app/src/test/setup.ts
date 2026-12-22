// 前端测试环境引导：使用 React Testing Library 时在每个用例后自动清理 DOM。
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

afterEach(() => {
  cleanup()
})
