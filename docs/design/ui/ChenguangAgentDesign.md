# 辰光 Agent 平台 · UI 原型设计文档

> 适用范围：`docs/design/ui/` 下的静态原型（HTML + CSS + JS + PNG）。
> 依据：`docs/PROJECT_SPEC.md`（平台总览）、`docs/prd/PROJECT_SPEC_V2.md`（RBAC 访问控制）、`docs/design/plans/`（11 个模块设计计划书）。
> 文档版本：v1.0　日期：2026-12-18

---

## 1. 设计方向

**商用科技主题，淡蓝色体系。** 全套原型不使用红色、粉红及另类颜色；警示与删除类动作统一使用琥珀色，成功使用绿色，停用与草稿使用灰蓝色。

平台的使用者是每天管理智能体的运营与研发人员，页面的首要任务是让信息可快速定位、可放心操作。因此整体克制：深海军蓝侧栏提供稳定的导航锚点，内容区以浅蓝灰为底、白色卡片承载内容，唯一的强调元素是"破晓"渐变（品牌标识、选中态下划线）。

## 2. 设计系统

| 维度 | 设计决策 |
|------|----------|
| 主色 | `#2F6BDB` 科技蓝（主按钮、链接、选中态） |
| 深海军 | `#0C1B3D` 侧栏背景；`#14213D` 深蓝墨用于主文字 |
| 辅助色 | `#6F9CF0` 长春花蓝、`#45B6D6` 青（图表第二、三色） |
| 语义色 | 成功 `#1F9D6B`、警示 `#B9790F`（琥珀，替代红色）、停用 `#7D8BA3` |
| 中性色 | 页面底 `#F2F5FA`、描边 `#E4EAF3`、次要文字 `#7A8AA8` |
| 字体 | 正文 `"Segoe UI", "Microsoft YaHei", system-ui`；代码与版本号使用 Consolas 等宽字体 |
| 字号 | 正文 13.5px、页面标题 19px、卡片标题 14.5px、KPI 数值 25–27px、辅助说明 12px |
| 圆角与阴影 | 卡片 10px、按钮与输入框 7px；卡片使用低对比度蓝色调阴影 |
| 栅格 | 侧栏固定 240px；内容区最大宽度 1520px；两栏与三栏卡片栅格，1100px 以下折叠为单列 |

完整的颜色变量见 [style.css](assets/css/style.css) 顶部的 `:root` 声明。

## 3. 页面结构

```
┌──────────┬─────────────────────────────────────┐
│          │ 面包屑            环境状态 · 原型索引 │
│  侧栏    ├─────────────────────────────────────┤
│  品牌    │ 页面标题 + 说明          页面操作按钮 │
│  总览    │ KPI 统计条（单卡片 + 竖分隔）         │
│  资源管理│ 图表 / 列表 / 表单                   │
│  系统    │                                     │
│          │                                     │
│  用户    │                                     │
└──────────┴─────────────────────────────────────┘
```

- **侧栏**：按"总览 / 资源管理 / 系统"三组组织，每个菜单右侧标注所需权限码（如 `agent:list`），与 RBAC 门禁一一对应。"系统管理"下的用户、角色、权限为缩进子项。
- **顶栏**：面包屑定位当前页面，右侧显示环境状态与原型索引入口。
- **KPI 统计条**：四项指标合并在一张卡片内，用竖线分隔，避免四张同款卡片堆叠。
- **表格**：行悬停时才显示操作按钮，降低误触；点击整行进入详情。

## 4. 页面清单（13 个）

| 序号 | 页面 | 文件 | 内容 | 权限码 |
|---|---|---|---|---|
| 01 | 原型索引 | [index.html](index.html) | 设计色板、使用说明、全部页面入口与截图 | — |
| 02 | 登录 | [login.html](login.html) | 验证码登录、品牌叙事、演示账号 admin / 123456 | 公开接口 |
| 03 | 工作台 | [dashboard.html](dashboard.html) | 核心指标、7 日调用趋势、Agent 排行、待办事项、系统事件 | 登录即可 |
| 04 | Agent 管理 | [agents.html](agents.html) | Agent 列表、搜索筛选、创建 / 发布 / 删除 | `agent:list` / `agent:manage` |
| 05 | Agent 详情 | [agent-detail.html](agent-detail.html) | 配置概览、版本时间线与回滚、监控、在线测试 | `agent:list` / `agent:manage` |
| 06 | 模型管理 | [models.html](models.html) | 模型列表、供应商页签、模型测试 | `model:*` / `provider:*` |
| 07 | Prompt 管理 | [prompts.html](prompts.html) | 模板列表、变量声明、版本历史、预览渲染 | `prompt:list` / `prompt:manage` |
| 08 | 知识库 | [knowledge.html](knowledge.html) | 知识库列表、文档处理状态、分段策略、检索测试 | `knowledge:list` / `knowledge:manage` |
| 09 | 工具管理 | [tools.html](tools.html) | 内置 / HTTP API / 自定义函数、详情与测试 | `tool:list` / `tool:manage` |
| 10 | 对话日志 | [conversations.html](conversations.html) | 会话列表、回放、调用链路（检索 / 工具 / 模型） | 登录即可 |
| 11 | 数据统计 | [analytics.html](analytics.html) | 用量与费用趋势、模型占比、效果评估 | 登录即可 |
| 12 | 系统管理 | [system.html](system.html) | 用户 / 角色 / 权限三页签、授权矩阵（另附[角色](assets/images/system-roles.png)、[权限](assets/images/system-permissions.png)页签截图） | `user:*` / `role:*` / `permission:*` |
| 13 | 用户编辑 | [user-edit.html](user-edit.html) | 编辑资料、分配角色、账号状态（`PUT /users/{id}`） | `user:update` / `role:assign` |

> 说明：用户在任务中引用的 `docs/prd/PROJECT_SPEC_V3.md` 在仓库中不存在。PRD §九 将"智能助手"列为 V3 占位，本期不做设计，因此本原型依据现有的 V1 总览与 V2.1 RBAC 规格绘制。

## 5. 文件组织

```
docs/design/ui/
├── index.html … user-edit.html      # 13 个页面，只含结构，不含内联样式与脚本
├── ChenguangAgentDesign.md          # 本文档
└── assets/
    ├── css/style.css                # 全部样式（变量、组件、页面级类）
    ├── js/common.js                 # 侧栏与顶栏、模态、toast、canvas 图表、通用交互
    ├── js/pages/<页面>.js           # 各页面的模拟数据与局部交互
    └── images/<页面>.png            # 每页一张 1920×1280 截图（另有 system-roles / system-permissions 两张页签截图）
```

- **样式与脚本完全独立**：HTML 文件通过 `<link>` 与 `<script src>` 引入外部文件，页面内没有 `<style>`、内联 `style` 属性或内联脚本。
- **零依赖**：图标为内联 SVG，图表用原生 canvas 绘制，不加载任何外部资源，直接双击 HTML 即可打开。
- **模拟数据**：各页面的数据写在对应的 `js/pages/*.js` 中，演示账号与内置角色同 `init_data.py` 保持一致。

## 6. 交互说明

| 场景 | 交互 |
|------|------|
| 页面跳转 | 侧栏菜单、面包屑、表格行、页内链接均已连通；登录成功后进入工作台 |
| 页签切换 | 系统管理的三个页签支持 `#users` / `#roles` / `#permissions` 锚点直达，切换时面包屑与侧栏高亮同步 |
| 分页 | Agent 列表每页 10 条，可翻页；搜索或筛选后回到第 1 页 |
| 搜索与筛选 | Agent、模型、Prompt、工具、用户、权限、会话列表均可按关键字实时过滤 |
| 模态框 | 新建、发布、删除确认、授权矩阵等；点击遮罩、右上角关闭或按 Esc 关闭 |
| 演示动作 | 写操作类按钮以 toast 提示"演示数据"，不产生真实修改 |
| 在线测试 | Agent 详情的测试页签可输入问题并收到模拟回复 |
| 版本与回滚 | Agent 详情的版本时间线、Prompt 的版本历史展示回滚入口 |

## 7. 可访问性与适配

- 文字与背景对比度按 WCAG AA（≥ 4.5:1）选取。
- 按钮与链接有可见的键盘焦点样式。
- 开启 `prefers-reduced-motion` 时关闭过渡与动画。
- 900px 以下侧栏转为顶部横向导航，登录页隐藏品牌区。

## 8. 重新生成截图

截图由 Edge 无头模式在 1920×1280 视口下逐页生成，命令如下（在仓库根目录执行）：

```bash
for f in docs/design/ui/*.html; do
  "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" --headless=new --disable-gpu \
    --hide-scrollbars --force-device-scale-factor=1 --window-size=1920,1280 --virtual-time-budget=4000 \
    --screenshot="$(pwd)/docs/design/ui/assets/images/$(basename "${f%.html}").png" "file:///$(pwd)/$f"
done
```
