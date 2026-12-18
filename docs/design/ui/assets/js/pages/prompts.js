/* Prompt 管理（prompts.html）：列表 + 筛选 + 版本模态 + 预览渲染 */
(function () {
  "use strict";

  CG.mountChrome({ activeKey: "prompts", crumbs: ["工作台", "Prompt 管理"], envLabel: "生产环境 · 运行正常" });

  var PROMPTS = [
    { name: "客服开场白", desc: "对话开场与身份确认", cat: "系统提示词", vars: "language, user_name", ver: "v3", st: "pub", use: 1204 },
    { name: "售后安抚话术", desc: "投诉场景安抚与升级判断", cat: "任务指令", vars: "agent_name, user_issue", ver: "v2", st: "pub", use: 862 },
    { name: "合同风险审查", desc: "合同条款逐条风险打分", cat: "任务指令", vars: "contract_text, role", ver: "v5", st: "pub", use: 640 },
    { name: "RAG 答案合成", desc: "基于检索片段生成引用式回答", cat: "检索增强", vars: "question, chunks", ver: "v4", st: "pub", use: 517 },
    { name: "周报摘要生成", desc: "经营数据周报结构化摘要", cat: "任务指令", vars: "metrics, period", ver: "v2", st: "pub", use: 233 },
    { name: "营销文案（多风格）", desc: "正式 / 活泼 / 极简三风格文案", cat: "任务指令", vars: "product, tone", ver: "v1", st: "pub", use: 24 },
    { name: "舆情情感打标", desc: "舆情文本情感三分类", cat: "系统提示词", vars: "text", ver: "v0", st: "draft", use: 0 },
    { name: "会议纪要整理", desc: "录音转写 → 结构化纪要", cat: "任务指令", vars: "raw_text, participants", ver: "v0", st: "draft", use: 0 }
  ];
  var ST = { pub: '<span class="pill ok">已发布</span>', draft: '<span class="pill neutral">草稿</span>' };

  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;"); }

  function render() {
    var kw = document.getElementById("kw").value.trim().toLowerCase();
    var fc = document.getElementById("f-cat").value;
    var rows = PROMPTS.filter(function (p) {
      if (fc && p.cat !== fc) return false;
      if (kw && (p.name + p.desc + p.vars).toLowerCase().indexOf(kw) === -1) return false;
      return true;
    });
    document.getElementById("prompt-rows").innerHTML = rows.length ? rows.map(function (p) {
      var tags = p.vars.split(",").map(function (v) { return '<span class="tag">' + esc(v.trim()) + "</span>"; }).join("");
      return (
        "<tr>" +
        '<td><div class="cell-main">' + esc(p.name) + '</div><div class="cell-sub">' + esc(p.desc) + "</div></td>" +
        '<td><span class="tag blue">' + p.cat + "</span></td>" +
        "<td>" + tags + "</td>" +
        '<td class="mono small">' + p.ver + "</td>" +
        "<td>" + ST[p.st] + "</td>" +
        '<td class="num">' + (p.use ? p.use.toLocaleString("zh-CN") : "0") + "</td>" +
        '<td class="right"><span class="row-actions">' +
        '<button class="link-act" data-toast="已更新（演示数据）">编辑</button>' +
        (p.st === "pub" ? '<button class="link-act" data-modal-open="m-versions">版本</button>' : '<button class="link-act" data-toast="已发布 v1（演示数据）">发布</button>') +
        '<button class="link-act danger" data-toast="已删除（演示数据）">删除</button>' +
        "</span></td></tr>"
      );
    }).join("") : '<tr><td colspan="7"><div class="empty">没有符合条件的 Prompt</div></td></tr>';

    // 版本模态标题随最近一次操作
    if (kw) {
      var hit = PROMPTS.filter(function (p) { return (p.name + p.vars).toLowerCase().indexOf(kw) > -1; })[0];
      if (hit) document.getElementById("v-prompt-name").textContent = hit.name;
    }
  }
  document.getElementById("kw").addEventListener("input", render);
  document.getElementById("f-cat").addEventListener("change", render);
  render();

  /* 预览渲染 */
  var TEMPLATE = "你是售后客服 {{agent_name}}。用户反馈：{{user_issue}}。\n请按以下结构回复：\n1. 先共情，复述用户问题；\n2. 给出处理方案（引用知识库结论）；\n3. 承诺时限，必要时创建工单。";
  function refreshPreview() {
    var inputs = document.querySelectorAll("#m-preview .form-grid input");
    var name = inputs[0] ? inputs[0].value : "";
    var issue = inputs[1] ? inputs[1].value : "";
    var out = TEMPLATE.replace(/\{\{agent_name\}\}/g, name).replace(/\{\{user_issue\}\}/g, issue);
    var el = document.getElementById("preview-out");
    if (el) el.textContent = out;
  }
  document.querySelectorAll("#m-preview input").forEach(function (i) {
    i.addEventListener("input", refreshPreview);
  });
})();
