# RBAC 授权功能前端 · 测试报告（Test Report）

> 被测对象：本次「RBAC 授权功能」前端实现。计划见 [TEST_PLAN.md](TEST_PLAN.md)。
> 执行日期：2026-12-22。执行模式：`VITE_USE_MOCK=true`（无后端，前端内存库演示授权闭环）。
> 证据：`docs/test/frontend/evidence/`（截图 `*.png` + `e2e-results.json`）。

## 1. 结论

| 项 | 结果 |
|---|---|
| Vitest 单元 / 组件测试 | **36 / 36 通过**（3 个测试文件，0 失败） |
| Mock 端到端（真实 Edge） | **18 / 18 通过**（0 失败） |
| ESLint（全部新增/改动文件） | **通过**（0 error / 0 warning） |
| `tsc` 类型检查（本次改动文件，含 `vite.config.ts`） | **0 error** |
| 生产打包 `vite build` | **成功**（约 1936 modules，~7.6s，产物 JS ~655kB） |
| 仓库整体 `npm run build`（`tsc -b && vite build`） | **通过**（`tsc -b` 0 error + `vite build` 成功） |
| 总体结论 | **授权功能前端实现通过 Mock 测试，可交付**（并已清除历史类型债，全量构建转绿） |

> 说明：本报告在双审（AI-Review-Agent / My-Review-Agent）后据实修订。AI 审查曾指出：最初的测试配置把 Vitest 的 `test` 字段写进 `vite.config.ts`，会引入 1 处 `TS2769` 类型错误并使「改动文件 0 error」的表述失真——该问题**已修复**（测试配置移入独立 `vitest.config.ts`，不纳入 `tsc -b` 工程），现改动文件确为 0 类型错误，`vite build` 通过。

## 2. 测试范围与实现要点

本次交付的授权闭环，按「数据 → 规则 → 视图三层门禁」组织：

| 层 | 关键文件 | 说明 |
|---|---|---|
| 权限规则 | `app/src/services/permission.ts` | `matchPermission`（D2 三规则）、`hasPermission`、`loadPermissions`、`usePermissions` / `usePermissionState`（fail-closed + 加载后重渲染） |
| Mock 数据 | `app/src/services/mock/rbac.ts` | 24 权限码 + admin/operator/viewer 三角色矩阵（对齐后端 `init_data.py`），CRUD 内存库，当前登录用户持久化（跨刷新保持） |
| 服务门面 | `app/src/services/rbac.ts` | `USE_MOCK` 切换真实接口 / mock 存储，统一 `Rbac*` 类型 |
| 组件门禁 | `app/src/components/PermGate.tsx` | 无权限隐藏（不置灰） |
| 路由门禁 | `app/src/components/RouteGuard.tsx` | `RequirePermission`：直接输入 URL 也校验，无权渲染 403 |
| 页面接线 | `App.tsx`、`DashboardLayout`、`system/{Users,Roles,Permissions}.tsx`、`model/Providers.tsx`、`Login.tsx` | 系统 RBAC 三页 + 业务创建/编辑/测试路由级门禁；写操作按钮级门禁；演示账号 |

## 3. 单元 / 组件测试结果

| 测试文件 | 用例数 | 结果 |
|---|---|---|
| `src/services/__tests__/permission.test.ts` | 13 | ✅ 全部通过 |
| `src/components/__tests__/guards.test.tsx` | 10 | ✅ 全部通过 |
| `src/services/__tests__/rbac-mock.test.ts` | 13 | ✅ 全部通过 |
| **合计** | **36** | **✅ 36 passed** |

覆盖映射（对照 TEST_PLAN 用例编号）：FR-D2-01~06、FR-MENU-01~03、FR-LOAD-01~04 / FR-USE-01、FR-RES-01~04、FR-MX-01、FR-CRUD-01~06、FR-GATE-01~05、FR-ROUTE-01~05 —— 全部 ✅。

## 4. 端到端测试结果（Mock 模式 · 真实浏览器）

执行：`VITE_USE_MOCK=true npx vite --port 5174` + `BASE_URL=http://localhost:5174 node scripts/mock-e2e.mjs`（playwright-core 驱动本机 Microsoft Edge headless）。

| 用例 | 场景 | 结果 |
|---|---|---|
| E2E-01 | admin 登录后进入工作台 | ✅ |
| E2E-02 | admin 访问 `/system/users` | ✅ |
| E2E-03 | admin 访问 `/system/roles` | ✅ |
| E2E-04 | admin 访问 `/system/permissions` | ✅ |
| E2E-05 | operator 直接输入 URL `/system/users` → 403 | ✅ |
| E2E-06 | operator 访问 `/agents` 列表可见 | ✅ |
| E2E-07 | operator 在 `/agents` 可见「新建Agent」（`agent:manage`） | ✅ |
| E2E-08 | viewer 访问 `/agents` 列表可见 | ✅ |
| E2E-09 | viewer 在 `/agents` 看不到「新建Agent」 | ✅ |
| E2E-10 | viewer 访问 `/system/users` 页面可见（`user:list`） | ✅ |
| E2E-11 | viewer 看不到「添加用户」（无 `user:create`） | ✅ |
| E2E-12 | 侧边栏底部展示当前登录用户 viewer | ✅ |
| E2E-13 | viewer 直接输入 URL `/agents/create` → 403（路由级门禁，防绕过） | ✅ |
| E2E-14 | viewer 访问 `/models/providers` 页面可见（`provider:list`） | ✅ |
| E2E-15 | viewer 看不到「添加供应商」+ 行操作（无 `provider:manage`） | ✅ |
| E2E-16 | operator 在 `/agents/1` 详情页可见「编辑」按钮（`agent:manage`） | ✅ |
| E2E-17 | viewer 可访问 `/agents/1` 详情（持 `agent:list`，只读） | ✅ |
| E2E-18 | viewer 详情页看不到「编辑」（无 `agent:manage`） | ✅ |

**截图证据**（`docs/test/frontend/evidence/`）：

| 文件 | 内容 |
|---|---|
| `e2e-admin-users.png` | admin 用户管理（含添加/分配/删除按钮） |
| `e2e-admin-permissions.png` | admin 权限管理（24 权限码、模块标签、全量权限总数） |
| `e2e-operator-forbidden.png` | operator 直接访问系统页 → 「无访问权限」403 |
| `e2e-viewer-agents.png` | viewer Agent 列表（无新建、无行操作按钮） |
| `e2e-viewer-users.png` | viewer 用户管理（无「添加用户」）+ 底部身份 viewer |
| `e2e-viewer-providers.png` | viewer 供应商管理（无「添加供应商」、空操作列） |
| `e2e-viewer-agent-detail.png` | viewer Agent 详情（只读，无「编辑」/「启动」按钮） |
| `e2e-results.json` | E2E 结构化结果（时间、通过数、逐条断言） |

## 5. 与后端一致性核对

- D2 匹配规则与后端 `src/modules/permission/guard.py::permission_granted` 逐条一致（精确 / `module:*` / `*:*`；同模块不同操作互不包含）。前端 `matchPermission` 与 `rbacMockStore` 的解析逻辑镜像后端 `effective_permission_codes`（多角色并集）+ 超管 `*:*`（D3 绕过）。
- 权限码表与内置角色矩阵与后端 `init_data.py:PERM_DEFS` / `ROLE_PERM_MATRIX`（PRD V2 §5.1/§5.2）一致：共 24 行；viewer 9 个 `:list`；operator 持 agent/knowledge/tool 的 `list`+`manage`、model/prompt/provider 仅 `list`，不含 user/role/permission 管理。
- 后端路由权限码核对：`/users` 增删改 + `/users/search` 分别 gated `user:create / user:delete / user:update / user:list`；`/users/{id}/roles` gated `role:assign`；`/roles` CRUD gated `role:list/create/update/delete`，`/roles/{id}/permissions` gated `role:assign`；`/permissions` gated `permission:list / permission:manage`。前端按钮/路由所绑权限码与之对应（业务创建/编辑页 gated `xxx:manage`）。

## 6. 本次实现与修复的要点

| 项 | 说明 |
|---|---|
| 路由级门禁（新增） | 新增 `RequirePermission`；接入系统 RBAC 三页**及**业务创建/编辑/测试路由（`/agents/create`、`/agents/:id/edit`、`/agents/:id/test`、`/models/create`、`/models/:id/edit`、`/models/:id/test`、`/prompts/create`、`/prompts/:id/edit`、`/knowledge/create`、`/knowledge/:id/test`、`/tools/create`）。直接输入 URL 无权时渲染内联 403，防止「看不到按钮但能进表单提交」的越权。 |
| 按钮级门禁 | 系统 RBAC 三页、`model/Providers.tsx` 写操作全部包 `PermGate`；业务列表页（agent/model/prompt/knowledge/tool）既有 `PermGate` 保持。 |
| Mock 授权闭环（修复） | 原 mock `loadPermissions` 直接 `['*:*']` 且权限码为旧口径；改为 `mock/rbac.ts` 真实三角色矩阵，按登录用户解析；登录身份持久化，刷新不串号；登出清权限。 |
| 权限页统计（修复） | 顶部「权限总数」改为全量统计；模块卡片明确标注「当前页」，避免误读。 |
| 403 文案（优化） | 由硬性「需要 user:list」改为「请联系管理员为你开通」，并另起一行小字标注所需权限码。 |
| 测试基础设施 | 新增 `vitest.config.ts`（独立于 `vite.config.ts`，避免 Vitest 2 自带 Vite 5 类型与工程 Vite 7 冲突导致 `tsc -b` 报错）；`package.json` 增 `test` / `test:watch` 脚本与测试依赖。 |
| 既有类型错误清理 | 顺带修复 `Users/Roles/Permissions/Providers.tsx` 原有的 5 处类型错误与 `Providers` 的未用变量 / 依赖告警。 |

## 7. 已知问题 / 未覆盖（如实记录）

1. **历史类型债已清除，全量构建转绿**：`cd app && npm run build`（`tsc -b && vite build`）**现已全量通过**（`tsc -b` 0 error）。此前 `rbac-v2` 基线存在约 180 处与 RBAC 无关的类型错误（集中在 `services/mock/**`、`conversation/*`、`analytics/*`、`system/{Audit,ApiKeys,Alerts,Settings}.tsx`、`Dashboard.tsx`），成因是 `types/*` 曾被重写为较新 schema，而既有 mock 数据与页面仍按较丰富的旧字段读取（field drift）。本次按「以运行时实际消费的字段为准」统一了类型契约（恢复 `UsageStats/CostStats/EvaluationStats`、修正 `Conversation/TraceStep/ToolCall`、放宽并补齐 `User/Role/ApiKey/AuditLog/SystemSettings`），并修正了若干 mock 数据字段（如审计日志补 `detail/module/ipAddress`、系统设置改为扁平结构、评测 `byAgent` 补 `needsOptimization/trend`、供应商补 `api_key`），整个过程**零运行时行为变更**（只动类型与 mock 演示数据）。已在 mock 模式实跑全部受影响路由（工作台/对话列表与详情/用量·费用·效果/API密钥·审计·告警·系统配置/供应商），**0 页面异常**。剩余不一致（历史 `no-explicit-any` 等 ESLint 规则告警）与构建无关，属既有 lint 风格债。
2. **真实后端模式未做端到端**：本机前端 `.env.local` 为 `VITE_USE_MOCK=false`，真实模式依赖后端 `uvicorn` + SQLite 种子数据。本次按任务要求以 **mock 测试**为准；真实模式的接口映射（`services/rbac.ts` → `apiSystemService`）已按后端路由权限码核对，但未连真实后端跑通端到端（后端 RBAC 已有独立 pytest 覆盖，见 `docs/implements/rbac/`）。
3. **写操作按钮级门禁覆盖范围**：已覆盖系统 RBAC 三页、`model/Providers.tsx`、业务列表页，**以及只读详情/版本/分段页内的写操作按钮**（`agent/Detail` 的编辑/启停、`agent/Versions` 与 `prompt/Versions` 的回滚、`knowledge/Detail` 的上传/检索测试/重试/删除/保存配置、`knowledge/Documents` 的上传/重试/删除、`knowledge/Segments` 的编辑/保存、`tool/Detail` 的编辑/执行测试，均包 `PermGate code="xxx:manage"`）。`conversation` 与 `analytics` 无管理型写操作码，未接门禁（后端亦无对应权限码）。剩余未接门禁者仅为无写操作的纯展示区域。
4. **Mock 存储为内存态**：角色/权限的增删改在刷新后回到种子数据（仅「当前登录用户」持久化，用于演示身份）。这是 mock 演示的预期行为，非缺陷。

## 8. 复现命令

```bash
cd app
npm test                                    # 36 单元/组件测试（vitest.config.ts 生效）
VITE_USE_MOCK=true npx vite --port 5174     # 启动 mock 演示（admin/operator/viewer，密码任意）
BASE_URL=http://localhost:5174 node scripts/mock-e2e.mjs   # 15 条端到端断言（需 dev server 在跑）
```
