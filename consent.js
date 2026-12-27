/* Baker's Bridge: visitor analytics consent, shared by every public page.
   Google Tag Manager (with Google Analytics) and the Meta Pixel load only after the visitor presses "Accept".
   The choice is remembered in this browser under "bb_consent" ("yes" or "no") and can be changed from "Cookie settings" in the footer. */
(function () {
  var KEY = "bb_consent", GTM = "GTM-KF5X4LGJ", PIXEL = "1652523452690771", loaded = false, bar = null, back = null;
  var get = function () { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
  var set = function (v) { try { localStorage.setItem(KEY, v); } catch (e) {} };
  var script = function (src) { var s = document.createElement("script"); s.async = true; s.src = src; document.head.appendChild(s); };

  function load() {
    if (loaded) return; loaded = true;
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ "gtm.start": new Date().getTime(), event: "gtm.js" });
    script("https://www.googletagmanager.com/gtm.js?id=" + GTM);
    if (!window.fbq) {
      var n = window.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
      window._fbq = n; n.push = n; n.loaded = true; n.version = "2.0"; n.queue = [];
      script("https://connect.facebook.net/en_US/fbevents.js");
    }
    window.fbq("init", PIXEL); window.fbq("track", "PageView");
  }
  /* removes the cookies the tools set earlier, on this host and on the main domain */
  function forget() {
    var hosts = ["", "; domain=" + location.hostname, "; domain=." + location.hostname.replace(/^www\./, "")];
    document.cookie.split(";").forEach(function (c) { var n = c.split("=")[0].trim();
      if (/^(_ga|_gid|_gat|_gcl|_fbp|_fbc)/.test(n)) hosts.forEach(function (h) { document.cookie = n + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/" + h; }); });
  }
  function choose(v) {
    set(v); if (bar) { bar.remove(); bar = null; }
    if (back && back.isConnected) back.focus({ preventScroll: true }); back = null;
    if (v === "yes") load(); else { forget(); if (loaded) location.reload(); }   /* reload so that tools already running stop */
  }
  function show(focus) {
    if (bar) { if (focus) bar.querySelector("button").focus(); return; }
    back = focus ? document.activeElement : null;
    bar = document.createElement("section"); bar.className = "ckb"; if (focus) bar.style.zIndex = 150;   /* asked for from a profile page or notice: above it */ bar.setAttribute("aria-label", "Cookie choice");
    bar.innerHTML = '<style>.ckb{position:fixed;left:16px;right:16px;bottom:16px;z-index:45;max-width:430px;margin-left:auto;padding:18px;background:#FBF7EF;color:#151513;border:1px solid #E2D5BC;border-radius:12px;font:400 14px/1.55 Manrope,system-ui,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.28)}.ckb .ckh{display:flex;align-items:center;gap:12px;margin:0 0 8px;font-weight:700;font-size:16px;line-height:1.3}.ckb img{width:40px;height:40px;border-radius:50%;flex:none}.ckb p{margin:0 0 14px;color:#4A443A}.ckb a{color:#151513;text-decoration:underline;text-underline-offset:3px}.ckb .ckr{display:flex;gap:10px}.ckb button{flex:1;min-height:44px;padding:0 16px;border-radius:6px;border:1px solid #151513;background:#FFF;color:#151513;font:700 14px Manrope,system-ui,sans-serif;cursor:pointer}.ckb button:hover{background:#151513;color:#FBF7EF}.ckb :focus-visible{outline:2px solid #151513;outline-offset:2px}</style>'
      + '<div class="ckh"><img src="/images/brand-logo.jpg" alt="" width="40" height="40"><span>Help us improve Baker\u2019s Bridge</span></div>'
      + '<p>May we use Google and Meta cookies to see which pages and buttons people use? We do not send them your name, number or messages. If you say no, the site works just the same. <a href="/#privacy">Privacy Policy</a></p>'
      + '<div class="ckr"><button type="button" data-ck="no">No thanks</button><button type="button" data-ck="yes">Accept</button></div>';
    bar.addEventListener("click", function (e) { var b = e.target.closest("[data-ck]"); if (b) choose(b.getAttribute("data-ck")); });
    document.body.appendChild(bar);
    if (focus) bar.querySelector("button").focus();
  }
  document.addEventListener("click", function (e) { if (e.target.closest && e.target.closest("[data-cookies]")) { e.preventDefault(); show(true); } });
  var v = get();
  if (v === "yes") load();
  else if (v !== "no") { if (document.body) show(); else document.addEventListener("DOMContentLoaded", function () { show(); }); }
})();
