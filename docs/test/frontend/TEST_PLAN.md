# RBAC 授权功能前端 · 测试计划（Test Plan）

> 范围：本次「RBAC 授权功能」前端实现（判断登录用户对菜单 / 按钮 / 路由是否有权限）。
> 代码位置：`app/src/`；测试代码：`app/src/**/__tests__/` 与 `app/scripts/mock-e2e.mjs`；
> 本目录：`docs/test/frontend/`（测试计划、测试报告与执行证据）。

## 1. 测试目标

验证前端授权闭环在 **Mock 模式**下行为正确，且与后端 `permission/guard.py` 的 D2 规则一致：

| 编号 | 目标 | 对应验证层次 |
|---|---|---|
| G1 | D2 匹配规则（精确码 / `module:*` / `*:*`，同模块不同操作互不包含）正确 | 单元测试 |
| G2 | 有效权限码解析（超管 `*:*`、多角色并集、无角色空集）正确 | 单元测试 |
| G3 | 菜单 / 按钮显隐由权限码驱动，且「无权限隐藏而非置灰」 | 单元 + E2E |
| G4 | 组件级权限门 `PermGate` 的显隐正确 | 组件测试 |
| G5 | 路由级权限门 `RequirePermission`：直接输入 URL 也校验，无权渲染 403 | 组件 + E2E |
| G6 | 未加载 / 拉取失败时 fail-closed（默认隐藏），加载完成后自动重渲染 | 单元测试 |
| G7 | Mock 登录身份驱动权限（admin/operator/viewer 三档），且登录态跨刷新保持 | 单元 + E2E |
| G8 | Mock 存储 CRUD 与级联一致性（内置角色/虚拟码保护、级联清理） | 单元测试 |

## 2. 测试环境

| 项 | 值 |
|---|---|
| OS | Windows 11 Home China (10.0.26200) |
| Node / npm | v26.15.0 / 11.21.3 |
| 构建 | Vite 7.3.1，TypeScript 5.9，React 19.2 |
| 单元测试 | Vitest 2.1.9 + jsdom 25 + @testing-library/react 16 |
| E2E | playwright-core 1.66（驱动本机 Microsoft Edge，headless） |
| 运行模式 | `VITE_USE_MOCK=true`（测试强制 mock，见 `app/vite.config.ts` → `test.env`） |

## 3. 演示账号（Mock）

| 账号 | 身份 | 有效权限（摘要） | 预期可见范围 |
|---|---|---|---|
| `admin` | 超管（`is_superuser`） | `*:*` | 全部菜单、系统管理增删改、授权 |
| `operator` | 运营 | agent / knowledge / tool 的 `list`+`manage`；model / prompt / provider 仅 `list` | Agent、知识库、工具全功能；model/prompt/provider 写操作无权限；系统管理 RBAC 页 403 |
| `viewer` | 只读 | 9 个 `:list` 码 | 各列表可看；写操作按钮、系统管理写操作全部隐藏 |
| `zhangsan` | 停用账号 | — | 登录报「用户已被禁用」 |

## 4. 测试用例清单

### 4.1 单元测试 — D2 匹配规则（`app/src/services/__tests__/permission.test.ts`）

| 用例 | 输入 | 期望 |
|---|---|---|
| FR-D2-01 | owned=`[user:list]`, code=`user:list` | true（精确） |
| FR-D2-02 | owned=`[agent:*]`, code=`agent:manage` | true（模块通配） |
| FR-D2-03 | owned=`[*:*]`, code=`anything:go` | true（全量通配） |
| FR-D2-04 | owned=`[agent:manage]`, code=`agent:list` | false（同模块不同操作互不包含） |
| FR-D2-05 | owned=`[agent:list]`, code=`user:delete` | false（无交集） |
| FR-D2-06 | owned=`[]`, code=`user:list` | false（空集） |

### 4.2 单元测试 — 菜单/按钮显隐判定（同文件）

| 用例 | 场景 | 期望 |
|---|---|---|
| FR-MENU-01 | viewer 对 `agent:list` / `agent:manage` / `knowledge:manage` | 菜单可见、写按钮均隐藏 |
| FR-MENU-02 | operator 对 `agent:manage` / `user:list` / `role:list` | 业务模块可；系统管理不可见 |
| FR-MENU-03 | 超管 `*:*` | 全部可见 |

### 4.3 单元测试 — 权限加载 / fail-closed（同文件）

| 用例 | 场景 | 期望 |
|---|---|---|
| FR-LOAD-01 | 未加载调用 `hasPermission` | false（fail-closed） |
| FR-LOAD-02 | viewer 登录后 `loadPermissions` | `user:list`=true、`user:create`=false |
| FR-LOAD-03 | admin 登录后 `loadPermissions` | 任意码=true（`*:*`） |
| FR-LOAD-04 | `resetPermissions` 后 | 回到 fail-closed |
| FR-USE-01 | `usePermissions` 订阅 → `setPermissionCodes` | hook 返回新权限集 |

### 4.4 单元测试 — 有效权限码解析与 Mock 存储（`app/src/services/__tests__/rbac-mock.test.ts`）

| 用例 | 场景 | 期望 |
|---|---|---|
| FR-RES-01 | 多角色 | 取并集 |
| FR-RES-02 | 超管 | `[*:*]`（不查角色） |
| FR-RES-03/04 | 无角色 / null 用户 | `[]` |
| FR-MX-01 | admin / viewer / operator 权限矩阵 | 与后端 init_data 一致（viewer 9 码、operator 无系统管理码） |
| FR-CRUD-01 | 创建用户并分页查询 | 新用户出现在结果、`is_active=true` |
| FR-CRUD-02 | 创建重复用户名 | 抛「用户名已存在」 |
| FR-CRUD-03 | 给用户改派角色后 | 有效权限即时变化（viewer→operator 后含 `agent:manage`） |
| FR-CRUD-04 | 删除内置角色 / 自定义角色 | 内置抛错；自定义删除并级联清理用户引用 |
| FR-CRUD-05 | 删除 `*:*` / 自定义权限 | 虚拟码抛错；自定义删除并级联从角色移除 |
| FR-CRUD-06 | 权限分页搜索 | 按 code/name 过滤 |

### 4.5 组件测试 — PermGate / RequirePermission（`app/src/components/__tests__/guards.test.tsx`）

| 用例 | 场景 | 期望 |
|---|---|---|
| FR-GATE-01 | 未持码 | 子节点不渲染 |
| FR-GATE-02 | 持精确码 | 渲染子节点 |
| FR-GATE-03 | 持 `agent:*` 命中 `agent:manage` | 渲染 |
| FR-GATE-04 | 持 `*:*` 命中任意码 | 渲染 |
| FR-GATE-05 | 持 `agent:list` 要求 `agent:manage` | 隐藏 |
| FR-ROUTE-01 | 超管访问路由 | 放行 |
| FR-ROUTE-02 | viewer 访问 `user:list` | 放行 |
| FR-ROUTE-03 | viewer 访问 `user:create` | 渲染 403，非页面 |
| FR-ROUTE-04 | operator 访问 `user:list` | 渲染 403 |
| FR-ROUTE-05 | 403 页 | 提供「返回工作台」入口 |

### 4.6 端到端（Mock 模式，真实浏览器，`app/scripts/mock-e2e.mjs`）

| 用例 | 场景 | 期望 |
|---|---|---|
| E2E-01 | admin 登录 | 进入工作台 |
| E2E-02/03/04 | admin 访问 `/system/users`、`/system/roles`、`/system/permissions` | 均可见页面标题 |
| E2E-05 | operator 直接输入 URL `/system/users` | 渲染「无访问权限」403 |
| E2E-06/07 | operator 访问 `/agents` | 列表可见 + 「新建Agent」可见（持 `agent:manage`） |
| E2E-08/09 | viewer 访问 `/agents` | 列表可见 + 「新建Agent」不可见 |
| E2E-10/11 | viewer 访问 `/system/users` | 页面可见（持 `user:list`）+ 「添加用户」不可见（无 `user:create`） |
| E2E-12 | viewer 登录后侧边栏底部 | 展示当前用户 `viewer` |
| E2E-13 | viewer 直接输入 URL `/agents/create` | 渲染 403（路由级门禁，防「看不到按钮却能进表单」的绕过） |
| E2E-14/15 | viewer 访问 `/models/providers` | 页面可见（持 `provider:list`）+ 「添加供应商」/行操作不可见（无 `provider:manage`） |
| E2E-16 | operator 访问 `/agents/1` 详情 | 可见「编辑」按钮（持 `agent:manage`） |
| E2E-17/18 | viewer 访问 `/agents/1` 详情 | 页面可见（持 `agent:list`，只读）+ 「编辑」按钮不可见（无 `agent:manage`） |

## 5. 通过标准

- 单元/组件测试：全部通过（0 失败）。
- E2E：全部断言通过（0 失败）。
- 改动文件通过 ESLint 与 `tsc` 类型检查（本仓库存在与本模块无关的历史类型错误，见测试报告「已知问题」）。
- 构建（`vite build`）成功。
- 关键场景有截图证据（`docs/test/frontend/evidence/`）。

## 6. 运行方式

```bash
cd app
npm test                              # Vitest 单元/组件测试（配置见 vitest.config.ts）
VITE_USE_MOCK=true npx vite --port 5174   # 启动 mock 演示
BASE_URL=http://localhost:5174 node scripts/mock-e2e.mjs  # 驱动本机 Edge 的端到端冒烟（需 dev server 在跑）
```
