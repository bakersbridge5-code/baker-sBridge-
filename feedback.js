/* Customer feedback on a baker's page (/bakers/<id>/). Shows the feedback approved in the admin, and sends new feedback there to wait for approval.
   Adding #feedback to the page address opens the form: that is the link a baker sends to customers. Server: store-api/src/feedback.js */
(function () {
  var sec = document.getElementById("customer-feedback"), dlg = document.getElementById("fbForm"), api = ((window.BB_STORE || {}).api || "").replace(/\/$/, "");
  if (!sec || !dlg || !dlg.showModal || !api) return;   // the section stays hidden
  var id = sec.dataset.baker, name = sec.dataset.name, grid = sec.querySelector(".fb-g"), lead = sec.querySelector(".fb-h p"), more = sec.querySelector(".fb-m"), box = dlg.querySelector(".fb-b"), form = dlg.querySelector("form"), first = 6;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function month(m) { return new Date(m + "-15T00:00:00Z").toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }); }
  function card(f) {
    var c = el("figure", "fb-c"), q = el("blockquote", "", f.text), by = el("figcaption"), a = el("span", "fb-a", Array.from(f.name)[0].toUpperCase()), t = el("span");
    if (f.rating) { var s = el("div", "fb-s", "★".repeat(f.rating)); s.appendChild(el("i", "", "★".repeat(5 - f.rating))); s.setAttribute("role", "img"); s.setAttribute("aria-label", f.rating + " out of 5 stars"); c.appendChild(s); }
    a.setAttribute("aria-hidden", "true"); t.appendChild(el("b", "", f.name)); t.appendChild(document.createTextNode((f.item ? f.item + " · " : "") + month(f.month)));
    by.appendChild(a); by.appendChild(t); c.appendChild(q); c.appendChild(by); return c;
  }
  sec.hidden = false;
  fetch(api + "/feedback?baker=" + encodeURIComponent(id)).then(function (r) { if (!r.ok) throw r; return r.json(); }).then(function (j) {
    var all = j.feedback; if (!all.length) return;
    lead.textContent = "Feedback from people who ordered from " + name + ".";
    all.slice(0, first).forEach(function (f) { grid.appendChild(card(f)); }); grid.hidden = false; sec.querySelector(".fb-n").hidden = false;
    if (all.length > first) { more.hidden = false; more.textContent = "Show all " + all.length; more.onclick = function () { var n = grid.children.length; all.slice(first).forEach(function (f) { grid.appendChild(card(f)); }); more.hidden = true; grid.children[n].tabIndex = -1; grid.children[n].focus(); }; }
  }).catch(function (e) { console.error(e); });

  /* the form */
  var stars = Array.from(form.querySelectorAll("[name=rating]")), send = form.querySelector(".btn");
  function f(n) { return form.elements[n]; }
  function rated() { var r = stars.filter(function (x) { return x.checked; })[0]; return r ? Number(r.value) : 0; }
  function paint() { var n = rated(); stars.forEach(function (x) { x.parentNode.classList.toggle("on", Number(x.value) <= n); }); }
  function phoneOk(v) { var d = v.replace(/[\s().-]/g, ""); return /^(\+?91|0)?[6-9]\d{9}$/.test(d) || (/^\+[1-9]\d{7,14}$/.test(d) && d.indexOf("+91") !== 0); }
  function mark(input, key, m) { document.getElementById("fe_" + key).textContent = m; if (m) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid"); return m ? input : null; }
  function show() { if (!dlg.open) dlg.showModal(); }
  stars.forEach(function (x) { x.onchange = paint; });
  sec.querySelector(".fb-h .btn").onclick = show;
  dlg.querySelector(".x").onclick = function () { dlg.close(); };
  function fromLink() { if (location.hash === "#feedback") { sec.scrollIntoView(); show(); } }
  window.addEventListener("hashchange", fromLink); fromLink();
  dlg.addEventListener("close", function () { if (location.hash === "#feedback") history.replaceState(null, "", location.pathname + location.search); });
  form.onsubmit = function (e) {
    e.preventDefault(); document.getElementById("fe_all").textContent = "";
    var wrong = [mark(stars[0], "rating", rated() ? "" : "Please choose the stars."), mark(f("text"), "text", f("text").value.trim().length < 3 ? "Please write a few words." : ""), mark(f("name"), "name", f("name").value.trim().length < 2 ? "Please enter your name." : ""),
      mark(f("phone"), "phone", phoneOk(f("phone").value) ? "" : "Please enter a valid WhatsApp number, for example 98765 43210."), mark(f("agree"), "agree", f("agree").checked ? "" : "Please tick this box so we may show your feedback.")].filter(Boolean);
    if (wrong.length) { wrong[0].focus(); return; }
    send.disabled = true; send.textContent = "Sending…";
    fetch(api + "/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bakerId: id, rating: rated(), text: f("text").value, item: f("ordered").value, name: f("name").value, phone: f("phone").value, agree: true }) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw j; }); })
      .then(function () {
        box.textContent = ""; var h = el("h3", "", "Thank you!"), b = el("button", "btn", "Close"); h.tabIndex = -1; b.type = "button"; b.onclick = function () { dlg.close(); };
        box.appendChild(h); box.appendChild(el("p", "", "Your feedback for " + name + " has reached us. We read it first, then show it on this page.")); box.appendChild(b); h.focus();
      })
      .catch(function (x) { send.disabled = false; send.textContent = "Send feedback"; document.getElementById("fe_all").textContent = x && x.error && x.message ? x.message : "Your feedback could not be sent. Check your internet connection and try again."; });
  };
})();
