/* Baker's Bridge Digital Store: the product list, one product with Buy Now, and My Purchases.
   This page never decides that something is paid. It only shows what the store server answers. */
(function () {
  "use strict";
  var API = ((window.BB_STORE || {}).api || "").replace(/\/$/, ""), page = document.querySelector("[data-store]").getAttribute("data-store"), out = document.getElementById("out");
  var CHECKOUT = "https://checkout.razorpay.com/v1/checkout.js";
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var rupees = function (p) { return "₹" + (p / 100).toLocaleString("en-IN", { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 }); };
  var when = function (ms) { return new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }); };
  var size = function (b) { return b >= 1048576 ? (b / 1048576).toFixed(1).replace(".0", "") + " MB" : Math.max(1, Math.round(b / 1024)) + " KB"; };
  var img = function (u) { return /^(https:\/\/|\/images\/)[^\s"'<>\\]+$/.test(u || "") ? u : ""; };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var itemUrl = function (id) { return "/store/item/?p=" + encodeURIComponent(id); };

  /* This browser remembers its own orders, so a download is still here after a reload or a switch to a UPI app. */
  var mem = {
    all: function () { try { var a = JSON.parse(localStorage.getItem("bb.orders")); return Array.isArray(a) ? a : []; } catch (e) { return []; } },
    save: function (a) { try { localStorage.setItem("bb.orders", JSON.stringify(a.slice(0, 20))); } catch (e) {} },
    add: function (o) { this.save([o].concat(this.all().filter(function (x) { return x.id !== o.id; }))); },
    drop: function (id) { this.save(this.all().filter(function (x) { return x.id !== id; })); },
    session: function (v) { try { if (v === undefined) return localStorage.getItem("bb.store") || ""; if (v) localStorage.setItem("bb.store", v); else localStorage.removeItem("bb.store"); } catch (e) {} return ""; }
  };

  function call(path, body) {
    return fetch(API + path, body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(function () {
      throw { code: "offline", message: "We could not reach the store. Check your internet connection and try again." };
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw { code: j.error || "server", message: j.message || "Something went wrong. Please try again.", status: r.status }; return j; }); });
  }
  function busy(b, label, fn) {
    if (b.disabled) return; var old = b.textContent; b.disabled = true; b.textContent = label;
    return fn().finally(function () { b.disabled = false; b.textContent = old; });
  }
  var picture = function (src, alt) { return img(src) ? '<img src="' + esc(src) + '" alt="' + esc(alt) + '">' : ""; };
  var testNote = function (on) { return on ? '<p class="st-test">Test mode: payments here are not real.</p>' : ""; };
  function problem(title, text, retry) {
    out.innerHTML = '<div class="empty"><h3>' + esc(title) + "</h3><p>" + esc(text) + "</p>" + (retry ? '<button type="button" class="btn dk" id="again">Try again</button>' : '<a class="btn dk" href="/store/">Open the Digital Store</a>') + "</div>";
    if (retry) $("#again").onclick = retry;
  }
  /* Makes a fresh 5-minute link and starts the download. key = { token } or { session } */
  function download(btn, id, key, say) {
    return busy(btn, "Preparing…", function () {
      return call("/orders/" + id + "/download", key).then(function (r) { say(""); location.href = r.url; }, function (e) { say(e.message); });
    });
  }

  /* ---------- invoice and WhatsApp ---------- */
  var extras = function (o) { return o.invoiceNo ? '<button type="button" class="btn dk" data-x="inv">Download invoice</button><button type="button" class="btn wa" data-x="wa">' + (o.status === "paid" ? "Send file + invoice to WhatsApp" : "Send invoice to WhatsApp") + "</button>" : ""; };
  /* On a phone the file and the invoice go into WhatsApp as real attachments. Elsewhere WhatsApp opens with the bill and the link written out. */
  function wire(box, o, key, say) {
    var inv = $("[data-x=inv]", box), wa = $("[data-x=wa]", box), files = null; if (!inv) return;
    var phone = window.matchMedia("(pointer: coarse)").matches && navigator.canShare;
    var link = location.origin + "/store/purchases/" + (key.token && o.status === "paid" ? "#order=" + key.token : "");
    var chat = function () { location.href = BBInvoice.whatsapp(o, link); };
    var share = function () {
      return navigator.share({ files: files, title: "Invoice " + o.invoiceNo }).catch(function (e) {
        if (e.name === "AbortError") return;
        if (e.name === "NotAllowedError" && !files.asked) { files.asked = true; return "again"; }   // the phone wants a fresh tap after a slow download
        chat();
      });
    };
    inv.onclick = function () { busy(inv, "Preparing…", function () { return BBInvoice.save(o).then(function () { say(""); }, function () { say("The invoice could not be made. Please reload the page and try again."); }); }); };
    wa.onclick = function () {
      say("");
      if (!phone) { window.open(BBInvoice.whatsapp(o, link), "_blank", "noopener"); return; }
      var next = "";
      busy(wa, "Preparing…", function () {
        var got = files ? Promise.resolve() : Promise.all([BBInvoice.pdf(o), o.status === "paid" ? fileOf(o, key) : null]).then(function (f) { files = f.filter(Boolean).reverse(); if (!navigator.canShare({ files: files })) files = null; });
        return got.then(function () { return files ? share() : chat(); }).then(function (r) { if (r === "again") next = "Ready. Tap to open WhatsApp"; }, function (e) { say(e.message || "This did not work. Please try again."); });
      }).then(function () { if (next) wa.textContent = next; });
    };
  }
  function fileOf(o, key) {
    return call("/orders/" + o.orderId + "/download", key).then(function (r) { return fetch(r.url); }).then(function (r) {
      if (!r.ok) throw { message: "The file could not be prepared. Please use the Download button." };
      var name = /filename\*=UTF-8''([^;]+)/.exec(r.headers.get("Content-Disposition") || "") || [0, ""];
      return r.blob().then(function (b) { return new File([b], decodeURIComponent(name[1]) || "download", { type: b.type }); });
    });
  }

  /* ---------- the list ---------- */
  function list() {
    out.innerHTML = '<p class="st-wait" role="status">Loading the store…</p>';
    if (!API) { problem2("Opening soon", "We are getting our first guides and templates ready. Please check back soon."); return; }
    call("/products").then(function (d) {
      if (!d.products.length || !d.open) { problem2("Opening soon", "We are getting our first guides and templates ready. Please check back soon."); return; }
      out.innerHTML = testNote(d.test) + '<div class="pgrid">' + d.products.map(function (p) {
        return '<article class="pcard st-card" data-cat="' + esc(p.category) + '"><div class="cv">' + (picture(p.cover, "") || '<div class="ph">' + esc(p.format) + "</div>") + '</div><div class="pb"><div class="pm"><span class="tag2">' + esc(p.format) + "</span><span>" + esc(p.category) + '</span></div><h2><a href="' + itemUrl(p.id) + '">' + esc(p.title) + "</a></h2><p>" + esc(p.short) + "</p>"
          + (p.includes.length ? "<ul>" + p.includes.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>" : "")
          + '<div class="st-foot"><a class="btn dk" style="width:100%" href="' + itemUrl(p.id) + '&amp;buy=1">Buy Now – ' + rupees(p.price) + '<span class="sr">, ' + esc(p.title) + "</span></a></div></div></article>";
      }).join("") + "</div>";
      var cats = d.products.map(function (p) { return p.category; }).filter(function (c, i, a) { return a.indexOf(c) === i; }), box = $("#cats");
      if (cats.length < 2) return;
      box.hidden = false; box.innerHTML = [""].concat(cats).map(function (c) { return '<button type="button" data-k="' + esc(c) + '" aria-pressed="' + !c + '"' + (c ? "" : ' class="on"') + ">" + esc(c || "All") + "</button>"; }).join("");
      box.onclick = function (e) {
        var b = e.target.closest("button"); if (!b) return; var k = b.getAttribute("data-k");
        [].forEach.call(box.children, function (x) { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); });
        [].forEach.call(out.querySelectorAll("[data-cat]"), function (c) { c.hidden = !!k && c.getAttribute("data-cat") !== k; });
      };
    }, function (e) { problem("The store could not load", e.message, list); });
  }
  function problem2(t, x) { out.innerHTML = '<div class="empty"><h3>' + t + "</h3><p>" + x + '</p><a class="btn dk" href="/blog/">Read our free guides</a></div>'; }

  /* ---------- one product ---------- */
  var P, canBuy, paying = false;
  function item() {
    var q = new URLSearchParams(location.search), id = q.get("p") || "";
    if (!API || !id) { problem("Not found", "This product is not available."); return; }
    call("/products/" + encodeURIComponent(id)).then(function (d) {
      P = d.product; canBuy = d.open;
      document.title = P.title + " | Baker’s Bridge";
      var l = document.createElement("link"); l.rel = "canonical"; l.href = "https://www.bakersbridge.in" + itemUrl(P.id); document.head.appendChild(l);
      var pics = [P.cover].concat(P.previews).filter(img).filter(function (x, i, a) { return a.indexOf(x) === i; });
      out.innerHTML = '<div class="sec"><div class="w">' + testNote(d.test) + '<div class="st-item"><p class="crumbs"><a href="/store/">Digital Store</a> / ' + esc(P.category) + '</p>'
        + '<div class="st-pics"><figure class="st-pic" id="pic">' + (picture(pics[0], P.title) || "<span>" + esc(P.format) + "</span>") + "</figure>"
        + (pics.length > 1 ? '<div class="st-th" role="group" aria-label="Preview pictures">' + pics.map(function (u, i) { return '<button type="button" data-u="' + esc(u) + '" aria-pressed="' + !i + '" aria-label="Picture ' + (i + 1) + '"><img src="' + esc(u) + '" alt=""></button>'; }).join("") + "</div>" : "") + "</div>"
        + '<div class="st-side"><h1>' + esc(P.title) + '</h1><p class="lead">' + esc(P.short) + '</p><div id="state"></div><div class="st-box" id="box"><p class="st-pr">' + rupees(P.price) + '</p><button type="button" class="btn big" id="buyBtn"' + (canBuy ? "" : " disabled") + ">" + (canBuy ? "Buy Now – " + rupees(P.price) : "Opening soon") + "</button>"
        + "<dl><div><dt>Format</dt><dd>" + esc(P.format) + "</dd></div><div><dt>File size</dt><dd>" + size(P.size) + "</dd></div><div><dt>Delivery</dt><dd>Instant download</dd></div></dl><small>UPI, cards and net banking through Razorpay. <a class=\"st-lk\" href=\"/store/#refunds\">Refunds and help</a></small></div></div>"
        + '<div class="st-body">' + (P.description ? "<h2>About this resource</h2><p>" + esc(P.description) + "</p>" : "") + (P.includes.length ? '<h2>What is included</h2><ul class="st-in">' + P.includes.map(li).join("") + "</ul>" : "") + (P.audience.length ? '<h2>Who it is for</h2><ul class="st-in">' + P.audience.map(li).join("") + "</ul>" : "") + "</div></div></div></div>";
      var th = $(".st-th"); if (th) th.onclick = function (e) { var b = e.target.closest("button"); if (!b) return; $("#pic").innerHTML = picture(b.getAttribute("data-u"), P.title); [].forEach.call(th.children, function (x) { x.setAttribute("aria-pressed", String(x === b)); }); };
      $("#buyBtn").onclick = ask;
      // Came back from a UPI app or reloaded: is there already an order for this product in this browser?
      var mine = mem.all().filter(function (o) { return o.productId === P.id; })[0];
      if (mine) call("/orders/" + mine.id + "/status", { token: mine.token }).then(function (o) { if (o.status === "paid") paid(o, mine.token, true); }, function () {});
      if (q.get("buy") && canBuy) { history.replaceState(null, "", itemUrl(P.id)); ask(); }
    }, function (e) { if (e.status === 404) problem("Not found", "This product is not available any more."); else problem("This page could not load", e.message, item); });
  }
  function li(x) { return "<li>" + esc(x) + "</li>"; }
  function say(kind, html) { $("#state").innerHTML = html ? '<div class="st-msg ' + kind + '" role="' + (kind === "bad" ? "alert" : "status") + '">' + html + "</div>" : ""; if (html) $("#state").scrollIntoView({ block: "center", behavior: "smooth" }); }

  function loadCheckout() {
    if (window.Razorpay) return Promise.resolve();
    return new Promise(function (ok, no) { var s = document.createElement("script"); s.src = CHECKOUT; s.onload = ok; s.onerror = function () { s.remove(); no({ message: "The payment window could not load. Check your connection, or switch off your ad blocker for this page, and try again." }); }; document.head.appendChild(s); });
  }
  function ask() {
    var d = $("#buy"), last = {}; try { last = JSON.parse(localStorage.getItem("bb.buyer")) || {}; } catch (e) {}
    d.innerHTML = '<button type="button" class="st-x" aria-label="Close">×</button><h2 id="buyH">Your details</h2><p class="sum"><span>' + esc(P.title) + "</span><b>" + rupees(P.price) + '</b></p><form class="st-f" novalidate>'
      + '<div><label for="bn">Your name</label><input id="bn" autocomplete="name" maxlength="80" aria-describedby="bnE" value="' + esc(last.name) + '"><p class="fe" id="bnE" role="alert"></p></div>'
      + '<div><label for="be">Email address</label><input id="be" type="email" inputmode="email" autocomplete="email" maxlength="120" aria-describedby="beH beE" value="' + esc(last.email) + '"><p class="h" id="beH">We send your download link here. Please check the spelling.</p><p class="fe" id="beE" role="alert"></p></div>'
      + '<div><label for="bp">WhatsApp number <span class="opt">(optional)</span></label><input id="bp" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" aria-describedby="bpH bpE" value="' + esc(last.phone) + '"><p class="h" id="bpH">For your invoice and download link on WhatsApp.</p><p class="fe" id="bpE" role="alert"></p></div>'
      + '<p class="fe" id="bE" role="alert" style="margin:0 0 14px"></p><button class="btn big" type="submit">Pay ' + rupees(P.price) + '</button><p class="h">By paying you agree to our <a class="st-lk" href="/#terms" target="_blank">terms</a> and <a class="st-lk" href="/store/#refunds" target="_blank">refund rules</a>.</p></form>';
    $(".st-x", d).onclick = function () { d.close(); };
    d.showModal(); if (!last.name) $("#bn").focus();
    loadCheckout().catch(function () {});
    $("form", d).onsubmit = function (e) {
      e.preventDefault();
      var name = $("#bn").value.trim(), email = $("#be").value.trim(), phone = $("#bp").value.trim(), b = $("button[type=submit]", d);
      var set = function (id, m) { $("#" + id + "E").textContent = m; var i = $("#" + id); if (i) i.setAttribute("aria-invalid", String(!!m)); };
      set("bn", name.length < 2 ? "Please enter your name." : ""); set("be", /^\S+@\S+\.\S{2,}$/.test(email) ? "" : "Please check your email address."); set("bp", !phone || /^[+\d][\d\s().-]{8,19}$/.test(phone) ? "" : "Please check this number, or leave it empty."); $("#bE").textContent = "";
      var bad = $("[aria-invalid=true]", d); if (bad) { bad.focus(); return; }
      try { localStorage.setItem("bb.buyer", JSON.stringify({ name: name, email: email, phone: phone })); } catch (x) {}
      busy(b, "Opening payment…", function () {
        return loadCheckout().then(function () { return call("/orders", { productId: P.id, name: name, email: email, phone: phone, price: P.price }); }).then(function (o) {
          mem.add({ id: o.orderId, token: o.token, productId: P.id }); d.close(); checkout(o, name, email, phone);
        }).catch(function (e) { if (e.code === "name") set("bn", e.message); else if (e.code === "email") set("be", e.message); else if (e.code === "phone") set("bp", e.message); else $("#bE").textContent = e.message; });
      });
    };
  }

  function checkout(o, name, email, phone) {
    say("", ""); paying = false; var lastError = "";
    var rz = new window.Razorpay({
      key: o.keyId, order_id: o.orderId, amount: o.amount, currency: o.currency, name: "Baker’s Bridge", description: o.title, image: "https://www.bakersbridge.in/images/brand-logo.jpg",
      prefill: { name: name, email: email, contact: phone }, theme: { color: "#735B25" },
      handler: function (r) { paying = true; confirmPay(o, r); },
      modal: { ondismiss: function () { if (!paying) closed(o, lastError); } }
    });
    rz.on("payment.failed", function (r) { lastError = r && r.error && r.error.description || "The payment did not go through."; });
    rz.open();
  }
  var tryAgain = '<button type="button" class="btn dk" id="retry">Try again</button>';
  function closed(o, err) {
    // Closing the window does not prove nothing was paid (a UPI app may still be working), so ask the server.
    call("/orders/" + o.orderId + "/status", { token: o.token }).then(function (s) {
      if (s.status === "paid") { paid(s, o.token); return; }
      if (s.status === "created") call("/orders/" + o.orderId + "/cancel", { token: o.token }).catch(function () {});
      if (err || s.status === "failed") say("bad", "<h2>Payment failed</h2><p>" + esc(err || s.error) + "</p><p>If money left your account, your bank normally returns it by itself.</p>" + tryAgain);
      else say("", "<h2>Payment cancelled</h2><p>You have not been charged. If you did approve the payment in your UPI app, wait a minute and reload this page.</p>" + tryAgain);
      $("#retry").onclick = ask;
    }, function (e) { say("bad", "<h2>Payment not completed</h2><p>" + esc(err || e.message) + "</p>" + tryAgain); $("#retry").onclick = ask; });
  }
  function confirmPay(o, r) {
    say("", "<h2>Confirming your payment…</h2><p>Please keep this page open for a moment.</p>");
    var tries = 0;
    (function go() {
      var first = !tries++;
      (first ? call("/orders/" + o.orderId + "/verify", { token: o.token, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature }) : call("/orders/" + o.orderId + "/status", { token: o.token })).then(function (s) {
        if (s.status === "paid") { paid(s, o.token); return; } throw {};
      }).catch(function (e) {
        if (e.code === "bad_signature" || e.code === "mismatch") { say("bad", "<h2>We could not confirm this payment</h2><p>" + esc(e.message) + "</p><p>Payment ID: <b>" + esc(r.razorpay_payment_id) + "</b></p>"); return; }
        if (tries < 12) { wait(tries < 4 ? 1500 : 5000).then(go); return; }
        say("", "<h2>Still confirming</h2><p>Your bank is taking longer than usual. We will email your download link as soon as the payment is confirmed. You can close this page.</p><p>Payment ID: <b>" + esc(r.razorpay_payment_id) + '</b></p><a class="btn dk" href="/store/purchases/">Open My Purchases</a>');
      });
    })();
  }
  function paid(o, token, again) {
    $("#box").hidden = true;
    say("ok", "<h2>" + (again ? "You own this" : "Payment successful") + "</h2><p>" + (again ? "Bought on " + when(o.paidAt) + "." : "Thank you. We have also emailed you the download link. If you cannot see it, look in your spam folder and press “Not spam”.") + "</p><p>Transaction ID: <b>" + esc(o.paymentId) + '</b></p><div class="st-acts"><button type="button" class="btn big" id="dl">Download file</button>' + extras(o) + '</div><p class="fe" id="dlE" role="alert"></p>' + (o.invoiceNo ? '<button type="button" class="st-inv" id="inv" aria-label="Download invoice ' + esc(o.invoiceNo) + '"></button>' : "") + '<p style="margin:12px 0 0"><a class="st-lk" href="/store/purchases/">See all my purchases</a></p>');
    var err = function (m) { $("#dlE").textContent = m; };
    $("#dl").onclick = function (e) { download(e.currentTarget, o.orderId, { token: token }, err); };
    wire($("#state"), o, { token: token }, err);
    if (o.invoiceNo) BBInvoice.draw(o).then(function (cv) { $("#inv").appendChild(cv); $("#inv").onclick = function () { $("#state [data-x=inv]").click(); }; });
  }

  /* ---------- My Purchases ---------- */
  function purchases() {
    if (!API) { problem2("Opening soon", "The Digital Store is not open yet."); return; }
    var code = /^#(order|login)=([\w.-]+)$/.exec(window.BB_CODE || ""), note = "", ready = Promise.resolve();
    if (code && code[1] === "login") ready = call("/login/confirm", { token: code[2] }).then(function (r) { mem.session(r.session); }, function (e) { note = e.message + " You can ask for a new one below."; });
    if (code && code[1] === "order") {
      try { mem.add({ id: JSON.parse(atob(code[2].split(".")[0].replace(/-/g, "+").replace(/_/g, "/"))).o, token: code[2] }); } catch (e) { note = "This link is not complete. Please open it again from your email."; }
    }
    ready.then(function () { draw(note); });
  }
  function draw(note) {
    var session = mem.session(), who = "", rows = {}, lost = "";
    var local = mem.all().slice(0, 12).map(function (m) {
      return call("/orders/" + m.id + "/status", { token: m.token }).then(function (o) { if (o.paidAt || o.status === "paid") rows[o.orderId] = { o: o, key: { token: m.token } }; },
        function (e) { if (e.code === "expired") { mem.drop(m.id); note = note || "This download link has expired. Enter your email below to get a new one."; } else if (e.status === 401 || e.status === 404) mem.drop(m.id); else if (e.code === "offline") lost = e.message; });
    });
    if (session) local.push(call("/purchases", { session: session }).then(function (r) { who = r.email; r.purchases.forEach(function (o) { rows[o.orderId] = { o: o, key: { session: session } }; }); },
      function (e) { if (e.status === 401 || e.status === 410) { mem.session(""); session = ""; } else lost = e.message; }));
    Promise.all(local).then(function () {
      var all = Object.keys(rows).map(function (k) { return rows[k]; }).sort(function (a, b) { return b.o.paidAt - a.o.paidAt; });
      if (lost && !all.length) { problem("Your purchases could not load", lost, function () { draw(note); }); return; }
      out.innerHTML = (note ? '<div class="st-msg" role="status"><p style="margin:0">' + esc(note) + "</p></div>" : "")
        + (who ? '<p class="st-who"><span>Showing purchases for <b>' + esc(who) + '</b></span><button type="button" class="st-lk" id="bye">Sign out</button></p>' : "")
        + (all.length ? '<div class="st-list">' + all.map(function (r) {
          var o = r.o, ok = o.status === "paid";
          return '<article class="st-ord" data-id="' + esc(o.orderId) + '"><h2>' + esc(o.title) + "</h2>" + (ok ? '<button type="button" class="btn dk" data-x="dl">Download<span class="sr"> ' + esc(o.title) + "</span></button>" : "<span></span>")
            + "<dl><div><dt>Amount</dt><dd>" + rupees(o.amount) + "</dd></div><div><dt>Date</dt><dd>" + when(o.paidAt) + "</dd></div><div><dt>Transaction ID</dt><dd>" + esc(o.paymentId) + "</dd></div><div><dt>Payment</dt><dd>" + (ok ? (o.refunded ? "Paid, " + rupees(o.refunded) + " refunded" : "Paid") : "Refunded") + '</dd></div></dl><div class="st-acts">' + extras(o).replace("btn dk", "btn ln") + '</div><p class="fe" role="alert"></p></article>';
        }).join("") + "</div>" : who ? '<div class="empty"><h3>No purchases yet</h3><p>Guides and templates you buy will appear here.</p><a class="btn dk" href="/store/">Open the Digital Store</a></div>' : "")
        + (who ? "" : '<form class="st-login st-f" id="lg" novalidate><h2>' + (all.length ? "Bought with another device?" : "Find your purchases") + '</h2><p>Enter the email address you used when you paid. We will send you a link that opens your purchases. No password needed.</p><div><label for="le">Email address</label><input id="le" type="email" inputmode="email" autocomplete="email" maxlength="120" aria-describedby="leE"><p class="fe" id="leE" role="alert"></p></div><button class="btn big" type="submit">Email me a link</button></form>');
      [].forEach.call(out.querySelectorAll(".st-ord"), function (c) {
        var r = rows[c.getAttribute("data-id")], b = $("[data-x=dl]", c), say = function (t) { $(".fe", c).textContent = t; };
        if (b) b.onclick = function () { download(b, r.o.orderId, r.key, say); };
        wire(c, r.o, r.key, say);
      });
      // Signing out on a shared computer must also clear the purchases this browser remembers.
      var bye = $("#bye"); if (bye) bye.onclick = function () { mem.session(""); mem.save([]); try { localStorage.removeItem("bb.buyer"); } catch (e) {} draw("You are signed out."); };
      var f = $("#lg"); if (f) f.onsubmit = function (e) {
        e.preventDefault(); var v = $("#le").value.trim(), er = $("#leE"); er.textContent = "";
        if (!/^\S+@\S+\.\S{2,}$/.test(v)) { er.textContent = "Please check your email address."; $("#le").focus(); return; }
        busy($("button", f), "Sending…", function () { return call("/login", { email: v }).then(function () { f.innerHTML = "<h2>Check your email</h2><p>If " + esc(v) + " has any purchases, a link is on its way. It works once, for 15 minutes. Look in your spam folder too.</p>"; }, function (x) { er.textContent = x.message; }); });
      };
    });
  }

  ({ list: list, item: item, purchases: purchases })[page]();
})();
