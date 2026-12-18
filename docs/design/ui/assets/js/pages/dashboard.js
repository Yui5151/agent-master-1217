/* 工作台（dashboard.html）：骨架 + KPI 迷你线 + 趋势图 + Agent 排行 */
(function () {
  "use strict";

  CG.mountChrome({
    activeKey: "dashboard",
    crumbs: ["工作台"],
    envLabel: "生产环境 · 运行正常"
  });

  var D = CG.charts.colors;

  /* KPI 迷你趋势线 */
  document.querySelectorAll("[data-spark]").forEach(function (el) {
    el.outerHTML = CG.sparkline(el.getAttribute("data-spark").split(",").map(Number));
  });

  /* 7 日调用趋势 */
  var labels = ["12-12", "12-13", "12-14", "12-15", "12-16", "12-17", "12-18"];
  CG.charts.line(
    document.getElementById("chart-trend"),
    labels,
    [
      { name: "成功调用", color: D.primary, values: [10420, 9860, 11230, 10890, 12150, 11830, 12402] },
      { name: "失败调用", color: D.warn, values: [310, 280, 395, 300, 340, 420, 445], fill: false },
      { name: "上周同期", color: D.dash, values: [9800, 9400, 10100, 9900, 10400, 10200, 11050], fill: false, dashed: true }
    ],
    { height: 238 }
  );

  /* Agent 排行（7 日调用量） */
  var ranks = [
    { n: "产品咨询助手", v: 48231 },
    { n: "合同审查 Agent", v: 21477 },
    { n: "数据周报生成器", v: 18906 },
    { n: "客服工单摘要", v: 14382 },
    { n: "营销文案创作", v: 9046 }
  ];
  var max = ranks[0].v;
  document.getElementById("rank-list").innerHTML = ranks
    .map(function (r, i) {
      var pct = Math.round((r.v / max) * 100);
      return (
        '<div class="rank-row">' +
        '<span class="idx' + (i < 3 ? " top" : "") + '">' + (i + 1) + "</span>" +
        '<div class="n n-link" data-nav="agent-detail.html">' + r.n + "</div>" +
        '<div class="v">' + CG.fmtNum(r.v) + " 次</div>" +
        '<div class="bar"><i data-w="' + pct + '"></i></div>' +
        "</div>"
      );
    })
    .join("");
})();
