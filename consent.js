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
    bar.innerHTML = '<style>.ckb{position:fixed;left:16px;right:16px;bottom:16px;z-index:45;max-width:720px;margin:0 auto;padding:16px 18px;display:flex;flex-wrap:wrap;align-items:center;gap:12px 18px;background:#151513;color:#F3EBDD;border:1px solid #C7A96B;border-radius:8px;font:400 14px/1.5 Manrope,system-ui,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.4)}.ckb p{flex:1 1 300px;margin:0}.ckb a{color:#C7A96B;text-decoration:underline;text-underline-offset:3px}.ckb div{display:flex;gap:8px;flex:1 0 auto}.ckb button{flex:1;min-height:44px;padding:0 20px;border-radius:4px;border:1px solid #C7A96B;background:transparent;color:#F3EBDD;font:700 14px Manrope,sans-serif;cursor:pointer}.ckb button:hover{background:#C7A96B;color:#0B0B0A}.ckb :focus-visible{outline:2px solid #F3EBDD;outline-offset:2px}</style>'
      + '<p>With your permission we use Google Analytics and Meta Pixel cookies to see how the site is used. The site works the same either way. <a href="/#privacy">Privacy Policy</a></p>'
      + '<div><button type="button" data-ck="no">Decline</button><button type="button" data-ck="yes">Accept</button></div>';
    bar.addEventListener("click", function (e) { var b = e.target.closest("[data-ck]"); if (b) choose(b.getAttribute("data-ck")); });
    document.body.appendChild(bar);
    if (focus) bar.querySelector("button").focus();
  }
  document.addEventListener("click", function (e) { if (e.target.closest && e.target.closest("[data-cookies]")) { e.preventDefault(); show(true); } });
  var v = get();
  if (v === "yes") load();
  else if (v !== "no") { if (document.body) show(); else document.addEventListener("DOMContentLoaded", function () { show(); }); }
})();
