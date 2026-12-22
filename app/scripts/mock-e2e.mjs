// RBAC 授权功能 · Mock 模式端到端冒烟测试
// 通过 playwright-core 驱动本机 Microsoft Edge（无需下载浏览器），
// 在 VITE_USE_MOCK=true 的 dev server 上验证：
//   登录 → 拉取权限码 → 菜单/按钮显隐 → 路由级门禁（直接输 URL 无权时 403）。
// 产出：docs/test/frontend/evidence/*.png 截图 + e2e-results.json。
import { chromium } from 'playwright-core'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const EVIDENCE = path.resolve(__dirname, '../../docs/test/frontend/evidence')
fs.mkdirSync(EVIDENCE, { recursive: true })

const BASE = process.env.BASE_URL || 'http://localhost:5173'
const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

const results = []
function check(step, ok, detail = '') {
  results.push({ step, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${step}${detail ? '  — ' + detail : ''}`)
}

async function login(page, username) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' })
  await page.fill('#username', username)
  await page.fill('#password', '123456')
  // mock 模式验证码直接显示在页面（line-through 的数字），读出来填进去
  const captchaSpan = page.locator('div[title="点击刷新验证码"] span')
  await captchaSpan.waitFor({ state: 'visible', timeout: 5000 })
  const code = (await captchaSpan.innerText()).trim()
  await page.fill('#captcha', code)
  await page.locator('button[type="submit"]').click()
  // 登录成功跳转到工作台
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 8000 })
  await page.waitForTimeout(400) // 等待侧边栏菜单与权限加载完成
}

async function asideText(page) {
  await page.waitForTimeout(150)
  return page.locator('aside').innerText()
}

async function run() {
  const browser = await chromium.launch({ executablePath: EDGE, headless: true })
  try {
    // ---------------- admin：超管，全菜单 + 系统管理页可访问 ----------------
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
      const page = await ctx.newPage()
      await login(page, 'admin')
      check('admin 登录后进入工作台', !new URL(page.url()).pathname.startsWith('/login'), page.url())
      await page.goto(`${BASE}/system/users`, { waitUntil: 'networkidle' })
      const usersH1 = await page.locator('h1', { hasText: '用户管理' }).count()
      check('admin 可访问 /system/users', usersH1 > 0)
      await page.screenshot({ path: path.join(EVIDENCE, 'e2e-admin-users.png') })
      await page.goto(`${BASE}/system/roles`, { waitUntil: 'networkidle' })
      check('admin 可访问 /system/roles', (await page.locator('h1', { hasText: '角色管理' }).count()) > 0)
      await page.goto(`${BASE}/system/permissions`, { waitUntil: 'networkidle' })
      check('admin 可访问 /system/permissions', (await page.locator('h1', { hasText: '权限管理' }).count()) > 0)
      await page.screenshot({ path: path.join(EVIDENCE, 'e2e-admin-permissions.png') })
      await ctx.close()
    }

    // ---------------- operator：业务模块全功能，系统管理 RBAC 页被拒 ----------------
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
      const page = await ctx.newPage()
      await login(page, 'operator')
      // 直接输入 URL 访问系统管理页 → 路由级 403
      await page.goto(`${BASE}/system/users`, { waitUntil: 'networkidle' })
      check('operator 直接访问 /system/users → 403', (await page.locator('text=无访问权限').count()) > 0)
      await page.screenshot({ path: path.join(EVIDENCE, 'e2e-operator-forbidden.png') })
      // Agent 管理可访问，且能新建（持 agent:manage）
      await page.goto(`${BASE}/agents`, { waitUntil: 'networkidle' })
      check('operator 可访问 /agents', (await page.locator('h2', { hasText: 'Agent管理' }).count()) > 0)
      check('operator 在 /agents 可见「新建Agent」', (await page.locator('text=新建Agent').count()) > 0)
      // 详情页（只读路由）内的写操作按钮对 operator（持 agent:manage）可见
      await page.goto(`${BASE}/agents/1`, { waitUntil: 'networkidle' })
      check('operator 在 /agents/1 详情页可见「编辑」按钮', (await page.getByRole('button', { name: '编辑' }).count()) > 0)
      await ctx.close()
    }

    // ---------------- viewer：只读，写操作按钮全部隐藏 ----------------
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
      const page = await ctx.newPage()
      await login(page, 'viewer')
      await page.goto(`${BASE}/agents`, { waitUntil: 'networkidle' })
      check('viewer 可访问 /agents（列表可见）', (await page.locator('h2', { hasText: 'Agent管理' }).count()) > 0)
      check('viewer 在 /agents 看不到「新建Agent」（无 agent:manage）', (await page.locator('text=新建Agent').count()) === 0)
      await page.screenshot({ path: path.join(EVIDENCE, 'e2e-viewer-agents.png') })
      // viewer 持 user:list 可进用户管理，但看不到「添加用户」按钮（无 user:create）
      await page.goto(`${BASE}/system/users`, { waitUntil: 'networkidle' })
      check('viewer 可访问 /system/users（持 user:list）', (await page.locator('h1', { hasText: '用户管理' }).count()) > 0)
      check('viewer 看不到「添加用户」（无 user:create）', (await page.locator('text=添加用户').count()) === 0)
      // 侧边栏底部展示当前登录用户（身份一致）
      check('侧边栏展示当前登录用户 viewer', (await asideText(page)).includes('viewer'))
      await page.screenshot({ path: path.join(EVIDENCE, 'e2e-viewer-users.png') })
      // 直接输入 URL 访问业务创建页（无 agent:manage）→ 路由级 403
      await page.goto(`${BASE}/agents/create`, { waitUntil: 'networkidle' })
      check('viewer 直接访问 /agents/create → 403（路由级门禁）', (await page.locator('text=无访问权限').count()) > 0)
      // 供应商页：viewer 持 provider:list 可见，但无 provider:manage 看不到「添加供应商」
      await page.goto(`${BASE}/models/providers`, { waitUntil: 'networkidle' })
      check('viewer 可访问 /models/providers（持 provider:list）', (await page.locator('h1', { hasText: '供应商管理' }).count()) > 0)
      check('viewer 看不到「添加供应商」（无 provider:manage）', (await page.locator('text=添加供应商').count()) === 0)
      await page.screenshot({ path: path.join(EVIDENCE, 'e2e-viewer-providers.png') })
      // 详情页（只读路由 agent:list 可进）：viewer 能看到内容，但页内写操作按钮被 PermGate 隐藏
      await page.goto(`${BASE}/agents/1`, { waitUntil: 'networkidle' })
      check('viewer 可访问 /agents/1 详情（持 agent:list）', (await page.locator('text=客服助手').count()) > 0)
      check('viewer 详情页看不到「编辑」（无 agent:manage）', (await page.getByRole('button', { name: '编辑' }).count()) === 0)
      await page.screenshot({ path: path.join(EVIDENCE, 'e2e-viewer-agent-detail.png') })
      await ctx.close()
    }
  } finally {
    await browser.close()
  }

  const passed = results.filter((r) => r.ok).length
  fs.writeFileSync(
    path.join(EVIDENCE, 'e2e-results.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), base: BASE, total: results.length, passed, results }, null, 2)
  )
  console.log(`\nE2E: ${passed}/${results.length} passed`)
  if (passed !== results.length) process.exitCode = 1
}

run().catch((e) => {
  console.error('E2E 运行异常:', e)
  fs.writeFileSync(path.join(EVIDENCE, 'e2e-results.json'), JSON.stringify({ error: String(e), results }, null, 2))
  process.exit(1)
})
