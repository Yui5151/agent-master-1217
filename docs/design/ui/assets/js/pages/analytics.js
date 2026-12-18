/* 数据统计（analytics.html）：堆叠柱状（用量）+ 折线（费用）+ 环形（模型占比）+ Agent 排行 */
(function () {
  "use strict";

  CG.mountChrome({ activeKey: "analytics", crumbs: ["工作台", "数据统计"], envLabel: "生产环境 · 运行正常" });

  /* 统计区间切换：提示演示数据 */
  document.querySelectorAll(".page-actions [data-seg]").forEach(function (seg) {
    seg.addEventListener("click", function (ev) {
      if (ev.target.closest("button")) CG.toast("已切换统计区间（演示数据）");
    });
  });

  var D = CG.charts.colors;
  /* 近 30 日按 3 日抽样展示 10 个点：11-19 … 12-16 */
  var labels = ["11-19", "11-22", "11-25", "11-28", "12-01", "12-04", "12-07", "12-10", "12-13", "12-16"];

  /* 调用量：成功 + 失败 堆叠 */
  CG.charts.bars(
    document.getElementById("chart-usage"),
    labels,
    [
      { name: "成功", color: D.primary, values: [10420, 11860, 12300, 11540, 13200, 12800, 14150, 13600, 15240, 14402] },
      { name: "失败", color: D.warn, values: [310, 420, 356, 380, 512, 445, 402, 468, 531, 496] }
    ],
    { height: 236, stacked: true }
  );

  /* 费用：日费用 + 7 日均线（折线） */
  var cost = [980, 1150, 1080, 1240, 1310, 1260, 1420, 1380, 1560, 1486];
  var ma = cost.map(function (_, i, arr) {
    var win = arr.slice(Math.max(0, i - 2), i + 1);
    return Math.round(win.reduce(function (a, b) { return a + b; }, 0) / win.length);
  });
  CG.charts.line(
    document.getElementById("chart-cost"),
    labels,
    [
      { name: "日费用", color: D.cyan, values: cost },
      { name: "7 日均线", color: D.dash, values: ma, fill: false, dashed: true }
    ],
    { height: 236 }
  );

  /* 模型占比（环形 + 图例） */
  var share = [
    { name: "gpt-5.2", value: 76.1, color: D.primary },
    { name: "claude-opus-5.5", value: 7.1, color: D.cyan },
    { name: "gpt-5.2-mini", value: 5.9, color: D.peri },
    { name: "text-embedding-v4", value: 10.8, color: D.slate },
    { name: "本地（不计费）", value: 0.1, color: "#d5dfef" }
  ];
  CG.charts.donut(document.getElementById("chart-model-share"), share, {
    height: 190,
    centerLabel: "100%",
    centerSub: "费用占比"
  });
  document.getElementById("model-share-legend").innerHTML = share.map(function (s) {
    return '<span><i data-bg="' + s.color + '"></i>' + s.name + " " + s.value + "%</span>";
  }).join("");

  /* Agent 用量排行（Token） */
  var ranks = [
    { n: "产品咨询助手", v: 48231 },
    { n: "合同审查 Agent", v: 21477 },
    { n: "数据周报生成器", v: 18906 },
    { n: "客服工单摘要", v: 14382 },
    { n: "营销文案创作", v: 9046 }
  ];
  var max = ranks[0].v;
  document.getElementById("agent-rank").innerHTML = ranks.map(function (r, i) {
    var pct = Math.round((r.v / max) * 100);
    return (
      '<div class="rank-row">' +
      '<span class="idx' + (i < 3 ? " top" : "") + '">' + (i + 1) + "</span>" +
      '<div class="n">' + r.n + "</div>" +
      '<div class="v">' + CG.fmtNum(r.v) + " 次</div>" +
      '<div class="bar"><i data-w="' + pct + '"></i></div>' +
      "</div>"
    );
  }).join("");
})();
