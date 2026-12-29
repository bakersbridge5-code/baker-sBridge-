/* Baker's Bridge admin - sign-in, layout, pages other than bakers/products. */
import { FIREBASE } from "./config.js";
import { S, $, $$, toast, fail, busy, confirmBox, fld } from "./ui.js";
import { esc, fmtDate, fmtDateTime, friendly, diffRecords, subState, isLive } from "./lib.js";
import { bakersPage, productsPage, uploadReady, openEditor } from "./bakers.js";
import { normalize, publishNow } from "./data.js";
import { plansPage } from "./plans.js";
import { citiesPage } from "./cities.js";
import { enquiriesPage } from "./enquiries.js";
import { vendorsPage } from "./vendors.js";
import { blogPage } from "./blog.js";
import { promotionsPage } from "./promotions.js";
import { digitalPage } from "./digital.js";
import { leadsPage } from "./leads.js";
import { classPage } from "./class.js";
import { feedbackPage } from "./feedback.js";
import { analyticsPage } from "./analytics.js";
import { contentPage, resetContentDraft } from "./content.js";
import { backupSection } from "./retire.js";
import { canOpen, KNOWN_ROLES, ROLE_NOTE, enquiryCounts, postState, ENQ_STATUS, ENQ_TYPE } from "./lib-content.js";

const root = $("#root");

/* ---------- navigation ---------- */
const ICON = {
  dashboard: "M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10",
  bakers: "M4 20v-1a4 4 0 014-4h8a4 4 0 014 4v1M12 11a4 4 0 100-8 4 4 0 000 8z",
  enquiries: "M4 5h16v11H8l-4 4V5z",
  leads: "M9 11l3 3 8-8M20 12v7H4V5h11",
  "class": "M3 8l9-4 9 4-9 4-9-4zM7 10v5c0 1.5 2.5 3 5 3s5-1.5 5-3v-5M21 8v6",
  feedback: "M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1L3.2 9.4l6.1-.8z",
  vendors: "M3 9l2-5h14l2 5M4 9v11h16V9M9 20v-6h6v6",
  products: "M21 8l-9-5-9 5v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8",
  digital: "M12 3v11M8 10l4 4 4-4M4 17v3h16v-3",
  cities: "M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11zM12 12a2.5 2.5 0 100-5 2.5 2.5 0 000 5z",
  plans: "M3 7h18v10H3zM3 11h18M7 15h3",
  blog: "M5 4h11l3 3v13H5zM8 9h8M8 13h8M8 17h5",
  promotions: "M3 11v2l13 5V6L3 11zM16 8a4 4 0 010 8M6 14l1 5h3l-1-4",
  analytics: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  content: "M4 4h16v16H4zM4 9h16M9 9v11",
  settings: "M12 15a3 3 0 100-6 3 3 0 000 6zM19 12l2-1-2-4-2 1a7 7 0 00-2-1l-.5-2h-4L10 7a7 7 0 00-2 1L6 7 4 11l2 1a7 7 0 000 2l-2 1 2 4 2-1a7 7 0 002 1l.5 2h4l.5-2a7 7 0 002-1l2 1 2-4-2-1a7 7 0 000-2z"
};
const NAV = [
  ["dashboard", "Dashboard", 0], ["bakers", "Bakers", 0], ["enquiries", "Enquiries", 0], ["leads", "Baker Orders", 0], ["feedback", "Customer Feedback", 0], ["class", "Online Class", 0], ["vendors", "Vendors / Suppliers", 0],
  ["products", "Products", 0], ["digital", "Digital Store", 0], ["cities", "Cities", 0], ["plans", "Plans & Subscriptions", 0], ["blog", "Blog Management", 0],
  ["promotions", "Promotions", 0], ["analytics", "Analytics", 0], ["content", "Website Content", 0], ["settings", "Admin Settings", 0]
];

/* ---------- screens ---------- */
const brand = `<div class="brand"><span class="bb" aria-hidden="true">BB</span><div><b>Baker’s Bridge</b><small>Admin Console</small></div></div>`;

function showLogin() {
  root.innerHTML = `<main class="center"><div class="authbox cs">${brand}
    <h1>Sign in</h1><p class="sub">Only authorised administrators can use this page.</p>
    <form id="lf" novalidate>
      ${fld("lEmail", "Email", `<input id="lEmail" type="email" autocomplete="username" required>`)}
      ${fld("lPass", "Password", `<div class="pw"><input id="lPass" type="password" autocomplete="current-password" required><button type="button" class="linkbtn" id="lShow" aria-pressed="false">Show</button></div>`)}
      <p class="ferr big" id="lErr" role="alert"></p>
      <button class="btn gold wide" id="lBtn" type="submit">Sign in</button>
    </form>
    <button type="button" class="linkbtn" id="lForgot">Forgot your password?</button>
    <form id="rf" hidden novalidate><p class="hint">Enter your admin email. If it has an account, Firebase sends a reset link.</p>
      ${fld("rEmail", "Email", `<input id="rEmail" type="email" autocomplete="username">`)}
      <p class="note" id="rMsg" role="status"></p>
      <button class="btn ghost wide" id="rBtn" type="submit">Send reset link</button></form>
  </div></main>`;
  $("#lShow").onclick = e => { const i = $("#lPass"), on = i.type === "password"; i.type = on ? "text" : "password"; e.target.textContent = on ? "Hide" : "Show"; e.target.setAttribute("aria-pressed", String(on)); };
  $("#lForgot").onclick = () => { const f = $("#rf"); f.hidden = !f.hidden; if (!f.hidden) { $("#rEmail").value = $("#lEmail").value; $("#rEmail").focus(); } };
  $("#lf").onsubmit = async e => {
    e.preventDefault(); const em = $("#lEmail").value.trim(), pw = $("#lPass").value, err = $("#lErr"); err.textContent = "";
    if (!em || !pw) { err.textContent = "Enter your email and password."; return; }
    await busy($("#lBtn"), async () => { try { await S.be.signIn(em, pw); } catch (x) { console.error(x); err.textContent = friendly(x); } }, "Signing in…");
  };
  $("#rf").onsubmit = async e => {
    e.preventDefault(); const em = $("#rEmail").value.trim(), m = $("#rMsg"); m.textContent = "";
    if (!em) { m.textContent = "Enter your email first."; return; }
    await busy($("#rBtn"), async () => {
      try { await S.be.resetPassword(em); m.textContent = "If that email has an account, a reset link is on its way. Check your inbox and spam folder."; }
      catch (x) { m.textContent = /user-not-found/.test(String(x && x.code)) ? "If that email has an account, a reset link is on its way. Check your inbox and spam folder." : friendly(x); }
    }, "Sending…");
  };
}

function showGate(kind, extra = "") {
  const uid = S.user ? S.user.uid : "", email = S.user ? S.user.email : "";
  const body = {
    none: `<p>You are signed in as <b>${esc(email)}</b>, but this account is not set up as an admin.</p>
      <p>If you are the owner and this is the first time, create your admin record once in the Firebase console:</p>
      <ol class="steps"><li>Open <b>Firestore Database</b> and click <b>Start collection</b>.</li><li>Collection ID: <code>admin_users</code></li><li>Document ID: paste the account ID below.</li>
      <li>Add three fields: <code>role</code> (string) = <code>owner</code>, <code>active</code> (boolean) = <code>true</code>, <code>email</code> (string) = your email.</li><li>Save, then reload this page.</li></ol>
      <p class="hint">Your account ID:</p><div class="uidrow"><code id="uidBox">${esc(uid)}</code><button type="button" class="btn ghost sm" id="uidCopy">Copy</button></div>`,
    off: `<p>The admin account <b>${esc(email)}</b> is switched off. Ask the owner to switch it on.</p>`,
    role: `<p>You are signed in as <b>${esc(email)}</b>, but the role <b>${esc(S.admin && S.admin.role)}</b> is not recognised.</p><p>Ask the owner to change it to <code>owner</code>, <code>editor</code> or <code>support</code> in Admin Settings.</p>`,
    error: `<p>${esc(extra)}</p><button type="button" class="btn gold" id="retry">Try again</button>`
  }[kind];
  root.innerHTML = `<main class="center"><div class="authbox cs wide">${brand}<h1>${kind === "error" ? "Could not load" : "Not an admin yet"}</h1>${body}<div class="actions"><button type="button" class="btn ghost" id="gOut">Sign out</button></div></div></main>`;
  $("#gOut").onclick = () => S.be.signOut();
  const c = $("#uidCopy"); if (c) c.onclick = async () => { try { await navigator.clipboard.writeText(uid); c.textContent = "Copied"; } catch (e) { c.textContent = "Select and copy it by hand"; } };
  const r = $("#retry"); if (r) r.onclick = () => onAuth(S.user);
}

function renderShell() {
  root.innerHTML = `<div class="shell">
    <header class="mbar"><button type="button" id="navBtn" aria-label="Open menu" aria-expanded="false" aria-controls="side">☰</button><span>Baker’s Bridge Admin</span></header>
    <aside class="side" id="side" aria-label="Main menu">${brand}
      <nav><ul>${NAV.filter(([k]) => canOpen(S.admin.role, k)).map(([k, t, ph]) => `<li><a href="#/${k}" data-r="${k}"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[k]}"/></svg><span>${esc(t)}</span>${ph ? `<em class="ph" title="Coming in Phase ${ph}">Phase ${ph}</em>` : ""}</a></li>`).join("")}</ul></nav>
      <div class="who"><span title="${esc(S.user.email)}">${esc(S.user.email)}</span><small>${esc(S.admin.role)}</small><button type="button" class="btn ghost sm" id="outBtn">Sign out</button></div>
    </aside>
    <main id="main" tabindex="-1"><div id="view"></div></main></div>`;
  $("#outBtn").onclick = () => S.be.signOut();
  $("#navBtn").onclick = () => { const o = $("#side").classList.toggle("open"); $("#navBtn").setAttribute("aria-expanded", String(o)); };
}

/* ---------- pages ---------- */
function roleHome(el) {
  const role = S.admin.role;
  const cards = role === "editor"
    ? [["Blog posts", S.posts.length], ["Published", S.posts.filter(p => postState(p).kind === "live").length], ["Scheduled", S.posts.filter(p => postState(p).kind === "scheduled").length], ["Drafts", S.posts.filter(p => p.status !== "published").length]]
    : (() => { const c = enquiryCounts(S.enquiries); return [["All enquiries", c.total], ["New", c.new], ["Contacted", c.contacted], ["In Progress", c.in_progress], ["Closed", c.closed]]; })();
  const err = role === "editor" ? S.postsError : S.enquiriesError, go = role === "editor" ? ["#/blog", "Open Blog Management"] : ["#/enquiries", "Open Enquiries"];
  el.innerHTML = `<div class="page-head"><div><h1>Welcome</h1><p class="sub">You are signed in as <b>${esc(S.user.email)}</b> (${esc(role)}). ${esc(ROLE_NOTE[role] || "")}</p></div></div>
    ${err ? `<div class="note warn"><b>Some records could not be loaded.</b> Ask the owner to publish the latest Firebase security rules.</div>` : ""}
    <div class="stats">${cards.map(([k, v]) => `<div class="stat cs"><span>${esc(k)}</span><b>${err ? "—" : v}</b></div>`).join("")}</div>
    <section class="cs panel"><div class="actions"><a class="btn gold" href="${go[0]}">${go[1]}</a></div></section>`;
}

function dashboard(el) {
  if (S.admin.role !== "owner") { roleHome(el); return; }
  const B = S.bakers, V = S.vendorsError ? [] : S.vendors, Q = S.enquiriesError ? [] : S.enquiries, n = f => B.filter(f).length, live = n(isLive), sk = B.map(b => subState(b).kind);
  const week = Date.now() - 7 * 864e5, fresh = B.filter(b => b.createdAt > week).length + V.filter(v => v.createdAt > week).length;
  const pendB = B.filter(b => b.verification.status === "pending"), pendV = V.filter(v => v.status === "pending"), pend = pendB.length + pendV.length;
  const vOn = V.filter(v => v.status === "approved" && v.visible && v.consent).length, qc = enquiryCounts(Q);
  const stats = [
    ["Total bakers", B.length, `${live} on the website`],
    ["Suppliers", S.vendorsError ? "—" : V.length, `${vOn} shown`],
    ["Customer enquiries", S.enquiriesError ? "—" : Q.length, `${qc.new} new`],
    ["Cities", S.cities.length, "Set up"],
    ["New listings", fresh, "Last 7 days"],
    ["Pending approvals", pend, pend ? "Needs review" : "All clear", "dk"]];
  const more = [["Verified bakers", n(b => b.verification.status === "verified")], ["Available", n(b => b.available)], ["Unavailable", n(b => !b.available)], ["On Basic Growth", n(b => b.plan === "basic_growth")],
    ["Renewals due in 7 days", sk.filter(k => k === "due").length], ["Expired subscriptions", sk.filter(k => k === "expired").length], ["Products listed", B.reduce((a, b) => a + b.products.length, 0)],
    ["Published blog posts", S.postsError ? "—" : S.posts.filter(p => postState(p).kind === "live").length]];
  const st = !S.snap ? ["warn", "Not published yet", "The website is not reading from this admin yet. Press Publish to website."]
    : S.snap.count !== live ? ["warn", "Out of date", `The website shows ${S.snap.count} baker${S.snap.count === 1 ? "" : "s"} but ${live} should be live. Press Publish to website.`]
    : ["ok", "Up to date", `The website shows ${S.snap.count} baker${S.snap.count === 1 ? "" : "s"}.`];
  /* Baker & supplier management: anything waiting for approval first, then the most recently changed */
  const bChip = b => b.verification.status === "pending" ? `<span class="chip warn">Pending</span>` : isLive(b) ? `<span class="chip ok">On website</span>` : `<span class="chip">Not shown</span>`;
  const vChip = v => v.status === "pending" ? `<span class="chip warn">Pending</span>` : v.status === "declined" ? `<span class="chip bad">Declined</span>` : v.visible && v.consent ? `<span class="chip ok">On website</span>` : `<span class="chip">Approved</span>`;
  const rows = [...B.map(b => ({ k: "b", name: b.name, type: "Home Baker", city: b.city, chip: bChip(b), pend: b.verification.status === "pending", at: b.updatedAt || b.createdAt || 0, go: "#/bakers" })),
    ...V.map(v => ({ k: "v", name: v.name, type: "Supplier", city: v.city, chip: vChip(v), pend: v.status === "pending", at: v.updatedAt || v.createdAt || 0, go: "#/vendors" }))]
    .sort((a, b) => (b.pend - a.pend) || (b.at - a.at)).slice(0, 6);
  const enq = [...Q].sort((a, b) => String(b.date).localeCompare(String(a.date)) || (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 5);
  const eChip = s => `<span class="chip ${({ new: "warn", contacted: "gold", in_progress: "gold", closed: "ok" })[s] || ""}">${esc(ENQ_STATUS[s] || s)}</span>`;
  const byCity = Object.entries(B.filter(isLive).reduce((m, b) => (m[b.city] = (m[b.city] || 0) + 1, m), {})).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const cmax = Math.max(1, ...byCity.map(c => c[1]));
  const recent = [...B].filter(b => b.updatedAt).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5);
  el.innerHTML = `<div class="page-head"><div><h1>Dashboard Overview</h1><p class="sub">Curated listings, supplier onboarding, enquiries and website status.</p></div>
      <div class="actions"><a class="btn ghost" href="#/vendors?add">+ Add Supplier</a><a class="btn dk" href="#/bakers?add">+ Add Baker</a></div></div>
    <div class="stats">${stats.map(([k, v, sub, cls]) => `<div class="stat cs${cls ? " " + cls : ""}"><span>${esc(k)}</span><b>${v}</b><small>${esc(sub)}</small></div>`).join("")}</div>
    <div class="dash"><div class="dash-l">
      <section class="cs dpanel"><header><div><h2>Baker &amp; Supplier Management</h2><p>Approve profiles, check what is on the website, or open a record to edit it.</p></div>${pend ? `<span class="chip warn">${pend} pending</span>` : `<span class="chip ok">Nothing pending</span>`}</header>
        ${rows.length ? `<div class="tablewrap"><table class="tbl mtbl"><thead><tr><th>Business</th><th>Type</th><th>City</th><th>Status</th><th style="text-align:right">Action</th></tr></thead><tbody>${rows.map(r => `<tr><td><b>${esc(r.name)}</b></td><td><span class="ttag">${r.type}</span></td><td>${esc(r.city || "—")}</td><td>${r.chip}</td><td style="text-align:right"><a class="btn ${r.pend ? "dk" : "ghost"} sm" href="${r.go}">${r.pend ? "Review" : "Open"}</a></td></tr>`).join("")}</tbody></table></div>` : `<p class="empty">No bakers or suppliers yet. Add your first one with the buttons above.</p>`}
        <footer><a href="#/bakers">All bakers</a> · <a href="#/vendors">All suppliers</a></footer></section>
      <section class="cs dpanel"><header><div><h2>Customer Enquiries</h2><p>The latest celebration-cake and growth-service enquiries you logged.</p></div><a class="btn ghost sm" href="#/enquiries">Open enquiries</a></header>
        ${S.enquiriesError ? `<p class="empty">Enquiries could not be loaded. Publish the latest Firebase security rules.</p>` : enq.length ? `<div class="tablewrap"><table class="tbl"><thead><tr><th>Customer</th><th>About</th><th>Date</th><th>Status</th></tr></thead><tbody>${enq.map(q => `<tr><td><b>${esc(q.customerName || "—")}</b></td><td>${esc(q.interest || ENQ_TYPE[q.type] || "—")}</td><td>${esc(fmtDate(q.date) || q.date || "—")}</td><td>${eChip(q.status)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="empty">No enquiries logged yet.</p>`}</section>
      <section class="cs dpanel"><header><div><h2>More numbers</h2><p>Live counts from your Firebase records.</p></div></header><div class="dcard"><div class="stats">${more.map(([k, v]) => `<div class="stat cs"><span>${esc(k)}</span><b>${v}</b></div>`).join("")}</div></div></section>
    </div><aside class="dash-r">
      <section class="cs dcard dk"><h2>Website status</h2><p><span class="chip ${st[0]}">${st[1]}</span></p>
        <dl class="drows"><div><dt>Bakers on the website</dt><dd>${S.snap ? S.snap.count : "—"}</dd></div><div><dt>Bakers set to show</dt><dd>${live}</dd></div><div><dt>Suppliers shown</dt><dd>${vOn}</dd></div><div><dt>Last published</dt><dd class="g">${S.snap ? esc(fmtDateTime(S.snap.generatedAt)) : "Never"}</dd></div></dl>
        <p>${esc(st[2])}</p><div class="actions"><button type="button" class="btn gold wide" id="dPub">Publish to website</button></div></section>
      <section class="cs dcard"><h2>Bakers by city</h2>${byCity.length ? `<ul class="bars">${byCity.map(([c, v]) => `<li><span class="bl">${esc(c)}</span><span class="btrack" aria-hidden="true"><span class="bfill" style="width:${Math.round(v / cmax * 100)}%"></span></span><b class="bv">${v}</b></li>`).join("")}</ul>` : `<p class="hint">Shows once a baker is on the website.</p>`}</section>
      <section class="cs dcard"><h2>Quick actions</h2><div class="actions col"><a class="btn ghost" href="#/bakers?add">+ Add a baker</a><a class="btn ghost" href="#/vendors?add">+ Add a supplier</a><a class="btn ghost" href="#/enquiries">Log an enquiry</a></div></section>
      <section class="cs dcard"><h2>Recent activity</h2>${recent.length ? `<ul class="act">${recent.map(b => `<li><b>${esc(b.name)}</b> <span>edited ${esc(fmtDateTime(b.updatedAt))}</span></li>`).join("")}</ul>` : "<p>Nothing yet. Activity shows here once you add or edit a baker.</p>"}</section>
    </aside></div>`;
  $("#dPub", el).onclick = async e => { await publishNow(e.currentTarget); dashboard(el); };
}

async function importPage(el) {
  el.innerHTML = `<div class="page-head"><div><h1>Import from the old admin</h1><p class="sub">Copies the baker records from your old admin page (the Markdown files) into Firebase, then checks them against the originals.</p></div></div><div id="impBody" class="cs panel">Loading the old records…</div>`;
  const body = $("#impBody", el);
  let recs;
  try { const r = await fetch("migration/bakers.json", { cache: "no-store" }); if (!r.ok) throw new Error(r.status); recs = await r.json(); if (!Array.isArray(recs)) throw new Error("bad file"); }
  catch (e) { body.innerHTML = `<p>The list of old records could not be loaded (<code>admin-new/migration/bakers.json</code>). Check that the file was uploaded.</p>`; return; }
  const draw = () => {
    const rows = recs.map(r => { const saved = S.bakers.find(b => b.id === r.id); return { r, saved, diffs: saved ? diffRecords(r, saved) : null }; });
    const todo = rows.filter(x => !x.saved).length;
    body.innerHTML = `<table class="tbl"><thead><tr><th>Baker</th><th>Web address ID</th><th>On the old site</th><th>In Firebase</th><th>Check against original</th></tr></thead><tbody>
      ${rows.map(({ r, saved, diffs }) => `<tr><td><b>${esc(r.name)}</b><br><small>${esc(r.city)}</small></td><td><code>${esc(r.id)}</code></td><td>${r.published && r.consent ? "Shown" : "Not shown"}</td>
        <td>${saved ? `<span class="chip ok">Imported</span>` : `<span class="chip">Not yet</span>`}</td>
        <td>${!saved ? "—" : diffs.length ? `<span class="chip bad">${diffs.length} difference${diffs.length === 1 ? "" : "s"}</span><ul class="diffs">${diffs.map(d => `<li><code>${esc(d.field)}</code>: original <q>${esc(JSON.stringify(d.original))}</q>, now <q>${esc(JSON.stringify(d.saved))}</q></li>`).join("")}</ul>` : `<span class="chip ok">All fields match</span>`}</td></tr>`).join("")}</tbody></table>
      <p class="hint">City names are tidied (CHENNAI becomes Chennai). Nothing in the old admin is changed or deleted by this import.</p>
      <div class="actions"><button type="button" class="btn gold" id="impGo"${todo ? "" : " disabled"}>${todo ? `Import ${todo} record${todo === 1 ? "" : "s"}` : "Everything is imported"}</button><button type="button" class="btn ghost" id="impPub">Publish to website</button></div>`;
    $("#impGo", body).onclick = async e => {
      await busy(e.currentTarget, async () => {
        let ok = 0;
        for (const x of rows.filter(x => !x.saved)) {
          try { const { id, ...doc } = x.r; await S.be.setBaker(id, doc); S.bakers.push(normalize({ id, ...doc })); ok++; } catch (err) { fail(err, `Could not import ${x.r.name}.`); }
        }
        if (ok) toast(`Imported ${ok} record${ok === 1 ? "" : "s"}. Check the table, then press Publish to website.`);
        draw();
      }, "Importing…");
    };
    $("#impPub", body).onclick = e => publishNow(e.currentTarget);
  };
  draw();
}

async function settings(el) {
  const ready = uploadReady(), owner = S.admin.role === "owner";
  el.innerHTML = `<div class="page-head"><div><h1>Admin Settings</h1><p class="sub">Your account, admin team, backup and a security check.</p></div></div>
    <div class="grid2">
    <section class="cs panel"><h2>Your account</h2><dl class="kv"><dt>Email</dt><dd>${esc(S.user.email)}</dd><dt>Role</dt><dd>${esc(S.admin.role)} <small>${esc(ROLE_NOTE[S.admin.role] || "")}</small></dd><dt>Account ID</dt><dd><code>${esc(S.user.uid)}</code></dd></dl>
      <div class="actions"><button type="button" class="btn ghost" id="sReset">Email me a password reset link</button><button type="button" class="btn ghost" id="sOut">Sign out</button></div><p class="note" id="sMsg" role="status"></p></section>
    <section class="cs panel"><h2>Connections</h2><dl class="kv"><dt>Firebase project</dt><dd><code>${esc(FIREBASE.projectId)}</code></dd>
      <dt>Image upload</dt><dd>${ready ? `<span class="chip ok">Ready</span>` : `<span class="chip warn">Not set up</span> Add the Cloudinary cloud name and upload preset in <code>config.js</code>. Until then, paste image links.`}</dd></dl></section></div>
    ${owner ? `<section class="cs panel"><h2>Admin team</h2><div id="teamBox">Loading…</div></section>
    <section class="cs panel" id="bkBox"></section>
    <section class="cs panel"><h2>Security check</h2><p>Tests your live Firebase rules from the outside, the way a stranger on the internet would. Run it after you publish the rules.</p>
      <div class="actions"><button type="button" class="btn gold" id="sCheck">Run security check</button></div><ul class="checks" id="chkList" aria-live="polite"></ul></section>` : ""}`;
  $("#sOut", el).onclick = () => S.be.signOut();
  $("#sReset", el).onclick = async e => { await busy(e.currentTarget, async () => { try { await S.be.resetPassword(S.user.email); $("#sMsg", el).textContent = "Reset link sent. Check your inbox and spam folder."; } catch (x) { fail(x); } }, "Sending…"); };
  if (owner) { $("#sCheck", el).onclick = e => busy(e.currentTarget, () => runChecks($("#chkList", el)), "Checking…"); drawTeam($("#teamBox", el)); backupSection($("#bkBox", el)); }
}

async function drawTeam(box) {
  let admins; try { admins = await S.be.listAdmins(); } catch (e) { box.innerHTML = `<p class="ferr show">${esc(friendly(e))}</p>`; return; }
  box.innerHTML = `<div class="tablewrap"><table class="tbl"><thead><tr><th>Email</th><th>Role</th><th>Status</th><th>Account ID</th><th></th></tr></thead><tbody>${admins.map(a => `<tr><td>${esc(a.email || "—")}</td><td>${esc(a.role)}</td><td>${a.active ? `<span class="chip ok">Active</span>` : `<span class="chip bad">Off</span>`}</td><td><code>${esc(a.id)}</code></td>
    <td class="tact">${a.id === S.user.uid ? "<small>You</small>" : `<button type="button" class="btn ghost sm" data-uid="${esc(a.id)}">${a.active ? "Switch off" : "Switch on"}</button>`}</td></tr>`).join("")}</tbody></table></div>
    <form id="admForm" class="inline" novalidate><h3>Add an admin</h3><p class="hint">The person must first have a Firebase sign-in (Authentication, Users). Copy their account ID from there. Roles: owner can do everything; editor writes and publishes the blog (and sees nothing else); support keeps the enquiry log (and sees bakers and suppliers only to pick names).</p>
      <div class="three">${fld("aUid", "Account ID", `<input id="aUid" autocomplete="off">`)}${fld("aEmail", "Email", `<input id="aEmail" type="email" autocomplete="off">`)}${fld("aRole", "Role", `<select id="aRole"><option value="editor">editor</option><option value="support">support</option><option value="owner">owner</option></select>`)}</div>
      <button type="submit" class="btn ghost" id="aBtn">Add admin</button></form>`;
  box.onclick = async e => {
    const b = e.target.closest("[data-uid]"); if (!b) return; const a = admins.find(x => x.id === b.dataset.uid);
    await busy(b, async () => { try { const { id, ...rec } = a; await S.be.setAdmin(id, { ...rec, active: !a.active }); toast("Saved."); drawTeam(box); } catch (x) { fail(x); } });
  };
  $("#admForm", box).onsubmit = async e => {
    e.preventDefault(); const uid = $("#aUid", box).value.trim(), em = $("#aEmail", box).value.trim(), role = $("#aRole", box).value;
    if (!/^[A-Za-z0-9]{20,40}$/.test(uid)) { $("#e_aUid", box).textContent = "That does not look like an account ID."; return; } $("#e_aUid", box).textContent = "";
    if (role === "owner" && !(await confirmBox({ title: "Add another owner?", ok: "Add owner", danger: true, body: "<p>An owner can change everything, including other admins. Only do this for someone you fully trust.</p>" }))) return;
    await busy($("#aBtn", box), async () => { try { await S.be.setAdmin(uid, { role, active: true, email: em }); toast("Admin added."); drawTeam(box); } catch (x) { fail(x); } }, "Saving…");
  };
}

/* Looks at the live Firebase rules from the outside. Every "should be refused" request is sent without a sign-in. */
async function runChecks(list) {
  const base = `https://firestore.googleapis.com/v1/projects/${FIREBASE.projectId}/databases/(default)/documents`, key = "key=" + encodeURIComponent(FIREBASE.apiKey);
  const items = [];
  const add = (state, name, detail = "", soft = false) => { items.push([state, name, detail, soft]); list.innerHTML = items.map(([s, n, d]) => `<li class="${s}"><span class="dot" aria-hidden="true"></span><div><b>${esc(n)}</b><span class="sr"> ${s === "pass" ? "passed" : s === "fail" ? "failed" : "needs attention"}.</span>${d ? `<small>${esc(d)}</small>` : ""}</div></li>`).join(""); };
  const call = async (method, path, body) => {
    try { const r = await fetch(`${base}/${path}${path.includes("?") ? "&" : "?"}${key}`, { method, cache: "no-store", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined }); return r.status; }
    catch (e) { return 0; }
  };
  const mustRefuse = async (name, method, path, body) => {
    const s = await call(method, path, body);
    if (s === 403) add("pass", name);
    else if (s === 0) add("warn", name, "Your browser could not reach Firebase to run this check.");
    else if (s >= 200 && s < 300) add("fail", name, "A stranger on the internet was ALLOWED to do this. Publish the security rules now.");
    else add("warn", name, "Unexpected answer from Firebase (" + s + "). Check that the rules were published and the database exists.");
    return s;
  };
  list.innerHTML = "";
  add(S.admin && S.admin.role === "owner" && S.admin.active ? "pass" : "fail", "You are signed in as an active owner");
  try { await S.be.listBakers(); add("pass", "Admin can read baker records"); } catch (e) { add("fail", "Admin can read baker records", friendly(e)); }
  const s = await call("GET", "site_content/bakers_snapshot");
  add(s === 200 ? "pass" : s === 404 ? "warn" : s === 0 ? "warn" : "fail", "The website can read the published bakers list",
    s === 200 ? "" : s === 404 ? "Allowed, but nothing is published yet. Press Publish to website." : s === 403 ? "The rules refused it. Publish the security rules." : s === 0 ? "Your browser could not reach Firebase to run this check." : "Unexpected answer (" + s + ").", s === 404);
  await mustRefuse("Strangers cannot read baker records", "GET", "bakers");
  await mustRefuse("Strangers cannot read admin accounts", "GET", "admin_users");
  await mustRefuse("Strangers cannot read cities", "GET", "cities");
  try { await S.be.listCities(); add("pass", "Admin can read cities (latest rules are published)"); } catch (e) { add("fail", "Admin can read cities", "The latest security rules are not published yet. Paste the new firestore.rules into Firestore, Rules, and press Publish."); }
  await mustRefuse("Strangers cannot read enquiries", "GET", "enquiries");
  await mustRefuse("Strangers cannot read suppliers", "GET", "vendors");
  await mustRefuse("Strangers cannot list blog drafts", "GET", "blog_posts");
  await mustRefuse("Strangers cannot read promotions", "GET", "promotions");
  for (const [name, fn] of [["enquiries", () => S.be.listEnquiries()], ["suppliers", () => S.be.listVendors()], ["blog posts", () => S.be.listPosts()], ["promotions", () => S.be.listPromotions()]]) {
    try { await fn(); add("pass", `Admin can read ${name} (latest rules are published)`); } catch (e) { add("fail", `Admin can read ${name}`, "The latest security rules are not published yet. Paste the new firestore.rules into Firestore, Rules, and press Publish."); }
  }
  try {
    const r = await fetch(`${base}:runQuery?${key}`, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "blog_posts" }], where: { fieldFilter: { field: { fieldPath: "status" }, op: "EQUAL", value: { stringValue: "published" } } }, limit: 1 } }) });
    add(r.status === 200 ? "pass" : "fail", "The blog sync job can read published posts", r.status === 200 ? "" : r.status === 403 ? "The rules refused it. Publish the latest security rules, otherwise published posts cannot reach the website." : "Unexpected answer (" + r.status + ").");
  } catch (e) { add("warn", "The blog sync job can read published posts", "Your browser could not reach Firebase to run this check."); }
  const h = await call("GET", "site_content/homepage");
  add(h === 200 || h === 404 ? "pass" : h === 0 ? "warn" : "fail", "The website can read the homepage content", h === 200 ? "" : h === 404 ? "Allowed. Nothing has been saved in Website Content yet." : h === 403 ? "The rules refused it. Publish the latest security rules." : h === 0 ? "Your browser could not reach Firebase to run this check." : "Unexpected answer (" + h + ").");
  try { await S.be.getContent(); add("pass", "Admin can read the homepage content (latest rules are published)"); } catch (e) { add("fail", "Admin can read the homepage content", friendly(e)); }
  const w = await mustRefuse("Strangers cannot write anything", "PATCH", "_probe/check", { fields: { t: { stringValue: "probe" } } });
  if (w >= 200 && w < 300) await call("DELETE", "_probe/check");
  const w2 = await mustRefuse("Strangers cannot change the website content", "PATCH", "site_content/_probe", { fields: { t: { stringValue: "probe" } } });
  if (w2 >= 200 && w2 < 300) await call("DELETE", "site_content/_probe");
  add(uploadReady() ? "pass" : "warn", "Image upload is set up", uploadReady() ? "" : "Add the Cloudinary details in config.js. You can still paste image links.", true);
}

/* ---------- router ---------- */
function route() {
  if (!S.admin || !$("#view")) return;
  const [r0, qs] = (location.hash.replace(/^#\/?/, "") || "dashboard").split("?"), known = NAV.some(n => n[0] === r0) || r0 === "import", r = known && canOpen(S.admin.role, r0) ? r0 : "dashboard";
  const el = $("#view");
  $$("#side a[data-r]").forEach(a => { if (a.dataset.r === r) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  $("#side").classList.remove("open"); $("#navBtn").setAttribute("aria-expanded", "false");
  document.title = ({ import: "Import" }[r] || NAV.find(n => n[0] === r)[1]) + " · Baker’s Bridge Admin";
  if (r === "dashboard") dashboard(el);
  else if (r === "bakers") { bakersPage(el); if (/^add/.test(qs || "")) { history.replaceState(null, "", "#/bakers"); openEditor(null, () => bakersPage(el)); } }
  else if (r === "products") productsPage(el);
  else if (r === "digital") digitalPage(el);
  else if (r === "leads") leadsPage(el);
  else if (r === "feedback") feedbackPage(el);
  else if (r === "class") classPage(el);
  else if (r === "plans") plansPage(el);
  else if (r === "cities") citiesPage(el);
  else if (r === "enquiries") enquiriesPage(el);
  else if (r === "vendors") { vendorsPage(el); if (/^add/.test(qs || "")) { history.replaceState(null, "", "#/vendors"); const go = () => { const b = $("#vdAdd"); if (b) b.click(); else setTimeout(go, 150); }; setTimeout(go, 50); } }
  else if (r === "blog") blogPage(el);
  else if (r === "promotions") promotionsPage(el);
  else if (r === "analytics") analyticsPage(el);
  else if (r === "content") contentPage(el);
  else if (r === "settings") settings(el);
  else if (r === "import") importPage(el);
  else dashboard(el);
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);

/* ---------- sign-in state ---------- */
async function loadAll() {
  const role = S.admin.role, owner = role === "owner";
  const soft = async (key, errKey, fn, sort) => { try { const v = await fn(); S[key] = sort ? v.sort(sort) : v; S[errKey] = false; } catch (e) { console.error(e); S[key] = []; S[errKey] = true; } };
  // Each role loads only what its security rules allow it to read.
  if (owner) S.bakers = (await S.be.listBakers()).map(normalize);
  else if (role === "support") { try { S.bakers = (await S.be.listBakers()).map(normalize); } catch (e) { console.error(e); S.bakers = []; } }
  // Everything added after Phase 1 is loaded "softly": if the latest security rules are not published yet, the rest of the admin must still work.
  if (owner) await soft("cities", "citiesError", () => S.be.listCities(), (a, b) => String(a.name).localeCompare(String(b.name)));
  if (owner || role === "support") { await soft("vendors", "vendorsError", () => S.be.listVendors()); await soft("enquiries", "enquiriesError", () => S.be.listEnquiries()); }
  if (owner || role === "editor") await soft("posts", "postsError", () => S.be.listPosts());
  if (owner) {
    await soft("promos", "promosError", () => S.be.listPromotions());
    try { S.content = await S.be.getContent(); S.contentError = false; } catch (e) { console.error(e); S.content = null; S.contentError = true; }
  }
  if (owner) { try { S.snap = await S.be.getSnapshotMeta(); } catch (e) { S.snap = null; } }
  S.loaded = true;
}
async function onAuth(user) {
  S.user = user; S.admin = null; S.loaded = false; resetContentDraft();
  if (!user) { showLogin(); return; }
  root.innerHTML = `<main class="center"><p class="boot" role="status">Loading…</p></main>`;
  try { S.admin = await S.be.getAdmin(user.uid); } catch (e) { console.error(e); showGate("error", friendly(e)); return; }
  if (!S.admin) { showGate("none"); return; }
  if (S.admin.active !== true) { showGate("off"); return; }
  if (!KNOWN_ROLES.includes(S.admin.role)) { showGate("role"); return; }
  try { await loadAll(); } catch (e) { console.error(e); showGate("error", friendly(e)); return; }
  renderShell(); route();
}

(async function boot() {
  try { S.be = window.__BB_TEST_BACKEND || await (await import("./backend-firebase.js")).createBackend(); }
  catch (e) { console.error(e); root.innerHTML = `<main class="center"><div class="authbox cs"><h1>Could not start</h1><p>The Firebase code could not be loaded. Check your internet connection and reload the page.</p><button type="button" class="btn gold" id="reloadBtn">Reload</button></div></main>`; $("#reloadBtn").onclick = () => location.reload(); return; }
  S.be.onAuth(onAuth);
})();
