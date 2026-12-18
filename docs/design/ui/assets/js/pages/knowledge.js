/* 知识库（knowledge.html）：搜索 + 分段选项切换 */
(function () {
  "use strict";

  CG.mountChrome({ activeKey: "knowledge", crumbs: ["工作台", "知识库"], envLabel: "生产环境 · 运行正常" });

  /* 顶部知识库表格搜索（按名称过滤） */
  var kw = document.getElementById("kw");
  var kbTable = document.querySelectorAll(".table-body table.data")[0];
  if (kw && kbTable) {
    kw.addEventListener("input", function () {
      var q = kw.value.trim().toLowerCase();
      kbTable.querySelectorAll("tbody tr").forEach(function (tr) {
        tr.style.display = !q || tr.textContent.toLowerCase().indexOf(q) > -1 ? "" : "none";
      });
    });
  }
})();
