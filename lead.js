/* Before a customer leaves for a baker's WhatsApp or phone, ask for their name and number and record the enquiry,
   so Baker's Bridge knows who was sent to which baker and can ask later if they ordered.
   Pages say which baker a link belongs to with data-lead / data-lead-name, or with window.BB_BAKER_OF. */
(function () {
  "use strict";
  var KEY = "bb_lead", LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", dlg, now;
  function api() { return ((window.BB_STORE || {}).api || "").replace(/\/$/, ""); }
  function newRef() { return "BB-" + Array.from(crypto.getRandomValues(new Uint8Array(6)), function (n) { return LETTERS[n % 32]; }).join(""); }
  function record(o) {
    var ref = newRef(); if (!api()) return ref;
    /* keepalive lets it finish while WhatsApp opens; a plain text body needs no extra permission request first */
    try { fetch(api() + "/leads", { method: "POST", keepalive: true, body: JSON.stringify({ ref: ref, bakerId: o.bakerId, kind: o.kind, name: o.name || "", phone: o.phone || "", need: o.need || "" }) }).catch(function () {}); } catch (e) { /* never block the customer */ }
    return ref;
  }
  window.BBLead = { record: record };

  function saved(v) { try { if (v) sessionStorage.setItem(KEY, JSON.stringify(v)); return JSON.parse(sessionStorage.getItem(KEY) || "null") || {}; } catch (e) { return v || {}; } }
  function bakerOf(a) {
    var c = a.closest("[data-lead]"); if (c) return { id: c.dataset.lead, name: c.dataset.leadName };
    return window.BB_BAKER_OF ? window.BB_BAKER_OF(a) : null;
  }
  function phoneOk(v) { var d = v.replace(/[\s().-]/g, ""); return /^(\+?91|0)?[6-9]\d{9}$/.test(d) || (/^\+[1-9]\d{7,14}$/.test(d) && d.indexOf("+91") !== 0); }

  function go(who) {
    var ref = record({ bakerId: now.baker.id, kind: now.kind, name: who.name, phone: who.phone, need: who.need }), href = now.href;
    if (now.kind === "whatsapp") {
      var u = new URL(href), t = u.searchParams.get("text") || "";
      if (who.need) t += "\n\nWhat I need: " + who.need;
      if (who.name) t += "\n\nName: " + who.name;
      href = u.origin + u.pathname + "?text=" + encodeURIComponent(t + (who.name ? "\n" : "\n\n") + "Baker’s Bridge enquiry: " + ref);
    }
    /* a link that is not on the page, so its click is not counted a second time */
    var a = document.createElement("a"); a.href = href; if (now.kind === "whatsapp") { a.target = "_blank"; a.rel = "noopener"; } a.click();
  }

  function build() {
    var st = document.createElement("style");
    st.textContent = "#bbLead{width:min(440px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;margin:auto;padding:26px 24px 22px;border:1px solid #C7A96B;border-radius:8px;background:#F8F3E9;color:#1F1B13;font:400 16px/1.5 Manrope,system-ui,sans-serif;box-sizing:border-box}#bbLead::backdrop{background:rgba(11,11,10,.72)}#bbLead *{box-sizing:border-box}#bbLead h2{margin:0 36px 6px 0;font:400 27px/1.2 'DM Serif Display',Georgia,serif;color:#1F1B13}#bbLead p{margin:0 0 14px;color:#4A4336}#bbLead label{display:block;color:#1F1B13;margin:0 0 4px;font-weight:700;font-size:14px}#bbLead input{width:100%;height:48px;margin:0 0 12px;padding:0 12px;border:1px solid #8C7F66;border-radius:4px;background:#fff;color:#1F1B13;font:inherit}#bbLead input[aria-invalid]{border-color:#A3261C}#bbLead .er{margin:-6px 0 12px;color:#A3261C;font-size:14px}#bbLead .er:empty{display:none}#bbLead .fine{margin:12px 0 0;font-size:13px}#bbLead .fine a{color:inherit;text-decoration:underline}#bbLead button{font:inherit;cursor:pointer}#bbLead .go{width:100%;min-height:50px;border:0;border-radius:4px;background:#0B0B0A;color:#F3EBDD;font-weight:700}#bbLead .sk{display:block;width:100%;min-height:44px;margin-top:4px;border:0;background:none;color:#4A4336;text-decoration:underline}#bbLead .x{position:absolute;top:12px;right:12px;width:44px;height:44px;border:0;background:none;color:#1F1B13;font-size:26px;line-height:1}#bbLead :focus-visible{outline:3px solid #8A6A24;outline-offset:2px}";
    document.head.appendChild(st);
    dlg = document.createElement("dialog"); dlg.id = "bbLead"; dlg.setAttribute("aria-labelledby", "bbLeadH");
    dlg.innerHTML = '<form novalidate><button type="button" class="x" aria-label="Close">×</button><h2 id="bbLeadH"></h2><p>Leave your name and number, so Baker’s Bridge can help if the baker does not reply.</p>' +
      '<label for="blN">Your name</label><input id="blN" maxlength="60" autocomplete="name" aria-describedby="blNe"><p class="er" id="blNe" role="alert"></p>' +
      '<label for="blP">WhatsApp number</label><input id="blP" type="tel" inputmode="tel" maxlength="20" autocomplete="tel" aria-describedby="blPe"><p class="er" id="blPe" role="alert"></p>' +
      '<label for="blW">What do you need? (optional)</label><input id="blW" maxlength="200" placeholder="For example: 1 kg eggless cake for Sunday">' +
      '<button class="go"></button><button type="button" class="sk"></button>' +
      '<p class="fine">We keep these details and may message you to ask if your order went well. See our <a href="/#privacy" target="_blank">Privacy Policy</a>.</p></form>';
    document.body.appendChild(dlg);
    var q = function (s) { return dlg.querySelector(s); };
    dlg.addEventListener("keydown", function (e) { e.stopPropagation(); });   /* Escape closes only this box, not the profile behind it */
    dlg.addEventListener("click", function (e) { if (e.target === dlg) dlg.close(); });
    q(".x").onclick = function () { dlg.close(); };
    q(".sk").onclick = function () { saved({ skip: true }); dlg.close(); go({}); };
    q("form").onsubmit = function (e) {
      e.preventDefault();
      var v = { name: q("#blN").value.trim(), phone: q("#blP").value.trim(), need: q("#blW").value.trim() };
      var bad = [["#blN", v.name.length < 2 ? "Please enter your name." : ""], ["#blP", phoneOk(v.phone) ? "" : "Please enter a valid WhatsApp number, for example 98765 43210."]].filter(function (x) {
        q(x[0] + "e").textContent = x[1]; if (x[1]) q(x[0]).setAttribute("aria-invalid", "true"); else q(x[0]).removeAttribute("aria-invalid"); return x[1]; });
      if (bad.length) { q(bad[0][0]).focus(); return; }
      saved({ name: v.name, phone: v.phone }); dlg.close(); go(v);
    };
  }
  function ask() {
    if (!dlg) build();
    var q = function (s) { return dlg.querySelector(s); }, was = saved(), wa = now.kind === "whatsapp";
    q("h2").textContent = "Before you " + (wa ? "message " : "call ") + now.baker.name;
    q(".go").textContent = wa ? "Continue to WhatsApp" : "Continue to call"; q(".sk").textContent = wa ? "Skip and open WhatsApp" : "Skip and call";
    q("#blN").value = was.name || ""; q("#blP").value = was.phone || ""; q("#blW").value = "";
    ["#blN", "#blP"].forEach(function (s) { q(s).removeAttribute("aria-invalid"); q(s + "e").textContent = ""; });
    dlg.showModal(); (was.name ? q("#blW") : q("#blN")).focus();
  }

  document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.button || !e.target.closest) return;
    var a = e.target.closest('a[href*="wa.me/"],a[href^="tel:"]'); if (!a) return;
    var b = bakerOf(a); if (!b || !b.id) return;
    now = { baker: b, href: a.href, kind: a.href.indexOf("tel:") === 0 ? "call" : "whatsapp" };
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !window.HTMLDialogElement) { record({ bakerId: b.id, kind: now.kind }); return; }
    e.preventDefault();
    if (saved().skip) go({}); else ask();
  });
})();
