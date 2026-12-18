/* 工具管理（tools.html）：工具列表渲染 + 搜索/筛选 + 详情参数注入 */
(function () {
  "use strict";

  CG.mountChrome({ activeKey: "tools", crumbs: ["工作台", "工具管理"], envLabel: "生产环境 · 运行正常" });

  /* 模拟数据（与 init_data.py 种子一致） */
  var TOOLS = [
    { name: "查询订单", id: "query_order", type: "http_api", status: "ok", calls: 8204, rate: 99.6, ms: 214 },
    { name: "创建工单", id: "tickets.create", type: "builtin", status: "ok", calls: 1932, rate: 100, ms: 62 },
    { name: "实时汇率", id: "fx_rate", type: "http_api", status: "ok", calls: 2210, rate: 98.8, ms: 305 },
    { name: "PDF 解析", id: "parse_pdf", type: "custom_function", status: "ok", calls: 986, rate: 96.4, ms: 1420 },
    { name: "发送企业通知", id: "notify.send", type: "builtin", status: "off", calls: 940, rate: 97.9, ms: 88 },
    { name: "竞品价格查询", id: "price_scan", type: "http_api", status: "off", calls: 0, rate: 0, ms: 0 }
  ];

  var TYPE_LABEL = { builtin: "内置", http_api: "HTTP API", custom_function: "自定义函数" };
  var ST = {
    ok: '<span class="pill ok">已启用</span>',
    off: '<span class="pill idle">已停用</span>'
  };

  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;"); }

  function rateCell(t) {
    if (!t.calls) return '<span class="faint">—</span>';
    var cls = t.rate >= 97 ? "ok" : t.rate >= 90 ? "" : "warn";
    return '<span class="meter"><span class="bar"><i class="' + cls + '" data-w="' + t.rate + '"></i></span><span class="v">' + t.rate.toFixed(1) + "%</span></span>";
  }

  function rowHTML(t) {
    var actions = "";
    if (t.status === "ok") {
      actions += '<button class="link-act" data-toast="工具测试成功 · ' + t.ms + ' ms · 200 OK（演示数据）">测试</button>';
      actions += '<button class="link-act" data-toast="已停用「' + esc(t.name) + '」（演示数据）">停用</button>';
    } else {
      actions += '<button class="link-act" data-toast="已启用「' + esc(t.name) + '」（演示数据）">启用</button>';
    }
    actions += '<button class="link-act" data-detail="' + esc(t.name) + '">配置</button>';
    actions += '<button class="link-act danger" data-toast="工具已删除（演示数据）">删除</button>';

    return (
      '<tr data-detail="' + esc(t.name) + '">' +
      '<td><div class="cell-main">' + esc(t.name) + '</div><div class="cell-sub mono">' + t.id + "</div></td>" +
      '<td><span class="tag' + (t.type === "builtin" ? " blue" : "") + '">' + TYPE_LABEL[t.type] + '</span> <span class="mono small muted">' + t.type + "</span></td>" +
      "<td>" + ST[t.status] + "</td>" +
      '<td class="num">' + (t.calls ? t.calls.toLocaleString("zh-CN") : "0") + "</td>" +
      "<td>" + rateCell(t) + "</td>" +
      '<td class="num">' + (t.ms ? t.ms.toLocaleString("zh-CN") + " ms" : "—") + "</td>" +
      '<td class="right"><span class="row-actions">' + actions + "</span></td>" +
      "</tr>"
    );
  }

  /* 详情模态：随工具名更新端点/函数定义（演示：仅部分工具有端点示例） */
  var ENDPOINTS = {
    "查询订单": {
      ep: "GET https://api.chenguang.internal/open/order/{order_id}",
      def: '{ "name": "query_order", "parameters": { "order_id": { "type": "string", "required": true } } }'
    },
    "实时汇率": {
      ep: "GET https://fx.chenguang.internal/rate?from=USD&to=CNY",
      def: '{ "name": "fx_rate", "parameters": { "from": { "type": "string" }, "to": { "type": "string" } } }'
    }
  };

  function openDetail(name) {
    var dName = document.getElementById("d-name");
    if (dName) dName.textContent = name;
    var e = ENDPOINTS[name];
    var modal = document.getElementById("m-detail");
    if (e && modal) {
      var ep = modal.querySelector(".cell-main.mono");
      if (ep) ep.textContent = e.ep;
      var code = modal.querySelector(".modal-body .code");
      if (code) code.textContent = e.def;
    }
    CG.openModal("m-detail");
  }

  function render() {
    var kw = document.getElementById("kw").value.trim().toLowerCase();
    var ft = document.getElementById("f-type").value;
    var rows = TOOLS.filter(function (t) {
      if (ft && t.type !== ft) return false;
      if (kw && (t.name + t.id + t.type + TYPE_LABEL[t.type]).toLowerCase().indexOf(kw) === -1) return false;
      return true;
    });
    var tbody = document.getElementById("tool-rows");
    tbody.innerHTML = rows.length
      ? rows.map(rowHTML).join("")
      : '<tr><td colspan="7"><div class="empty"><div>' + CG.icon("search", 30) + "</div>没有符合条件的工具</div></td></tr>";
    CG.applyWidths();

    /* 行 / 「配置」按钮 → 详情模态（行内其余按钮由 common.js 的 data-toast 处理） */
    tbody.querySelectorAll("[data-detail]").forEach(function (el) {
      el.addEventListener("click", function (ev) {
        if (ev.target.closest("[data-toast]")) return;
        if (el.tagName === "TR" && ev.target.closest("button")) return; // 按钮有自己的处理器
        openDetail(el.getAttribute("data-detail"));
      });
    });
  }

  document.getElementById("kw").addEventListener("input", render);
  document.getElementById("f-type").addEventListener("change", render);
  render();
})();
