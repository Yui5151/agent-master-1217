/* Agent 管理（agents.html）：列表渲染 + 筛选 + 统计芯片 */
(function () {
  "use strict";

  CG.mountChrome({ activeKey: "agents", crumbs: ["工作台", "Agent 管理"], envLabel: "生产环境 · 运行正常" });

  /* KPI 芯片迷你趋势线 */
  document.querySelectorAll("[data-sparkline]").forEach(function (el) {
    var values = el.getAttribute("data-sparkline").split(",").map(Number);
    el.outerHTML = CG.sparkline(values, 70, 24, "chip-spark");
  });

  /* 模拟数据（与 init_data.py 种子 + 演示数据一致） */
  var AGENTS = [
    { id: 1, name: "产品咨询助手", desc: "基于产品文档库的多轮咨询 Agent", type: "对话型", status: "active", ver: "v2.1", model: "gpt-5.2", calls: 48231, rate: 99.1 },
    { id: 2, name: "合同审查 Agent", desc: "合同条款风险识别与修订建议", type: "分析型", status: "active", ver: "v1.1", model: "claude-opus-5.5", calls: 21477, rate: 97.8 },
    { id: 3, name: "数据周报生成器", desc: "汇总经营数据并生成周报草稿", type: "工作流型", status: "active", ver: "v3.0", model: "gpt-5.2", calls: 18906, rate: 98.4 },
    { id: 4, name: "客服工单摘要", desc: "工单内容摘要与分类打标", type: "分析型", status: "stopped", ver: "v1.4", model: "deepseek-v4", calls: 14382, rate: 96.2 },
    { id: 5, name: "营销文案创作", desc: "多风格营销文案批量生成", type: "创意型", status: "active", ver: "v1.8", model: "claude-opus-5.5", calls: 9046, rate: 95.7 },
    { id: 6, name: "代码助手（内部）", desc: "研发团队的代码审查与解释", type: "对话型", status: "active", ver: "v2.0", model: "gpt-5.2", calls: 7720, rate: 98.9 },
    { id: 7, name: "招聘简历初筛", desc: "简历与岗位匹配度初筛", type: "工作流型", status: "draft", ver: "v0.3", model: "deepseek-v4", calls: 132, rate: 0 },
    { id: 8, name: "舆情监控摘要", desc: "舆情关键词聚类与摘要推送", type: "分析型", status: "draft", ver: "v0.1", model: "gpt-5.2", calls: 0, rate: 0 },
    { id: 9, name: "培训问答机器人", desc: "新员工培训知识问答", type: "对话型", status: "stopped", ver: "v1.0", model: "chenguang-local-7b", calls: 3211, rate: 93.8 },
    { id: 10, name: "报销单审核", desc: "报销单合规性检查", type: "工作流型", status: "draft", ver: "v0.2", model: "deepseek-v4", calls: 46, rate: 0 },
    { id: 11, name: "会议纪要生成", desc: "会议录音转写与纪要整理", type: "创意型", status: "stopped", ver: "v1.2", model: "gpt-5.2", calls: 5104, rate: 94.6 },
    { id: 12, name: "智能客服（旧版）", desc: "V1 客服机器人，待迁移", type: "对话型", status: "error", ver: "v0.9", model: "chenguang-local-7b", calls: 204, rate: 61.5 }
  ];

  var STATUS = {
    active: { cls: "pill ok", label: "运行中" },
    stopped: { cls: "pill idle", label: "已停止" },
    draft: { cls: "pill neutral", label: "草稿" },
    error: { cls: "pill warn", label: "异常" }
  };
  var TTYPE = { "对话型": "tag blue", "分析型": "tag", "工作流型": "tag blue", "创意型": "tag" };

  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;"); }

  function rowHTML(a) {
    var st = STATUS[a.status];
    var running = a.status === "active";
    var rate = a.calls
      ? '<span class="meter"><span class="bar"><i class="' + (a.rate >= 97 ? "ok" : a.rate >= 90 ? "" : "warn") + '" data-w="' + a.rate + '"></i></span><span class="v">' + a.rate.toFixed(1) + "%</span></span>"
      : '<span class="faint">—</span>';
    var actions = "";
    if (a.status !== "draft") {
      actions += running
        ? '<button class="link-act" data-toast="已停止「' + a.name + '」（演示数据）" data-act="stop">' + CG.icon("stop", 13) + " 停止</button>"
        : '<button class="link-act" data-toast="已启动「' + a.name + '」（演示数据）" data-act="start">' + CG.icon("play", 13) + " 启动</button>";
      actions += '<button class="link-act" data-modal-open="m-publish">发布</button>';
      actions += '<button class="link-act" data-nav="agent-detail.html?agent=' + a.id + '">测试</button>';
    }
    actions += '<button class="link-act" data-nav="agent-detail.html?agent=' + a.id + '">详情</button>';
    actions += '<button class="link-act danger" data-modal-open="m-del">删除</button>';

    return (
      '<tr data-nav="agent-detail.html?agent=' + a.id + '">' +
      '<td><div class="cell-main">' + esc(a.name) + "</div><div class=\"cell-sub\">" + esc(a.desc) + "</div></td>" +
      '<td><span class="' + (TTYPE[a.type] || "tag") + '">' + a.type + "</span></td>" +
      '<td><span class="' + st.cls + '" data-status="' + a.status + '">' + st.label + "</span></td>" +
      '<td class="mono small">' + a.ver + "</td>" +
      '<td class="mono small muted">' + a.model + "</td>" +
      '<td class="num">' + (a.calls ? a.calls.toLocaleString("zh-CN") : "0") + "</td>" +
      '<td>' + rate + "</td>" +
      '<td class="right"><span class="row-actions">' + actions + "</span></td>" +
      "</tr>"
    );
  }

  var PAGE_SIZE = 10;
  var page = 1;

  function renderPager(total) {
    var pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (page > pages) page = pages;
    var html = "";
    for (var i = 1; i <= pages; i++) {
      html += '<button class="pg' + (i === page ? " cur" : "") + '" data-page="' + i + '">' + i + "</button>";
    }
    var box = document.getElementById("agent-pager");
    box.innerHTML = html;
    box.querySelectorAll("[data-page]").forEach(function (b) {
      b.addEventListener("click", function () { page = +b.getAttribute("data-page"); render(); });
    });
    var prev = document.getElementById("agent-prev"), next = document.getElementById("agent-next");
    prev.disabled = page <= 1;
    next.disabled = page >= pages;
    document.getElementById("agent-total").textContent = "共 " + total + " 条 · 每页 " + PAGE_SIZE + " 条";
  }

  function render() {
    var kw = document.getElementById("kw").value.trim().toLowerCase();
    var ft = document.getElementById("f-type").value;
    var fs = document.getElementById("f-status").value;
    var list = AGENTS.filter(function (a) {
      if (ft && a.type !== ft) return false;
      if (fs && STATUS[a.status].label !== fs) return false;
      if (kw && (a.name + a.desc + a.model).toLowerCase().indexOf(kw) === -1) return false;
      return true;
    });
    var slice = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    document.getElementById("agent-rows").innerHTML = slice.length
      ? slice.map(rowHTML).join("")
      : '<tr><td colspan="8"><div class="empty"><div>' + CG.icon("search", 30) + "</div>没有符合条件的 Agent，试试调整筛选条件</div></td></tr>";
    renderPager(list.length);
    CG.applyWidths();
  }

  function resetAndRender() { page = 1; render(); }
  ["f-type", "f-status"].forEach(function (id) { document.getElementById(id).addEventListener("change", resetAndRender); });
  document.getElementById("agent-prev").addEventListener("click", function () { if (page > 1) { page--; render(); } });
  document.getElementById("agent-next").addEventListener("click", function () { page++; render(); });
  document.getElementById("kw").addEventListener("input", resetAndRender);
  render();
})();
