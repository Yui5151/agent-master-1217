/* Agent 详情（agent-detail.html）：页签切换 + 监控图 + 在线测试演示 */
(function () {
  "use strict";

  CG.mountChrome({ activeKey: "agents", crumbs: ["工作台", "Agent 管理", "详情"], envLabel: "生产环境 · 运行正常" });

  /* URL 参数：从列表带 ?agent=id 进入，页头显示对应 Agent（指标沿用演示数据） */
  var AGENT_NAMES = {
    1: ["产品咨询助手", "基于产品文档库的多轮咨询 Agent"], 2: ["合同审查 Agent", "合同条款风险识别与修订建议"],
    3: ["数据周报生成器", "汇总经营数据并生成周报草稿"], 4: ["客服工单摘要", "工单内容摘要与分类打标"],
    5: ["营销文案创作", "多风格营销文案批量生成"], 6: ["代码助手（内部）", "研发团队的代码审查与解释"],
    7: ["招聘简历初筛", "简历与岗位匹配度初筛"], 8: ["舆情监控摘要", "舆情关键词聚类与摘要推送"],
    9: ["培训问答机器人", "新员工培训知识问答"], 10: ["报销单审核", "报销单合规性检查"],
    11: ["会议纪要生成", "会议录音转写与纪要整理"], 12: ["智能客服（旧版）", "V1 客服机器人，待迁移"]
  };
  var agentId = parseInt(new URLSearchParams(location.search).get("agent"), 10);
  if (AGENT_NAMES[agentId] && agentId !== 1) {
    document.getElementById("agent-title-name").textContent = AGENT_NAMES[agentId][0];
    document.getElementById("agent-title-desc").textContent = AGENT_NAMES[agentId][1] + " · 下方配置、版本与指标为「产品咨询助手」的演示数据";
  }

  /* 页签 */
  function showTab(key) {
    document.querySelectorAll("#tabs .tab").forEach(function (t) {
      t.classList.toggle("cur", t.getAttribute("data-tabbtn") === key);
    });
    document.querySelectorAll(".tab-panel").forEach(function (p) {
      p.classList.toggle("show", p.getAttribute("data-panel") === key);
    });
    if (key === "monitor" && !window.__monitorDrawn) {
      window.__monitorDrawn = true;
      var D = CG.charts.colors;
      var labels = ["12-12", "12-13", "12-14", "12-15", "12-16", "12-17", "12-18"];
      CG.charts.line(document.getElementById("chart-calls"), labels, [
        { name: "调用量", color: D.primary, values: [6100, 6800, 7200, 7000, 7600, 6900, 6631] }
      ], { height: 210 });
      CG.charts.line(document.getElementById("chart-latency"), labels, [
        { name: "P50", color: D.primary, values: [2400, 2350, 2600, 2500, 2900, 2700, 2800] },
        { name: "P95", color: D.peri, values: [8200, 8400, 9100, 8800, 9600, 8700, 8900], fill: false }
      ], { height: 210 });
    }
  }
  document.querySelectorAll("#tabs .tab").forEach(function (t) {
    t.addEventListener("click", function () { showTab(t.getAttribute("data-tabbtn")); });
  });
  document.querySelectorAll("[data-tab]").forEach(function (b) {
    b.addEventListener("click", function () { showTab(b.getAttribute("data-tab")); });
  });

  /* 在线测试演示：机器人自动回复 */
  var REPLIES = [
    "好的，已为您查询。订单 <b>CH-20261212-009</b> 预计 12-18 上午送达。<i class=\"muted\">（工具「查询订单」· 检索命中 3 条）</i>",
    "根据知识库《退换货政策》第 4 条：签收后 7 天内可无理由退货。<i class=\"muted\">（引用：产品文档库 / 退换货.pdf · 相似度 0.87）</i>",
    "已为您创建工单 #4198 并同步至售后组，预计 2 小时内响应。<i class=\"muted\">（工具「创建工单」）</i>"
  ];
  var i = 0;
  function send() {
    var input = document.getElementById("test-input");
    var text = input.value.trim();
    if (!text) return;
    var chat = document.getElementById("chat");
    var now = new Date();
    var hh = (now.getHours() < 10 ? "0" : "") + now.getHours() + ":" + (now.getMinutes() < 10 ? "0" : "") + now.getMinutes();
    chat.insertAdjacentHTML("beforeend",
      '<div class="msg user"><div class="ta-r"><div class="who">测试用户 · ' + hh + "</div><div class=\"bubble\">" +
      text.replace(/&/g, "&amp;").replace(/</g, "&lt;") + "</div></div></div>");
    input.value = "";
    setTimeout(function () {
      chat.insertAdjacentHTML("beforeend",
        '<div class="msg bot"><div><div class="who">产品咨询助手 · v2.1</div><div class="bubble">' +
        REPLIES[i++ % REPLIES.length] + "</div></div></div>");
      chat.scrollTop = chat.scrollHeight;
    }, 500);
    chat.scrollTop = chat.scrollHeight;
  }
  document.getElementById("test-send").addEventListener("click", send);
  document.getElementById("test-input").addEventListener("keydown", function (e) {
    if (e.key === "Enter") send();
  });
})();
