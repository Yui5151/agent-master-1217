/* 对话日志（conversations.html）：会话列表渲染 + 搜索/筛选 + 选中回放切换 */
(function () {
  "use strict";

  CG.mountChrome({ activeKey: "conversations", crumbs: ["工作台", "对话日志"], envLabel: "生产环境 · 运行正常" });

  /* 模拟数据 */
  var CONVS = [
    { id: "conv-20261218-0091", agent: "产品咨询助手", user: "customer.wang", time: "14:02", rounds: 2, dur: "1.9 s", ok: true },
    { id: "conv-20261218-0088", agent: "合同审查 Agent", user: "legal.chen", time: "13:47", rounds: 1, dur: "6.2 s", ok: true },
    { id: "conv-20261218-0084", agent: "客服工单摘要", user: "ops.lin", time: "13:21", rounds: 1, dur: "—", ok: false },
    { id: "conv-20261218-0080", agent: "数据周报生成器", user: "admin", time: "11:05", rounds: 3, dur: "4.8 s", ok: true },
    { id: "conv-20261217-0412", agent: "产品咨询助手", user: "customer.liu", time: "12-17 18:33", rounds: 5, dur: "3.4 s", ok: true },
    { id: "conv-20261217-0409", agent: "产品咨询助手", user: "customer.zhao", time: "12-17 17:58", rounds: 4, dur: "2.7 s", ok: true },
    { id: "conv-20261217-0396", agent: "合同审查 Agent", user: "legal.chen", time: "12-17 16:12", rounds: 2, dur: "7.1 s", ok: true },
    { id: "conv-20261216-0281", agent: "营销文案创作", user: "marketing.han", time: "12-16 15:40", rounds: 3, dur: "5.6 s", ok: true }
  ];

  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;"); }

  function itemHTML(c, i) {
    return (
      '<div class="conv-item' + (i === 0 ? " cur" : "") + '" data-id="' + c.id + '">' +
      '<div class="row gap-6"><span class="cell-main conv-agent">' + esc(c.agent) + "</span>" +
      (c.ok ? '<span class="pill ok plain pill-mini">成功</span>' : '<span class="pill warn plain pill-mini">失败</span>') +
      '<span class="spacer"></span><span class="muted small conv-time">' + c.time + "</span></div>" +
      '<div class="mono small muted conv-meta">' + c.id + " · " + esc(c.user) + " · " + c.rounds + " 轮</div>" +
      "</div>"
    );
  }

  /* 回放内容（演示数据）：每个 Agent 一段对话，按所选会话切换 */
  var SCRIPTS = {
    "产品咨询助手": [
      ["u", "我的订单 CH-20261212-009 什么时候发货？"],
      ["b", "您好，订单 <b>CH-20261212-009</b> 已于 12-14 18:30 出库，承运方为顺丰速运，预计 12-18 上午送达。<i class=\"muted\">（工具「查询订单」）</i>"],
      ["u", "那如果地址写错了能改吗？"],
      ["b", "已为您创建工单 #4198 转售后组处理，预计 2 小时内响应。<i class=\"muted\">（工具「创建工单」· 知识库命中《退换货政策》第 4 条）</i>"]
    ],
    "合同审查 Agent": [
      ["u", "请审查这份采购合同的付款条款。"],
      ["b", "第 5.2 条约定「验收后 90 日内付款」，超出公司 60 日账期标准，建议修订为 60 日。<i class=\"muted\">（知识库命中《合同条款库》相似度 0.91）</i>"]
    ],
    "客服工单摘要": [
      ["u", "为工单 #4182 生成摘要。"],
      ["b", "模型响应超时，本次未生成摘要。<i class=\"muted\">（失败 · 模型超时，可重试）</i>"]
    ],
    "数据周报生成器": [
      ["u", "生成本周经营周报草稿。"],
      ["b", "已生成周报草稿：本周调用 8.4 万次，环比上升 6.2%，费用 ¥ 9,180。<i class=\"muted\">（工具「查询经营数据」）</i>"]
    ],
    "营销文案创作": [
      ["u", "为冬季促销写三版文案。"],
      ["b", "已生成正式、活泼、极简三版文案，共 3 条，可在左侧切换查看。<i class=\"muted\">（Prompt「营销文案（多风格）」v1）</i>"]
    ]
  };
  function showReplay(c) {
    var t = document.getElementById("replay-title");
    if (t) t.innerHTML = "会话回放 <span class='hint'>" + esc(c.id) + "</span>";
    var chat = document.getElementById("replay-chat");
    if (!chat) return;
    var script = SCRIPTS[c.agent] || SCRIPTS["产品咨询助手"];
    chat.innerHTML = script.map(function (line, i) {
      var isUser = line[0] === "u";
      var who = isUser ? esc(c.user) + " · " + c.time : esc(c.agent) + " · " + c.time;
      return '<div class="msg ' + (isUser ? "user" : "bot") + '"><div class="' + (isUser ? "ta-r" : "") + '">' +
        '<div class="who">' + who + "</div><div class=\"bubble\">" + line[1] + "</div></div></div>";
    }).join("");
  }

  function render() {
    var kw = document.getElementById("kw").value.trim().toLowerCase();
    var fa = document.getElementById("f-agent").value;
    var rows = CONVS.filter(function (c) {
      if (fa && c.agent !== fa) return false;
      if (kw && (c.id + c.agent + c.user).toLowerCase().indexOf(kw) === -1) return false;
      return true;
    });
    document.getElementById("conv-list").innerHTML = rows.length
      ? rows.map(itemHTML).join("")
      : '<div class="empty">没有符合条件的会话</div>';

    document.querySelectorAll(".conv-item").forEach(function (el) {
      el.addEventListener("click", function () {
        document.querySelectorAll(".conv-item").forEach(function (x) { x.classList.remove("cur"); });
        el.classList.add("cur");
        var c = CONVS.filter(function (x) { return x.id === el.getAttribute("data-id"); })[0];
        showReplay(c);
        CG.toast("已加载会话 " + c.id + "（演示数据）");
      });
    });
  }

  document.getElementById("kw").addEventListener("input", render);
  document.getElementById("f-agent").addEventListener("change", render);
  render();
})();
