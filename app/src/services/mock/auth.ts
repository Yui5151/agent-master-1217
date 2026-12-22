import type { LoginRequest, TokenResponse, CaptchaResponse } from '../api/auth'
import { tokenStorage } from '../api/client'
import { resetPermissions } from '../permission'
import { rbacMockStore } from './rbac'

// Mock 验证码（固定返回，前端自行生成图片）
export const mockAuthService = {
  async getCaptcha(): Promise<CaptchaResponse> {
    await new Promise((r) => setTimeout(r, 200))
    // 返回一个固定 key，mock 模式下登录时不校验验证码
    return { key: 'mock-captcha-key', image: '' }
  },

  async login(data: LoginRequest): Promise<TokenResponse> {
    await new Promise((r) => setTimeout(r, 800))
    if (!data.username || !data.password) throw new Error('请输入用户名和密码')
    // 账号是否存在与是否禁用，均从 rbac 内存库校验（demo 账号：admin / operator / viewer，密码任意）
    const user = rbacMockStore.setCurrentUser(data.username)
    if (!user) throw new Error('用户不存在')
    if (!user.is_active) throw new Error('用户已被禁用')
    const token = 'mock-token-' + Date.now()
    tokenStorage.set(token)
    localStorage.setItem(
      'user',
      JSON.stringify({
        id: user.id,
        username: user.username,
        email: user.email,
        is_active: user.is_active,
        is_superuser: user.is_superuser,
      })
    )
    return { access_token: token, token_type: 'bearer' }
  },

  logout() {
    tokenStorage.remove()
    localStorage.removeItem('user')
    rbacMockStore.logout()
    resetPermissions()
  },

  isLoggedIn(): boolean {
    return !!tokenStorage.get()
  },
}
