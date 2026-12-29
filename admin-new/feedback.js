/* Baker's Bridge admin - Customer Feedback: what customers say about a baker. It shows on the baker's page only after you approve it.
   The records live on the store server (store-api/src/feedback.js), not in Firebase. */
import { S, $, $$, toast, busy, confirmBox, fld, selectHtml, setErrors } from "./ui.js";
import { esc, fmtDay, fmtDateTime } from "./lib.js";
import { chip } from "./data.js";
import { base, call } from "./digital.js";

const STATUS = { "": "Waiting", shown: "On the website", hidden: "Hidden" }, TONE = { "": "warn", shown: "ok", hidden: "" };
const VIEW = [["all", "All", "Every baker"], ["", "Waiting", "Read and decide"], ["shown", "On the website", "Approved by you"], ["hidden", "Hidden", "Not shown"]];
const F = { list: [], q: "", st: "all", baker: "" };
const bakerName = id => (S.bakers.find(b => b.id === id) || {}).name || id;
const bakers = () => S.bakers.map(b => [b.id, b.name]).sort((a, b) => a[1].localeCompare(b[1]));
const today = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);
const bad = e => { console.error(e); toast(e.message, "err"); };
const put = f => { const i = F.list.findIndex(x => x.id === f.id); if (i >= 0) F.list[i] = f; else F.list.unshift(f); };
const stars = n => n ? `<span role="img" aria-label="${n} out of 5 stars" style="color:#A67C1F;letter-spacing:2px">${"★".repeat(n)}</span><br>` : "";

export async function feedbackPage(el) {
  const head = `<div class="page-head"><div><h1>Customer Feedback</h1><p class="sub">What customers write on a baker’s page waits here. It shows on the website only after you approve it.</p></div><div class="actions"><button type="button" class="btn ghost" id="fbRef">Refresh</button><button type="button" class="btn ghost" id="fbLink">Copy a baker’s link</button><button type="button" class="btn gold" id="fbAdd">+ Add feedback</button></div></div>`;
  el.innerHTML = head + `<p class="boot" role="status">Loading…</p>`; const mine = $("#fbRef", el); mine.onclick = () => feedbackPage(el);
  try {
    if (!await base()) throw new Error("The store server is not connected yet.");
    const all = []; let next = "";
    do { const r = await call("GET", "/admin/feedback" + (next ? "?before=" + encodeURIComponent(next) : "")); all.push(...r.feedback); next = r.next; } while (next);
    F.list = all;
  } catch (e) {
    console.error(e); if (!mine.isConnected) return;
    el.innerHTML = head + `<div class="note warn"><b>The list could not load.</b> ${esc(e.message)}</div>`; $("#fbRef", el).onclick = () => feedbackPage(el); return;
  }
  if (mine.isConnected) page(el, head);   // unless another page was opened while loading
}

function page(el, head) {
  const again = () => page(el, head);
  el.innerHTML = head + `<div class="stats" style="grid-template-columns:repeat(auto-fit,minmax(145px,1fr))">${VIEW.map(([k, t, s]) => `<button type="button" class="stat cs statbtn" data-st="${k}"><span>${t}</span><b>${F.list.filter(f => k === "all" || f.status === k).length}</b><small>${s}</small></button>`).join("")}</div>
    <div class="toolbar cs"><label class="sr" for="fbQ">Search</label><input id="fbQ" type="search" placeholder="Search by customer, number or words" value="${esc(F.q)}">${selectHtml("fbB", "All bakers", bakers(), F.baker)}</div><div id="fbBox"></div>`;
  $("#fbRef", el).onclick = () => feedbackPage(el);
  $("#fbLink", el).onclick = copyLink;
  $("#fbAdd", el).onclick = () => openForm(null, again);
  $("#fbQ", el).oninput = e => { F.q = e.target.value; draw(el); };
  $("#fbB", el).onchange = e => { F.baker = e.target.value; draw(el); };
  $$(".statbtn", el).forEach(b => b.onclick = () => { F.st = b.dataset.st; draw(el); });
  $("#fbBox", el).onclick = async e => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const f = F.list.find(x => x.id === b.closest("[data-id]").dataset.id), act = b.dataset.act;
    if (act === "edit") return openForm(f, again);
    if (act === "delete") {
      if (!await confirmBox({ title: "Delete this feedback?", ok: "Delete", danger: true, body: `<p>The feedback from <b>${esc(f.name)}</b> will be erased. This cannot be undone.</p>` })) return;
      try { await call("DELETE", "/admin/feedback/" + f.id); F.list = F.list.filter(x => x !== f); toast("Deleted."); again(); } catch (x) { bad(x); }
      return;
    }
    await busy(b, async () => { try { put(await call("POST", `/admin/feedback/${f.id}/status`, { status: act })); toast(act === "shown" ? `It is on ${bakerName(f.bakerId)}’s page now.` : "Hidden from the website."); again(); } catch (x) { bad(x); } });
  };
  draw(el);
}

function draw(el) {
  $$(".statbtn", el).forEach(b => b.setAttribute("aria-pressed", String(b.dataset.st === F.st)));
  const box = $("#fbBox", el), s = F.q.trim().toLowerCase(), list = F.list.filter(f => (F.st === "all" || f.status === F.st) && (!F.baker || f.bakerId === F.baker) && (!s || [f.name, f.phone, f.text, f.item, bakerName(f.bakerId)].join(" ").toLowerCase().includes(s)));
  if (!F.list.length) { box.innerHTML = `<div class="empty cs"><h3>No feedback yet</h3><p>Press “Copy a baker’s link” and send it to the baker, who can send it to customers. If a customer’s feedback reached you another way, press “+ Add feedback”.</p></div>`; return; }
  if (!list.length) { box.innerHTML = `<div class="empty cs"><h3>Nothing here</h3><p>Try another group, baker or search.</p></div>`; return; }
  const btn = (act, t, gold) => `<button type="button" class="btn ${gold ? "gold" : "ghost"} sm" data-act="${act}">${t}</button>`;
  box.innerHTML = `<p class="count" aria-live="polite">${list.length} of ${F.list.length}</p><div class="tablewrap cs"><table class="tbl"><thead><tr><th>Date</th><th>Baker</th><th>Customer</th><th>Feedback</th><th>Status</th><th></th></tr></thead><tbody>${list.map(f => `<tr data-id="${esc(f.id)}">
    <td>${esc(fmtDay(f.givenOn))}</td><td><b>${esc(bakerName(f.bakerId))}</b></td><td><b>${esc(f.name)}</b><br><small>${f.phone ? "+" + esc(f.phone) : "No number"}</small></td><td class="msg" style="white-space:pre-line">${stars(f.rating)}${esc(f.text)}${f.item ? `<br><small>Ordered: ${esc(f.item)}</small>` : ""}</td>
    <td>${chip(TONE[f.status], STATUS[f.status])}<br><small>${f.source === "admin" ? "Added by you" : "From the website"}</small></td>
    <td class="tact"><div style="display:grid;gap:6px">${f.status === "shown" ? "" : btn("shown", "Approve", true)}${f.status === "hidden" ? btn("delete", "Delete") : btn("hidden", "Hide")}${f.source === "admin" ? btn("edit", "Edit") : ""}</div></td></tr>`).join("")}</tbody></table></div>`;
}

const open = (title, sub, body, foot) => {
  const d = $("#dlg");
  d.innerHTML = `<form class="dlg-in" novalidate><div class="dlg-head"><div><h2>${title}</h2><p class="sub">${sub}</p></div><button type="button" class="x" data-close aria-label="Close">×</button></div><div class="dlg-body">${body}</div><div class="dlg-foot"><button type="button" class="btn ghost" data-close>Close</button><button type="submit" class="btn gold" id="fb_go">${foot}</button></div></form>`;
  $$("[data-close]", d).forEach(x => x.onclick = () => d.close()); d.showModal(); return d;
};

/* The link opens the baker's page with the feedback form already open. Only published bakers have a page. */
function copyLink() {
  const d = open("Copy a baker’s feedback link", "Send it to the baker. When a customer opens it, the feedback form is ready to fill.", fld("fb_lb", "Baker", selectHtml("fb_lb", "Choose the baker", bakers().filter(([id]) => S.bakers.some(b => b.id === id && b.published && b.consent)), F.baker)), "Copy link");
  $("form", d).onsubmit = async e => {
    e.preventDefault(); const id = $("#fb_lb", d).value; if (!id) return setErrors(d, { fb_lb: "Choose the baker." });
    const link = `${location.origin}/bakers/${id}/#feedback`; d.close();
    try { await navigator.clipboard.writeText(link); toast("Link copied."); } catch (x) { toast("The link is " + link, "ok", 15000); }
  };
}

/* Feedback that reached you outside the website: a WhatsApp message, a screenshot, a call. */
function openForm(f, done) {
  const v = f || { bakerId: F.baker, rating: 0, text: "", item: "", name: "", phone: "", givenOn: today() };
  const d = open(f ? "Correct this feedback" : "Add feedback", f ? `Added ${esc(fmtDateTime(f.createdAt))}` : "For feedback a customer gave you or the baker directly. It shows on the website as soon as you save.",
    fld("fb_b", "Baker", selectHtml("fb_b", "Choose the baker", bakers(), v.bakerId))
    + fld("fb_t", "What the customer said", `<textarea id="fb_t" rows="4" maxlength="1000">${esc(v.text)}</textarea>`, { hint: "Use the customer’s own words, and ask if they are happy to have it on the website." })
    + fld("fb_n", "Customer’s name", `<input id="fb_n" maxlength="60" value="${esc(v.name)}">`)
    + fld("fb_r", "Stars", selectHtml("fb_r", "No stars given", [5, 4, 3, 2, 1].map(n => [String(n), "★".repeat(n)]), String(v.rating)), { hint: "Choose stars only if the customer gave them." })
    + fld("fb_i", "What they ordered (optional)", `<input id="fb_i" maxlength="80" value="${esc(v.item)}">`)
    + fld("fb_d", "When they said it", `<input id="fb_d" type="date" max="${today()}" value="${esc(v.givenOn)}">`)
    + fld("fb_p", "WhatsApp number (optional, only you see it)", `<input id="fb_p" type="tel" maxlength="20" value="${v.phone ? "+" + esc(v.phone) : ""}">`), f ? "Save" : "Add to the website");
  $("form", d).onsubmit = async e => {
    e.preventDefault(); const g = k => $("#fb_" + k, d).value.trim(), err = {};
    if (!g("b")) err.fb_b = "Choose the baker."; if (g("t").length < 3) err.fb_t = "Write what the customer said."; if (g("n").length < 2) err.fb_n = "Write the customer’s name.";
    setErrors(d, err); if (Object.keys(err).length) return;
    await busy($("#fb_go", d), async () => {
      try { put(await call(f ? "PUT" : "POST", "/admin/feedback" + (f ? "/" + f.id : ""), { bakerId: g("b"), text: g("t"), name: g("n"), rating: Number(g("r") || 0), item: g("i"), givenOn: g("d"), phone: g("p") })); toast(f ? "Saved." : `It is on ${bakerName(g("b"))}’s page now.`); d.close(); done(); } catch (x) { bad(x); }
    }, "Saving…");
  };
}
