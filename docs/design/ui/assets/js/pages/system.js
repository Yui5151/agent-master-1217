/* 系统管理（system.html）：页签（含 #users/#roles/#permissions 锚点）+ 用户/权限列表渲染 */
(function () {
  "use strict";

  CG.mountChrome({ activeKey: "system", crumbs: ["系统管理", "用户"], envLabel: "生产环境 · 运行正常" });
  /* 面包屑与侧栏高亮随后由 showTab 按当前页签同步 */

  /* 模拟数据（与 init_data.py 角色/权限种子一致） */
  var USERS = [
    { name: "admin", email: "admin@example.com", roles: "admin", enabled: true, created: "2026-06-01", super: true },
    { name: "operator.zhaomin", email: "zhaomin@chenguang.com", roles: "operator", enabled: true, created: "2026-06-02" },
    { name: "operator.sun", email: "sun.hai@chenguang.com", roles: "operator", enabled: true, created: "2026-07-14" },
    { name: "viewer.qian", email: "qian.yue@chenguang.com", roles: "viewer", enabled: true, created: "2026-08-09" },
    { name: "viewer.song", email: "song.ji@chenguang.com", roles: "viewer", enabled: false, created: "2026-09-20" },
    { name: "zhang.wei", email: "zhang.wei@chenguang.com", roles: "operator", enabled: true, created: "2026-12-15" }
  ];

  var ROLE_PILL = {
    admin: '<span class="pill info">admin</span>',
    operator: '<span class="pill info">operator</span>',
    viewer: '<span class="pill neutral">viewer</span>'
  };

  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;"); }

  function renderUsers() {
    var kw = (document.getElementById("kw-user").value || "").trim().toLowerCase();
    var rows = USERS.filter(function (u) {
      return !kw || (u.name + u.email).toLowerCase().indexOf(kw) > -1;
    });
    document.getElementById("user-rows").innerHTML = rows.length ? rows.map(function (u) {
      return (
        '<tr data-nav="user-edit.html">' +
        '<td><div class="cell-main">' + esc(u.name) + (u.super ? ' <span class="pill ok plain pill-inline">超级管理员</span>' : "") + '</div></td>' +
        '<td class="mono small muted">' + esc(u.email) + "</td>" +
        "<td>" + ROLE_PILL[u.roles] + "</td>" +
        "<td>" + (u.enabled ? '<span class="pill ok">已启用</span>' : '<span class="pill idle">已停用</span>') + "</td>" +
        '<td class="mono small muted">' + u.created + "</td>" +
        '<td class="right"><span class="row-actions">' +
        '<button class="link-act" data-nav="user-edit.html">编辑</button>' +
        '<button class="link-act" data-modal-open="m-assign" data-assign="' + esc(u.name) + '" data-role="' + u.roles + '">分配角色</button>' +
        '<button class="link-act danger" data-toast="用户已停用/启用（演示数据）">' + (u.enabled ? "停用" : "启用") + "</button>" +
        "</span></td></tr>"
      );
    }).join("") : '<tr><td colspan="6"><div class="empty">没有符合条件的用户</div></td></tr>';
  }
  document.getElementById("kw-user").addEventListener("input", renderUsers);
  renderUsers();

  /* 分配角色：按该用户当前角色预选；弹窗由 data-modal-open 打开（事件委托，筛选后仍生效） */
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-assign]");
    if (!b) return;
    document.getElementById("assign-user").textContent = b.getAttribute("data-assign");
    var current = b.getAttribute("data-role");
    document.querySelectorAll("[data-assign-role]").forEach(function (cb) {
      cb.checked = cb.value === current;
    });
  });

  /* 权限列表（PRD V2 5.1 权威表：22 个模块码 + tool:manage + *:* 共 24 条） */
  var PERMS = [
    ["user:list", "查看用户", "用户查询/详情/搜索", 2],
    ["user:create", "创建用户", "新建用户", 1],
    ["user:update", "修改用户", "编辑用户信息", 1],
    ["user:delete", "删除用户", "删除用户", 1],
    ["role:list", "查看角色", "角色查询/详情", 3],
    ["role:create", "创建角色", "新建角色", 1],
    ["role:update", "修改角色", "编辑角色", 1],
    ["role:delete", "删除角色", "删除角色", 1],
    ["role:assign", "分配角色/权限", "给用户分配角色、给角色分配权限", 1],
    ["permission:list", "查看权限", "权限查询", 3],
    ["permission:manage", "管理权限", "权限增删改", 1],
    ["agent:list", "查看 Agent", "列表/详情/版本列表", 3],
    ["agent:manage", "管理 Agent", "创建/更新/删除/启停/发布/回滚", 2],
    ["model:list", "查看模型", "列表/详情", 3],
    ["model:manage", "管理模型", "增删改", 1],
    ["provider:list", "查看供应商", "列表/详情", 3],
    ["provider:manage", "管理供应商", "增删改/测试连接", 1],
    ["prompt:list", "查看 Prompt", "列表/详情/版本列表", 3],
    ["prompt:manage", "管理 Prompt", "创建/更新/删除/发布/回滚", 1],
    ["knowledge:list", "查看知识库", "知识库/文档/分段查询", 3],
    ["knowledge:manage", "管理知识库", "文档上传/分段/检索测试", 2],
    ["tool:list", "查看工具", "列表/详情", 3]
  ];
  /* 角色授权矩阵（§5.2）：admin=*:*(24) operator=8 viewer=9（全部 *:list） */
  PERMS.push(["tool:manage", "管理工具", "注册/更新/删除/启停/测试", 2]);
  PERMS.push(["*:*", "全量权限", "命中所有权限码（仅授给管理型角色）", 1]);

  function renderPerms() {
    var kw = (document.getElementById("kw-perm").value || "").trim().toLowerCase();
    var rows = PERMS.filter(function (p) {
      return !kw || (p[0] + p[1] + p[2]).toLowerCase().indexOf(kw) > -1;
    });
    document.getElementById("perm-rows").innerHTML = rows.length ? rows.map(function (p) {
      var wc = p[0] === "*:*";
      return (
        "<tr>" +
        '<td class="mono small' + (wc ? " perm-wildcard" : "") + '">' + p[0] + "</td>" +
        "<td>" + p[1] + "</td>" +
        '<td class="cell-desc">' + p[2] + "</td>" +
        '<td class="num">' + p[3] + "</td>" +
        '<td class="right"><span class="row-actions"><button class="link-act" data-toast="权限已更新（演示数据）">编辑</button>' +
        (wc ? "" : '<button class="link-act danger" data-toast="内置权限不可删除" data-toast-type="warn">删除</button>') +
        "</span></td></tr>"
      );
    }).join("") : '<tr><td colspan="5"><div class="empty">没有符合条件的权限码</div></td></tr>';
  }
  document.getElementById("kw-perm").addEventListener("input", renderPerms);
  renderPerms();

  /* 页签切换 + #users / #roles / #permissions 锚点；同步面包屑与侧栏高亮 */
  var TAB_TITLES = { users: "用户", roles: "角色", permissions: "权限" };
  function showTab(key, push) {
    document.querySelectorAll("#tabs .tab").forEach(function (t) {
      t.classList.toggle("cur", t.getAttribute("data-tabbtn") === key);
    });
    document.querySelectorAll(".tab-panel").forEach(function (p) {
      p.classList.toggle("show", p.getAttribute("data-panel") === key);
    });
    var crumb = document.querySelector("#topbar .breadcrumb .cur");
    if (crumb) crumb.textContent = TAB_TITLES[key] || key;
    document.querySelectorAll("#sidebar .side-item[data-key]").forEach(function (a) {
      var k = a.getAttribute("data-key");
      a.classList.toggle("active", k === key || (k === "system" && TAB_TITLES[key]));
    });
    document.title = TAB_TITLES[key] + " · 辰光 Agent 平台";
    if (push) history.replaceState(null, "", "#" + key);
  }
  document.querySelectorAll("#tabs .tab").forEach(function (t) {
    t.addEventListener("click", function () { showTab(t.getAttribute("data-tabbtn"), true); });
  });
  var initHash = (location.hash || "#users").replace("#", "");
  if (TAB_TITLES[initHash]) showTab(initHash, false);
  window.addEventListener("hashchange", function () {
    var h = location.hash.replace("#", "");
    if (TAB_TITLES[h]) showTab(h, false);
  });
})();
