/* ============================================================
 * 辰光 Agent 平台 · UI 原型 — 共享脚本
 * 职责：侧栏/顶栏骨架注入、模态、toast、canvas 图表、演示交互
 * 页面级脚本：assets/js/pages/<page>.js
 * ============================================================ */
(function (global) {
  "use strict";

  /* ---------- 图标（stroke 风格，随 currentColor） ---------- */
  var P = {
    dashboard: '<rect x="3" y="3" width="7.5" height="9" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="5.5" rx="1.5"/><rect x="13.5" y="12" width="7.5" height="9" rx="1.5"/><rect x="3" y="15.5" width="7.5" height="5.5" rx="1.5"/>',
    agent: '<circle cx="12" cy="8" r="4.2"/><path d="M5.5 21c.6-3.4 3.2-5.4 6.5-5.4s5.9 2 6.5 5.4"/><path d="M12 3.8V2.2M9.6 4.6 8.4 3.4M14.4 4.6l1.2-1.2"/>',
    model: '<rect x="5" y="5" width="14" height="14" rx="2.5"/><path d="M9.5 9.5h5v5h-5zM2.5 9.5H5M2.5 14.5H5M19 9.5h2.5M19 14.5h2.5M9.5 2.5V5M14.5 2.5V5M9.5 19v2.5M14.5 19v2.5"/>',
    prompt: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v8A1.5 1.5 0 0 1 18.5 15H12l-4 4v-4H5.5A1.5 1.5 0 0 1 4 13.5z"/><path d="M8 8.5h8M8 11.5h5"/>',
    knowledge: '<path d="M4 6.5c2.8-1.8 5.2-1.8 8 0 2.8-1.8 5.2-1.8 8 0V17c-2.8-1.8-5.2-1.8-8 0-2.8-1.8-5.2-1.8-8 0z"/><path d="M4 6.5V17M20 6.5V17M12 6.5V17"/>',
    tool: '<path d="M14.5 6.5a4 4 0 0 0-5.6 4.6L3.5 16.5l4 4 5.4-5.4a4 4 0 0 0 4.6-5.6l-2.8 2.8-2.5-.5-.5-2.5z"/>',
    conversation: '<path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-4 4z"/><path d="M8 8h8M8 11h5"/>',
    analytics: '<path d="M4 20h16"/><path d="M7 20v-6.5M11.5 20V8.5M16 20v-9.5M20.5 20V5.5" stroke-linecap="round"/>',
    system: '<path d="M12 3l7 2.8v5.4c0 4.5-3 7.7-7 9.3-4-1.6-7-4.8-7-9.3V5.8z"/><path d="M9.2 12l2 2 3.6-3.9"/>',
    user: '<circle cx="10" cy="8" r="3.4"/><path d="M4.5 20c.8-3.3 3-4.9 5.5-4.9S15.7 16.7 16.5 20"/><path d="M17.5 4.6a3.4 3.4 0 0 1 0 6.6M17.2 15.3c2 .5 3.5 1.9 4 4.7"/>',
    role: '<path d="M5.5 17V7.5L12 4l6.5 3.5V17"/><path d="M9.5 21v-4h5v4"/><path d="M5.5 17l2-1.5h5l2 1.5"/>',
    permission: '<circle cx="8.5" cy="14" r="4.5"/><path d="M11.8 10.7 20 2.5M16 4.5l3 3M13.5 7l2 2"/>',
    logout: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 8l-4 4 4 4M6 12h9"/>',
    plus: '<path d="M12 5.5v13M5.5 12h13"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.2-4.2"/>',
    close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    chevronDown: '<path d="m6 9.5 6 6 6-6"/>',
    play: '<path d="M8 5.5v13l10-6.5z"/>',
    stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="1.5"/>',
    rocket: '<path d="M9.5 14.5c-3.6-.7-5-4.4-4.4-5.5 3.2-5 8.6-6.6 12.9-4.4 2.2 4.3.6 9.7-4.4 12.9-1.1.6-4.8-.7-5.5-4.4"/><circle cx="14.5" cy="9.5" r="1.8"/><path d="M6.5 15.5 4 18z"/>',
    rollback: '<path d="M4.5 5.5v5h5"/><path d="M4.8 10.5a7.5 7.5 0 1 1-.4 3"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    edit: '<path d="M4 20h4.5L19 9.5a2.1 2.1 0 0 0-3-3L5.5 17zM13.5 8l3 3"/>',
    trash: '<path d="M5 7h14M10 7V4.5h4V7M8 7l.6 13h6.8L16 7"/>',
    eye: '<path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    download: '<path d="M12 4v11M7.5 11.5 12 16l4.5-4.5M5 19.5h14"/>',
    refresh: '<path d="M20 11.5A8 8 0 0 0 6.8 6.4L4 8.5M4.5 12.5a8 8 0 0 0 13.2 5.1l2.8-2.1"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    alert: '<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 16.8v.4"/>',
    database: '<ellipse cx="12" cy="5.5" rx="7.5" ry="3"/><path d="M4.5 5.5v13c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-13M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3"/>',
    bolt: '<path d="M13 2.5 4.5 13.5H11L10 21.5l8.5-11H12.5z"/>',
    gauge: '<path d="M4.5 18.5a8.5 8.5 0 1 1 15 0"/><path d="M12 15.5 15.8 9"/><circle cx="12" cy="15.5" r="1.4"/>',
    filter: '<path d="M4 5.5h16L14.5 12.6v5.2l-5 2.3v-7.5z"/>',
    message: '<path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-4 4z"/>',
    shield: '<path d="M12 3l7 2.8v5.4c0 4.5-3 7.7-7 9.3-4-1.6-7-4.8-7-9.3V5.8z"/>',
    key: '<circle cx="8.5" cy="14" r="4.5"/><path d="M11.8 10.7 20 2.5M16 4.5l3 3"/>',
    api: '<path d="M8.5 8 4 12l4.5 4M15.5 8 20 12l-4.5 4M13 5.5l-2 13"/>'
  };

  function icon(name, size) {
    var p = P[name] || P.api;
    var s = size || 18;
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + s + '" height="' + s +
      '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + "</svg>"
    );
  }

  /* ---------- 侧栏骨架 ---------- */
  var NAV = [
    { group: "总览", items: [
      { key: "dashboard", label: "工作台", icon: "dashboard", href: "dashboard.html", perm: "—" },
      { key: "conversations", label: "对话日志", icon: "conversation", href: "conversations.html", perm: "—" },
      { key: "analytics", label: "数据统计", icon: "analytics", href: "analytics.html", perm: "—" }
    ]},
    { group: "资源管理", items: [
      { key: "agents", label: "Agent 管理", icon: "agent", href: "agents.html", perm: "agent:list" },
      { key: "models", label: "模型管理", icon: "model", href: "models.html", perm: "model:list" },
      { key: "prompts", label: "Prompt 管理", icon: "prompt", href: "prompts.html", perm: "prompt:list" },
      { key: "knowledge", label: "知识库", icon: "knowledge", href: "knowledge.html", perm: "knowledge:list" },
      { key: "tools", label: "工具管理", icon: "tool", href: "tools.html", perm: "tool:list" }
    ]},
    { group: "系统", items: [
      { key: "system", label: "系统管理", icon: "system", href: "system.html", perm: "user:list", indent: true },
      { key: "users", label: "用户", icon: "user", href: "system.html#users", perm: "user:list", sub: true },
      { key: "roles", label: "角色", icon: "role", href: "system.html#roles", perm: "role:list", sub: true },
      { key: "permissions", label: "权限", icon: "permission", href: "system.html#permissions", perm: "permission:list", sub: true }
    ]}
  ];

  function sidebarHTML(activeKey, subActive) {
    var body = NAV.map(function (g) {
      var items = g.items.map(function (it) {
        var active = it.key === activeKey ? " active" : "";
        var cls = "side-item" + (it.sub ? " sub" : "") + active;
        var perm = it.perm !== "—" ? '<span class="badge-perm" title="所需权限码">' + it.perm + "</span>" : "";
        return '<a class="' + cls + '" href="' + it.href + '" data-key="' + it.key + '">' +
          icon(it.icon, 17) + "<span>" + it.label + "</span>" + perm + "</a>";
      }).join("");
      return '<div class="side-group">' + g.group + "</div>" + items;
    }).join("");

    return (
      '<div class="brand"><span class="brand-mark" aria-hidden="true"></span>' +
      '<div><div class="brand-name">辰光 Agent</div><div class="brand-sub">AGENT PLATFORM</div></div></div>' +
      '<div class="side-scroll">' + body + "</div>" +
      '<div class="side-foot"><span class="avatar">管</span>' +
      "<div><div class=\"u-name\">系统管理员</div><div class=\"u-role\">admin · 超级管理员</div></div>" +
      '<a href="login.html" title="退出登录">' + icon("logout", 16) + "</a></div>"
    );
  }

  function topbarHTML(crumbs, envLabel) {
    var trail = crumbs.map(function (c, i) {
      var last = i === crumbs.length - 1;
      return last
        ? '<span class="cur">' + c + "</span>"
        : "<a href=\"dashboard.html\">" + c + '</a><span class="sep">/</span>';
    }).join("");
    return (
      '<nav class="breadcrumb" aria-label="breadcrumb">' + trail + "</nav>" +
      '<div class="env-chip"><span class="env-dot"></span><span>' + (envLabel || "生产环境") +
      '</span><span class="sep">|</span><a href="index.html">原型索引</a></div>'
    );
  }

  /** 注入侧栏 + 顶栏；页面需预置 #sidebar 与 #topbar */
  function mountChrome(opts) {
    var sb = document.getElementById("sidebar");
    var tb = document.getElementById("topbar");
    if (sb) sb.innerHTML = sidebarHTML(opts.activeKey || "", opts.subActive);
    if (tb) tb.innerHTML = topbarHTML(opts.crumbs || [], opts.envLabel);
  }

  /* ---------- 模态 ---------- */
  function openModal(id) {
    var m = typeof id === "string" ? document.getElementById(id) : id;
    if (m) { m.classList.add("show"); document.body.classList.add("modal-open"); }
  }
  function closeModal(m) {
    m = typeof m === "string" ? document.getElementById(m) : m;
    if (m) { m.classList.remove("show"); document.body.classList.remove("modal-open"); }
  }

  /* ---------- toast ---------- */
  function toast(msg, type) {
    var t = document.getElementById("toast");
    if (!t) {
      t = document.createElement("div");
      t.id = "toast";
      t.className = "toast";
      document.body.appendChild(t);
    }
    t.innerHTML = '<span class="dot"></span><span></span>';
    t.classList.toggle("warn", type === "warn");
    t.lastChild.textContent = msg;
    t.classList.add("show");
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.classList.remove("show"); }, 2400);
  }

  /* ---------- 通用交互绑定 ---------- */
  /** 把 [data-w="0-100"] 应用为元素宽度（百分比）；列表重新渲染后可再次调用 */
  function applyWidths() {
    document.querySelectorAll("[data-w]").forEach(function (el) {
      el.style.width = el.getAttribute("data-w") + "%";
    });
  }

  function bind() {
    // 图标水合：[data-ico="名称"][data-ico-size] 占位元素
    document.querySelectorAll("[data-ico]").forEach(function (el) {
      var s = el.getAttribute("data-ico-size") ? +el.getAttribute("data-ico-size") : 16;
      el.innerHTML = icon(el.getAttribute("data-ico"), s);
    });
    // 模态开关
    document.addEventListener("click", function (e) {
      var o = e.target.closest("[data-modal-open]");
      if (o) { e.preventDefault(); openModal(o.getAttribute("data-modal-open")); return; }
      var c = e.target.closest("[data-modal-close]");
      if (c) { var m = c.closest(".modal-mask"); if (m) closeModal(m); return; }
      if (e.target.classList.contains("modal-mask")) closeModal(e.target);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        document.querySelectorAll(".modal-mask.show").forEach(function (m) { closeModal(m); });
      }
    });
    // 演示跳转：非 <a> 元素上的 data-nav（行点击 / 行内按钮）。
    // 采用事件委托，列表经搜索筛选重新渲染后仍然生效
    document.addEventListener("click", function (ev) {
      var el = ev.target.closest("[data-nav]:not(a)");
      if (!el) return;
      var inner = ev.target.closest("a, [data-modal-open], [data-toast]");
      if (inner && inner !== el) return; // 让行内链接 / 弹窗 / 提示按钮优先
      ev.preventDefault();
      global.location.href = el.getAttribute("data-nav");
    });
    // 演示表单：提交 → toast + 关闭所在模态
    document.querySelectorAll("form[data-demo-form]").forEach(function (f) {
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        var mask = f.closest(".modal-mask");
        if (mask) closeModal(mask);
        toast(f.getAttribute("data-demo-msg") || "保存成功（演示数据）");
      });
    });
    // 迷你趋势线水合：[data-sparkline="v1,v2,..."]（kpi-spark）与
    // [data-spark="v1,v2,..."]（默认 kpi-spark，可加 [data-spark-class]）
    var SPARK_ATTRS = ["data-sparkline", "data-spark"];
    SPARK_ATTRS.forEach(function (attr) {
      document.querySelectorAll("[" + attr + "]").forEach(function (el) {
        var values = el.getAttribute(attr).split(",").map(Number);
        var cls = el.getAttribute("data-sparkline-class") || el.getAttribute("data-spark-class") || "kpi-spark";
        var w = +(el.getAttribute("data-spark-w") || (attr === "data-sparkline" ? 78 : 92));
        var h = +(el.getAttribute("data-spark-h") || (attr === "data-sparkline" ? 26 : 30));
        el.outerHTML = sparkline(values, w, h, cls);
      });
    });
    // 分段选择器：[data-seg] 内的按钮点击后高亮（模态里的类型切换等）
    document.querySelectorAll("[data-seg]").forEach(function (seg) {
      seg.addEventListener("click", function (ev) {
        var b = ev.target.closest("button");
        if (!b) return;
        seg.querySelectorAll("button").forEach(function (x) { x.classList.remove("cur"); });
        b.classList.add("cur");
      });
    });
    // 数据驱动样式：色块 [data-bg="#hex"]（静态元素，一次处理即可）
    document.querySelectorAll("[data-bg]").forEach(function (el) {
      el.style.background = el.getAttribute("data-bg");
    });
    // 进度条宽度 [data-w="0-100"]：列表重新渲染后需再次处理，故暴露为可重复调用的方法
    applyWidths();
    // 演示提示：[data-toast]（可选 data-toast-type="warn"）。
    // 采用事件委托，列表经搜索筛选 / 翻页重新渲染后的行内按钮同样生效
    document.addEventListener("click", function (ev) {
      var t = ev.target.closest("[data-toast]");
      if (!t) return;
      if (t.tagName === "A") ev.preventDefault();
      // 显式标记 data-toast-close 的确认按钮：提示后关闭所在模态
      if (t.hasAttribute("data-toast-close")) {
        var mm = t.closest(".modal-mask");
        if (mm) closeModal(mm);
      }
      toast(t.getAttribute("data-toast"), t.getAttribute("data-toast-type"));
    });
  }

  /* ---------- 图表 ---------- */
  var C = {
    primary: "#2f6bdb", peri: "#6f9cf0", cyan: "#45b6d6", slate: "#9db0cc",
    ink: "#14213d", text2: "#7a8aa8", grid: "#e4eaf3",
    ok: "#1f9d6b", warn: "#b9790f",
    dash: "#a7b3c9"
  };

  function prep(canvas, h) {
    var dpr = global.devicePixelRatio || 1;
    var w = canvas.parentElement.clientWidth || 640;
    canvas.style.height = h + "px";
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = '10.5px "Segoe UI","Microsoft YaHei",sans-serif';
    return { ctx: ctx, w: w, h: h };
  }

  /** 取一个"好看的"刻度上限：1 / 2 / 2.5 / 5 × 10^n 中第一个 ≥ v 的值 */
  function niceTop(v) {
    if (!(v > 0)) return 1;
    var mag = Math.pow(10, Math.floor(Math.log(v) / Math.LN10));
    var steps = [1, 2, 2.5, 5, 10];
    for (var i = 0; i < steps.length; i++) {
      if (v <= mag * steps[i] * 1.0000001) return mag * steps[i];
    }
    return mag * 10;
  }

  /** 折线图纵轴范围：不从 0 起，留出 12% 余量后对齐到刻度；数据全为正时下限不低于 0 */
  function niceRange(min, max) {
    if (min === max) { min -= Math.abs(min) || 1; max += Math.abs(max) || 1; }
    var pad = (max - min) * 0.12;
    var lo = min - pad, hi = max + pad;
    var span = hi - lo;
    var unit = niceTop(span / 4);
    lo = Math.floor(lo / unit) * unit;
    if (min >= 0 && lo < 0) lo = 0;
    return { lo: lo, hi: Math.ceil(hi / unit) * unit, step: unit };
  }

  function fmtNum(n) {
    n = Number(n) || 0;
    if (n >= 1e8) return (n / 1e8).toFixed(1) + " 亿";
    if (n >= 1e4) return (n / 1e4).toFixed(1) + " 万";
    return String(n);
  }

  /** 折线/面积图。labels:[str], series:[{name,color,values:[],dashed,fill}] */
  function chartLine(canvas, labels, series, opts) {
    opts = opts || {};
    var h = opts.height || 230;
    var o = prep(canvas, h), ctx = o.ctx, W = o.w;
    var padL = 46, padR = 14, padT = 14, padB = 28;
    var all = [];
    series.forEach(function (s) { all = all.concat(s.values); });
    var rg = opts.fromZero
      ? { lo: 0, hi: niceTop(Math.max.apply(null, all.concat([1]))), step: niceTop(Math.max.apply(null, all.concat([1]))) / 4 }
      : niceRange(Math.min.apply(null, all), Math.max.apply(null, all));
    var iw = W - padL - padR, ih = h - padT - padB;
    var n = labels.length;
    var px = function (i) { return padL + (n === 1 ? iw / 2 : (iw * i) / (n - 1)); };
    var py = function (v) { return padT + ih - ((v - rg.lo) / (rg.hi - rg.lo)) * ih; };

    ctx.textAlign = "right"; ctx.textBaseline = "middle";
    var ticks = Math.round((rg.hi - rg.lo) / rg.step);
    for (var g = 0; g <= ticks; g++) {
      var tv = rg.lo + rg.step * g;
      var y = py(tv);
      ctx.strokeStyle = C.grid; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke();
      ctx.fillStyle = C.text2;
      ctx.fillText(fmtNum(tv), padL - 8, y);
    }
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    for (var i = 0; i < n; i++) {
      if (n > 10 && i % 2 === 1 && i !== n - 1) continue;
      ctx.fillStyle = C.text2;
      ctx.fillText(labels[i], px(i), h - padB + 8);
    }

    series.forEach(function (s) {
      var color = s.color || C.primary;
      if (s.fill !== false) {
        ctx.beginPath();
        s.values.forEach(function (v, i) { i ? ctx.lineTo(px(i), py(v)) : ctx.moveTo(px(i), py(v)); });
        ctx.lineTo(px(n - 1), padT + ih); ctx.lineTo(px(0), padT + ih); ctx.closePath();
        var grad = ctx.createLinearGradient(0, padT, 0, padT + ih);
        grad.addColorStop(0, hexA(color, 0.24));
        grad.addColorStop(1, hexA(color, 0.02));
        ctx.fillStyle = grad; ctx.fill();
      }
      ctx.beginPath();
      ctx.setLineDash(s.dashed ? [5, 4] : []);
      ctx.lineWidth = 2; ctx.strokeStyle = color; ctx.lineJoin = "round";
      s.values.forEach(function (v, i) { i ? ctx.lineTo(px(i), py(v)) : ctx.moveTo(px(i), py(v)); });
      ctx.stroke(); ctx.setLineDash([]);
      var li = n - 1;
      ctx.beginPath(); ctx.arc(px(li), py(s.values[li]), 3.4, 0, Math.PI * 2);
      ctx.fillStyle = color; ctx.fill();
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.6; ctx.stroke();
    });
  }

  /** 柱状图（可堆叠 stacked:true 时后绘制的系列叠加其上）。series:[{name,color,values,single?}] */
  function chartBars(canvas, labels, series, opts) {
    opts = opts || {};
    var h = opts.height || 230;
    var o = prep(canvas, h), ctx = o.ctx, W = o.w;
    var padL = 46, padR = 14, padT = 14, padB = 28;
    var n = labels.length;
    var stacked = !!opts.stacked;
    var max = 1;
    for (var i = 0; i < n; i++) {
      var sum = 0;
      series.forEach(function (s) { sum += stacked ? s.values[i] : 0; });
      if (!stacked) series.forEach(function (s) { max = Math.max(max, s.values[i]); });
      max = Math.max(max, sum);
    }
    var top = niceTop(max);
    var iw = W - padL - padR, ih = h - padT - padB;

    ctx.textAlign = "right"; ctx.textaseline = ctx.textBaseline = "middle";
    for (var g = 0; g <= 4; g++) {
      var y = padT + (ih * g) / 4;
      ctx.strokeStyle = C.grid; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke();
      ctx.fillStyle = C.text2;
      ctx.fillText(fmtNum(top - (top * g) / 4), padL - 8, y);
    }
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    for (i = 0; i < n; i++) {
      if (n > 10 && i % 2 === 1 && i !== n - 1) continue;
      ctx.fillStyle = C.text2;
      ctx.fillText(labels[i], padL + (iw * i) / n + iw / n / 2, h - padB + 8);
    }

    var slot = iw / n;
    var cols = stacked ? 1 : series.length;
    var bw = Math.min(22, (slot * 0.55) / cols);
    for (i = 0; i < n; i++) {
      var cx = padL + slot * i + slot / 2;
      var x0 = cx - (cols * bw + (cols - 1) * 3) / 2;
      var acc = 0;
      series.forEach(function (s, si) {
        var v = s.values[i];
        var bh = (v / top) * ih;
        var x = cx - bw / 2 + si * (bw + 3);
        var yb = padT + ih - acc - bh;
        ctx.fillStyle = s.color || C.primary;
        barPath(ctx, x, yb, bw, bh, 3, stacked);
        acc += bh;
      });
    }
  }

  function barPath(ctx, x, y, w, hgt, r, roundTopOnly) {
    if (hgt <= 0) return;
    r = Math.min(r, hgt / 2, w / 2);
    ctx.beginPath();
    if (roundTopOnly) {
      ctx.moveTo(x, y + hgt);
      ctx.lineTo(x, y + r);
      ctx.arcTo(x, y, x + r, y, r);
      ctx.lineTo(x + w - r, y);
      ctx.arcTo(x + w, y, x + w, y + r, r);
      ctx.lineTo(x + w, y + hgt);
    } else {
      ctx.moveTo(x, y + hgt);
      ctx.lineTo(x, y + r);
      ctx.arcTo(x, y, x + r, y, r);
      ctx.lineTo(x + w - r, y);
      ctx.arcTo(x + w, y, x + w, y + r, r);
      ctx.lineTo(x + w, y + hgt);
    }
    ctx.closePath();
    ctx.fill();
  }

  /** 环形图。items:[{name,value,color}] */
  function chartDonut(canvas, items, opts) {
    opts = opts || {};
    var h = opts.height || 190;
    var o = prep(canvas, h), ctx = o.ctx, W = o.w;
    var total = items.reduce(function (a, b) { return a + b.value; }, 0) || 1;
    var cx = W / 2, cy = h / 2, R = Math.min(W, h) / 2 - 12, r = R * 0.64;
    var a0 = -Math.PI / 2;
    items.forEach(function (it) {
      var a1 = a0 + (it.value / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx, cy, R, a0, a1);
      ctx.arc(cx, cy, r, a1, a0, true);
      ctx.closePath();
      ctx.fillStyle = it.color || C.slate;
      ctx.fill();
      ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.stroke();
      a0 = a1;
    });
    ctx.textAlign = "center";
    ctx.fillStyle = C.ink;
    ctx.font = '700 19px "Segoe UI","Microsoft YaHei",sans-serif';
    ctx.textBaseline = "bottom";
    ctx.fillText(opts.centerLabel || fmtNum(total), cx, cy + 4);
    ctx.font = '10.5px "Segoe UI","Microsoft YaHei",sans-serif';
    ctx.fillStyle = C.text2;
    ctx.textBaseline = "top";
    ctx.fillText(opts.centerSub || "合计", cx, cy + 10);
  }

  function hexA(hex, a) {
    var v = parseInt(hex.slice(1), 16);
    return "rgba(" + ((v >> 16) & 255) + "," + ((v >> 8) & 255) + "," + (v & 255) + "," + a + ")";
  }

  /** KPI 迷你趋势线（内联 SVG，class 可指定） */
  function sparkline(values, w, h, cls) {
    w = w || 92; h = h || 30;
    var max = Math.max.apply(null, values), min = Math.min.apply(null, values);
    var span = max - min || 1;
    var pts = values.map(function (v, i) {
      var x = (i / (values.length - 1)) * (w - 4) + 2;
      var y = h - 3 - ((v - min) / span) * (h - 8);
      return x.toFixed(1) + "," + y.toFixed(1);
    });
    var area = "2," + (h - 2) + " " + pts.join(" ") + " " + (w - 2) + "," + (h - 2);
    return '<svg class="' + (cls || "spark") + '" viewBox="0 0 ' + w + " " + h + '" width="' + w + '" height="' + h + '" aria-hidden="true">' +
      '<polygon class="fill" points="' + area + '"></polygon>' +
      '<polyline points="' + pts.join(" ") + '"></polyline></svg>';
  }

  global.CG = {
    icon: icon,
    mountChrome: mountChrome,
    openModal: openModal,
    closeModal: closeModal,
    toast: toast,
    applyWidths: applyWidths,
    bind: bind,
    fmtNum: fmtNum,
    charts: { line: chartLine, bars: chartBars, donut: chartDonut, colors: C },
    sparkline: sparkline,
    hexA: hexA
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bind);
  } else {
    bind();
  }
})(window);
