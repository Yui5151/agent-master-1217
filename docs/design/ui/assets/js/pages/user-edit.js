/* 用户编辑（user-edit.html）：骨架注入 + 角色勾选演示 */
(function () {
  "use strict";

  CG.mountChrome({ activeKey: "users", crumbs: ["系统管理", "用户", "zhang.wei"], envLabel: "生产环境 · 运行正常" });

  /* 角色勾选：提示当前角色数（演示） */
  var boxes = document.querySelectorAll(".card input[type=checkbox]");
  boxes.forEach(function (cb) {
    cb.addEventListener("change", function () {
      var n = document.querySelectorAll(".card input[type=checkbox]:checked").length;
      if (cb.checked && cb.closest("label").textContent.indexOf("admin") > -1) {
        CG.toast("已勾选 admin 角色：将拥有全部权限，请谨慎（演示数据）", "warn");
      } else {
        CG.toast("当前已分配 " + n + " 个角色（演示数据）");
      }
    });
  });
})();
