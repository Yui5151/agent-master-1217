/* 登录页局部交互：验证码刷新 + 提交演示 */
(function () {
  function refreshCaptcha() {
    var chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
    var s = "";
    for (var i = 0; i < 4; i++) s += chars[Math.floor(Math.random() * chars.length)];
    document.getElementById("captcha-code").textContent = s;
    document.getElementById("captcha").value = "";
    document.getElementById("captcha").focus();
  }
  document.getElementById("captcha-img").addEventListener("click", refreshCaptcha);

  document.getElementById("login-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var btn = document.getElementById("login-submit");
    var cap = document.getElementById("captcha").value.trim();
    if (!cap) { CG.toast("请输入验证码"); document.getElementById("captcha").focus(); return; }
    btn.disabled = true;
    btn.textContent = "正在登录…";
    setTimeout(function () { location.href = "dashboard.html"; }, 650);
  });
})();
