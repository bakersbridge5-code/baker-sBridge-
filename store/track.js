/* Baker's Bridge: the path from link click to purchase, for admin > Digital Store > Click to purchase.
   Nothing is saved or sent unless the visitor pressed "Allow cookies" (consent.js). Steps taken before that choice wait here, and are thrown away with the page.
   Links can say where they were shared: /store/item/?p=...&from=dm */
window.BBTrack = (function () {
  "use strict";
  var KEY = "bb.visit", DAYS = 30, waiting = [], arrived = new URLSearchParams(location.search).get("from") || "";
  var allowed = function () { try { return localStorage.getItem("bb_consent") === "yes"; } catch (e) { return false; } };
  var read = function () { try { var v = JSON.parse(localStorage.getItem(KEY)); return v && v.id && Date.now() - v.at < DAYS * 864e5 ? v : null; } catch (e) { return null; } };
  var api = function () { return ((window.BB_STORE || {}).api || "").replace(/\/$/, ""); };

  function cameFrom() {
    if (/^[a-z0-9-]{1,20}$/.test(arrived)) return arrived;
    var host = ""; try { host = new URL(document.referrer).hostname; } catch (e) {}
    if (host === location.hostname) return "";   /* moved here from another page of the website */
    var all = host + " " + navigator.userAgent, m = /instagram/i.test(all) ? "instagram" : /facebook|FBAN|FBAV/i.test(all) ? "facebook" : /whatsapp/i.test(all) ? "whatsapp" : /(^|\.)google\./.test(host) ? "google" : /youtu\.?be/.test(host) ? "youtube" : "";
    return m || (host ? "other" : "direct");
  }
  var source = cameFrom();
  function visit() {
    var v = read(), id = v && v.id;
    if (!id) id = Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(12)), function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
    v = { id: id, at: v ? v.at : Date.now(), from: source || v && v.from || "website" };
    try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {}
    return v;
  }
  function send(s) {
    var v = visit(); if (!api() || !s.productId) return;
    fetch(api() + "/visits", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ visit: v.id, from: v.from, productId: s.productId, step: s.step }) }).catch(function () {});
  }
  function step(name, productId) { var s = { step: name, productId: productId }; if (allowed()) send(s); else waiting.push(s); }
  document.addEventListener("bb:consent", function () { if (!allowed()) return; waiting.splice(0).forEach(send); });
  step("", "");   /* remembers where the visitor came from, also on pages that show no product */
  return { step: step, id: function () { var v = allowed() && read(); return v ? v.id : ""; } };
})();
