/* 模型管理（models.html）：页签 + 模型列表渲染 + 搜索 */
(function () {
  "use strict";

  CG.mountChrome({ activeKey: "models", crumbs: ["工作台", "模型管理"], envLabel: "生产环境 · 运行正常" });

  function showTab(key) {
    document.querySelectorAll("#tabs .tab").forEach(function (t) {
      t.classList.toggle("cur", t.getAttribute("data-tabbtn") === key);
    });
    document.querySelectorAll(".tab-panel").forEach(function (p) {
      p.classList.toggle("show", p.getAttribute("data-panel") === key);
    });
  }
  document.querySelectorAll("#tabs .tab").forEach(function (t) {
    t.addEventListener("click", function () { showTab(t.getAttribute("data-tabbtn")); });
  });

  var MODELS = [
    { name: "gpt-5.2", id: "gpt-5.2", prov: "OpenAI 官方", ctx: "128K", in: 11.02, out: 36.74, cap: "对话 / 工具 / 视觉", status: "ok", def: true },
    { name: "gpt-5.2-mini", id: "gpt-5.2-mini", prov: "OpenAI 官方", ctx: "128K", in: 1.10, out: 4.41, cap: "对话 / 工具", status: "ok", def: false },
    { name: "claude-opus-5.5", id: "claude-opus-5.5", prov: "Anthropic", ctx: "200K", in: 21.00, out: 105.00, cap: "对话 / 工具", status: "ok", def: false },
    { name: "claude-sonnet-5.5", id: "claude-sonnet-5.5", prov: "Anthropic", ctx: "200K", in: 5.25, out: 26.25, cap: "对话 / 工具", status: "ok", def: false },
    { name: "deepseek-v4", id: "deepseek-v4", prov: "DeepSeek", ctx: "64K", in: 0.99, out: 2.47, cap: "对话", status: "ok", def: false },
    { name: "deepseek-v4-lite", id: "deepseek-v4-lite", prov: "DeepSeek", ctx: "64K", in: 0.28, out: 0.42, cap: "对话", status: "idle", def: false },
    { name: "text-embedding-v4", id: "text-embedding-v4", prov: "OpenAI 官方", ctx: "8K", in: 0.70, out: 0, cap: "嵌入", status: "ok", def: false },
    { name: "chenguang-local-7b", id: "chenguang-local-7b", prov: "本地推理服务", ctx: "32K", in: 0, out: 0, cap: "对话 / 工具", status: "idle", def: false },
    { name: "gpt-4o（退役）", id: "gpt-4o", prov: "OpenAI 官方", ctx: "128K", in: 4.40, out: 11.00, cap: "对话 / 视觉", status: "err", def: false }
  ];

  var ST = {
    ok: '<span class="pill ok">启用</span>',
    idle: '<span class="pill idle">停用</span>',
    err: '<span class="pill warn">异常</span>'
  };

  function render() {
    var kw = document.getElementById("kw").value.trim().toLowerCase();
    var rows = MODELS.filter(function (m) {
      if (!kw) return true;
      return (m.name + m.id + m.prov).toLowerCase().indexOf(kw) > -1;
    });
    document.getElementById("model-rows").innerHTML = rows.length ? rows.map(function (m) {
      var cap = m.cap.split(" / ").map(function (c) { return '<span class="tag">' + c + "</span>"; }).join("");
      var priceIn = m.in ? "¥ " + m.in.toFixed(2) : "免费";
      var priceOut = m.out ? "¥ " + m.out.toFixed(2) : "—";
      return (
        "<tr>" +
        '<td><div class="cell-main">' + m.name + (m.def ? ' <span class="pill info plain">默认</span>' : "") + '</div><div class="cell-sub mono">' + m.id + "</div></td>" +
        "<td>" + m.prov + "</td>" +
        '<td class="num">' + m.ctx + "</td>" +
        '<td class="num">' + priceIn + "</td>" +
        '<td class="num">' + priceOut + "</td>" +
        "<td>" + cap + "</td>" +
        "<td>" + ST[m.status] + "</td>" +
        '<td class="right"><span class="row-actions">' +
        '<button class="link-act" data-toast="模型测试通过（演示数据）">测试</button>' +
        '<button class="link-act" data-toast="模型已更新（演示数据）">编辑</button>' +
        (m.status === "idle"
          ? '<button class="link-act" data-toast="已启用「' + m.name + '」（演示数据）">启用</button>'
          : '<button class="link-act" data-toast="已停用「' + m.name + '」（演示数据）">停用</button>') +
        "</span></td></tr>"
      );
    }).join("") : '<tr><td colspan="8"><div class="empty">没有符合条件的模型</div></td></tr>';
  }
  document.getElementById("kw").addEventListener("input", render);
  render();
})();
