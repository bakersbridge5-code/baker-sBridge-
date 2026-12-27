/* Baker's Bridge admin - Baker Orders: every customer the website sent to a baker, and whether they ordered.
   The website cannot see inside WhatsApp or a call. So the customer is asked, the baker is asked, and the two answers are compared.
   The records live on the store server (store-api/src/leads.js), not in Firebase. */
import { S, $, $$, toast, busy, confirmBox, fld, selectHtml } from "./ui.js";
import { esc, fmtDay, fmtDateTime } from "./lib.js";
import { waLink } from "./lib-content.js";
import { chip } from "./data.js";
import { base, call } from "./digital.js";

const KIND = { whatsapp: "WhatsApp", call: "Call", form: "Enquiry form" };
const CUST = { ordered: "Ordered", talking: "Still talking", no_order: "Did not order", no_reply: "Baker did not reply" };
const BAKER = { ordered: "Says they ordered", no_order: "Says no order" };
const PERIOD = [["30", "Last 30 days"], ["90", "Last 90 days"]], DAY = 86400000, ASK_AFTER = 3;
const L = { list: [], tab: "customers", q: "", st: "", baker: "", days: "" };
const rs = n => "₹" + Number(n).toLocaleString("en-IN");
const bakerOf = l => S.bakers.find(b => b.id === l.bakerId);
const bakerName = l => (bakerOf(l) || {}).name || l.bakerId;
const day = ms => fmtDay(new Date(ms + 19800000).toISOString().slice(0, 10));
const bad = e => { console.error(e); toast(e.message, "err"); };

/* ---------- what each record means ---------- */
export const amountsDiffer = l => l.customerSays === "ordered" && l.bakerSays === "ordered" && l.amount > 0 && l.bakerAmount > 0 && l.amount !== l.bakerAmount;
export const mismatch = l => l.customerSays === "ordered" && l.bakerSays === "no_order" || amountsDiffer(l);
export const due = (l, now = Date.now()) => !!l.phone && !l.customerSays && !l.askedAt && now - l.createdAt >= ASK_AFTER * DAY;
const VIEW = {
  "": ["Customers sent", () => true, "All taps and forms"],
  due: ["Time to ask", l => due(l), `${ASK_AFTER} days old, not asked yet`],
  ordered: ["Orders confirmed", l => l.customerSays === "ordered", "By the customer"],
  mismatch: ["Answers don’t match", mismatch, "Order or amount is different"],
  no_reply: ["No reply from baker", l => l.customerSays === "no_reply", "Told by the customer"]
};
const state = l => mismatch(l) ? chip("bad", "Answers don’t match") : l.customerSays === "ordered" ? chip("ok", "Order confirmed") : l.customerSays === "no_reply" ? chip("bad", CUST.no_reply)
  : l.customerSays ? chip(l.customerSays === "talking" ? "gold" : "", CUST[l.customerSays]) : l.bakerSays === "ordered" ? chip("gold", "Only the baker says ordered") : !l.phone ? chip("", "No details left") : l.askedAt ? chip("gold", "Asked, waiting") : due(l) ? chip("warn", "Time to ask") : chip("", "New");
const inPeriod = l => !L.days || Date.now() - l.createdAt < Number(L.days) * DAY;

export async function leadsPage(el) {
  const head = `<div class="page-head"><div><h1>Baker Orders</h1><p class="sub">Every customer your website sent to a baker. Ask the customer if they ordered, and compare it with what the baker tells you.</p></div><div class="actions"><button type="button" class="btn ghost" id="ldRef">Refresh</button></div></div>`;
  el.innerHTML = head + `<p class="boot" role="status">Loading…</p>`;
  const mine = $("#ldRef", el); mine.onclick = () => leadsPage(el);
  try {
    if (!await base()) throw new Error("The store server is not connected yet.");
    const all = []; let next = "";
    do { const r = await call("GET", "/admin/leads" + (next ? "?before=" + encodeURIComponent(next) : "")); all.push(...r.leads); next = r.next; } while (next);
    L.list = all;
  } catch (e) {
    console.error(e); if (!mine.isConnected) return;
    el.innerHTML = head + `<div class="note warn"><b>The list could not load.</b> ${esc(e.message)}</div>`; $("#ldRef", el).onclick = () => leadsPage(el); return;
  }
  if (mine.isConnected) page(el, head);   // unless another page was opened while loading
}

function page(el, head) {
  const list = L.list.filter(inPeriod), ids = [...new Set(L.list.map(l => l.bakerId))].map(id => [id, bakerName({ bakerId: id })]).sort((a, b) => a[1].localeCompare(b[1]));
  el.innerHTML = head + `<div class="stats">${Object.entries(VIEW).map(([k, [t, f, s]]) => `<button type="button" class="stat cs statbtn" data-st="${k}"><span>${esc(t)}</span><b>${list.filter(f).length}</b><small>${esc(s)}</small></button>`).join("")}</div>
    <div class="toolbar cs"><div class="seg" role="tablist"><button type="button" role="tab" data-tab="customers">Customers</button><button type="button" role="tab" data-tab="bakers">By baker</button></div>
      <label class="sr" for="ldQ">Search</label><input id="ldQ" type="search" placeholder="Search by customer, number or enquiry no." value="${esc(L.q)}">${selectHtml("ldB", "All bakers", ids, L.baker)}${selectHtml("ldD", "All time", PERIOD, L.days)}</div><div id="ldBox"></div>`;
  const draw = () => {
    $$("[data-tab]", el).forEach(b => b.setAttribute("aria-selected", String(b.dataset.tab === L.tab)));
    $$(".statbtn", el).forEach(b => b.setAttribute("aria-pressed", String(L.tab === "customers" && b.dataset.st === L.st)));
    L.tab === "bakers" ? byBaker($("#ldBox", el), list) : customers($("#ldBox", el), list);
  };
  const again = () => page(el, head);
  $("#ldRef", el).onclick = () => leadsPage(el);
  $("#ldQ", el).oninput = e => { L.q = e.target.value; L.tab = "customers"; draw(); };
  $("#ldB", el).onchange = e => { L.baker = e.target.value; draw(); };
  $("#ldD", el).onchange = e => { L.days = e.target.value; again(); };
  $$("[data-tab]", el).forEach(b => b.onclick = () => { L.tab = b.dataset.tab; draw(); });
  $$(".statbtn", el).forEach(b => b.onclick = () => { L.st = b.dataset.st; L.tab = "customers"; draw(); });
  $("#ldBox", el).onclick = e => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    if (b.dataset.act === "baker") { L.baker = b.dataset.id; L.st = ""; L.tab = "customers"; again(); return; }
    const l = L.list.find(x => x.ref === b.closest("[data-ref]").dataset.ref);
    if (b.dataset.act === "open") openLead(l, again);
    if (b.dataset.act === "ask") askCustomer(l, b, again);
  };
  draw();
}

function customers(box, all) {
  const s = L.q.trim().toLowerCase();
  const list = all.filter(l => VIEW[L.st][1](l) && (!L.baker || l.bakerId === L.baker) && (!s || [l.name, l.phone, l.ref, l.need, bakerName(l)].join(" ").toLowerCase().includes(s)));
  if (!L.list.length) { box.innerHTML = `<div class="empty cs"><h3>Nobody yet</h3><p>When a customer taps WhatsApp or Call for a baker on your website, they will show here.</p></div>`; return; }
  if (!list.length) { box.innerHTML = `<div class="empty cs"><h3>Nothing here</h3><p>Try another filter or a longer period.</p></div>`; return; }
  box.innerHTML = `<p class="count" aria-live="polite">${list.length} of ${L.list.length}</p><div class="tablewrap cs"><table class="tbl"><thead><tr><th>Date</th><th>Customer</th><th>Baker</th><th>Needs</th><th>Result</th><th></th></tr></thead><tbody>${list.map(l => `<tr data-ref="${esc(l.ref)}">
    <td>${esc(day(l.createdAt))}<br><small>${esc(KIND[l.kind] || "")} · ${esc(l.ref)}</small></td><td>${l.name ? `<b>${esc(l.name)}</b>` : `<span class="sub">Pressed Skip</span>`}${l.phone ? `<br><small>+${esc(l.phone)}</small>` : ""}</td><td>${esc(bakerName(l))}</td><td class="msg">${esc(l.need || "—")}</td>
    <td>${state(l)}${l.amount ? `<br><small>${rs(l.amount)}</small>` : ""}${l.bakerSays ? `<br><small>Baker: ${esc(BAKER[l.bakerSays])}${l.bakerAmount ? ", " + rs(l.bakerAmount) : ""}</small>` : ""}</td>
    <td class="tact"><div style="display:grid;gap:6px">${l.phone && l.customerSays !== "ordered" ? `<button type="button" class="btn ghost sm" data-act="ask">Ask customer</button>` : ""}<button type="button" class="btn ghost sm" data-act="open">Open</button></div></td></tr>`).join("")}</tbody></table></div>`;
}

function byBaker(box, all) {
  const m = new Map(); for (const l of all) if (!L.baker || l.bakerId === L.baker) m.set(l.bakerId, [...(m.get(l.bakerId) || []), l]);
  const rows = [...m].map(([id, x]) => ({ id, n: x.length, known: x.filter(l => l.phone).length, ans: x.filter(l => l.customerSays).length, ok: x.filter(l => l.customerSays === "ordered").length, sum: x.reduce((t, l) => t + l.amount, 0), miss: x.filter(mismatch).length, quiet: x.filter(l => l.customerSays === "no_reply").length })).sort((a, b) => b.n - a.n);
  box.innerHTML = rows.length ? `<div class="tablewrap cs"><table class="tbl"><thead><tr><th>Baker</th><th>Customers sent</th><th>Left their number</th><th>Customers who answered</th><th>Orders confirmed</th><th>Order value</th><th>Warnings</th><th></th></tr></thead><tbody>${rows.map(r => `<tr><td><b>${esc(bakerName({ bakerId: r.id }))}</b></td><td>${r.n}</td><td>${r.known}</td><td>${r.ans}</td><td>${r.ok}</td><td>${r.sum ? rs(r.sum) : "—"}</td>
    <td>${r.miss ? chip("bad", `${r.miss} don’t match`) + " " : ""}${r.quiet ? chip("warn", `${r.quiet} no reply`) : ""}${r.miss || r.quiet ? "" : "—"}</td><td class="tact"><button type="button" class="btn ghost sm" data-act="baker" data-id="${esc(r.id)}">See customers</button></td></tr>`).join("")}</tbody></table></div><p class="sub">Orders count only when the customer confirmed them. Customers who pressed Skip cannot be asked, so the real number can be higher.</p>`
    : `<div class="empty cs"><h3>Nothing here</h3><p>Try another baker or a longer period.</p></div>`;
}

const put = l => { const i = L.list.findIndex(x => x.ref === l.ref); if (i >= 0) L.list[i] = l; };
async function askCustomer(l, btn, done) {
  const tab = window.open("", "_blank");   // opened now, because browsers block a window that opens later
  await busy(btn, async () => {
    try {
      const { link, lead } = await call("POST", `/admin/leads/${l.ref}/ask`, { baker: bakerName(l) }); put(lead);
      const url = `https://wa.me/${l.phone}?text=${encodeURIComponent(`Hi ${l.name}, this is Baker’s Bridge. You contacted ${bakerName(l)} through our website on ${day(l.createdAt)}.\n\nDid you place an order? Please tap here to answer, it takes a few seconds:\n${link}`)}`;
      if (tab) { tab.opener = null; tab.location.href = url; } else location.href = url;
      done();
    } catch (e) { if (tab) tab.close(); bad(e); }
  });
}

function openLead(l, done) {
  const d = $("#dlg"), b = bakerOf(l), wa = b ? waLink(b.whatsapp || b.phone) : "", opts = o => Object.entries(o).map(([k, t]) => [k, t]);
  const text = `Hi ${bakerName(l)}, this is Baker’s Bridge. ${l.name || "A customer"} contacted you through our website on ${day(l.createdAt)} (enquiry ${l.ref}). Did they place an order with you, and for how much?`;
  d.innerHTML = `<form class="dlg-in" novalidate><div class="dlg-head"><div><h2>${esc(l.name || "Customer pressed Skip")}</h2><p class="sub">${esc(l.ref)} · ${esc(KIND[l.kind] || "")} · ${esc(fmtDateTime(l.createdAt))}</p></div><button type="button" class="x" data-close aria-label="Close">×</button></div><div class="dlg-body">
    <p><b>Baker:</b> ${esc(bakerName(l))}${l.phone ? `<br><b>Customer’s WhatsApp:</b> <a href="${esc(waLink(l.phone))}" target="_blank" rel="noopener">+${esc(l.phone)}</a>` : ""}${l.need ? `<br><b>Needs:</b> ${esc(l.need)}` : ""}${l.askedAt ? `<br><b>Customer asked:</b> ${esc(fmtDateTime(l.askedAt))}` : ""}</p>
    ${mismatch(l) ? `<div class="note warn"><b>The answers don’t match.</b> ${amountsDiffer(l) ? `The customer says ${rs(l.amount)}, but the baker says ${rs(l.bakerAmount)}.` : "The customer says they ordered, but the baker says no order."}</div>` : ""}
    ${l.customerVia === "link" ? `<div class="note"><b>The customer answered on ${esc(fmtDateTime(l.customerAt))}:</b> ${esc(CUST[l.customerSays])}${l.amount ? ", " + rs(l.amount) : ""}.${l.customerNote ? ` “${esc(l.customerNote)}”` : ""}</div>` : ""}
    <div class="two">${fld("ld_c", "What the customer says", selectHtml("ld_c", "No answer yet", opts(CUST), l.customerSays), { hint: "Filled in by itself when they answer your link." })}
      ${fld("ld_a", "Amount the customer says (₹)", `<input id="ld_a" inputmode="numeric" maxlength="8" value="${l.amount || ""}">`)}</div>
    <div class="two">${fld("ld_b", "What the baker says", selectHtml("ld_b", "Not asked yet", opts(BAKER), l.bakerSays))}
      ${fld("ld_ba", "Amount the baker says (₹)", `<input id="ld_ba" inputmode="numeric" maxlength="8" value="${l.bakerAmount || ""}">`)}</div>
    ${wa ? `<p><a class="btn ghost sm" href="${esc(wa + "?text=" + encodeURIComponent(text))}" target="_blank" rel="noopener">Ask the baker on WhatsApp</a></p>` : ""}
    ${fld("ld_n", "Private note (only you see this)", `<input id="ld_n" maxlength="500" value="${esc(l.note)}">`)}
    </div><div class="dlg-foot"><button type="button" class="btn ghost danger-t" id="ld_del" style="margin-right:auto">Delete</button><button type="button" class="btn ghost" data-close>Close</button><button type="submit" class="btn gold" id="ld_save">Save</button></div></form>`;
  const amt = () => { $("#ld_a", d).disabled = $("#ld_c", d).value !== "ordered"; $("#ld_ba", d).disabled = $("#ld_b", d).value !== "ordered"; }; amt(); $("#ld_c", d).onchange = $("#ld_b", d).onchange = amt;
  $$("[data-close]", d).forEach(x => x.onclick = () => d.close());
  $("form", d).onsubmit = async e => {
    e.preventDefault(); const num = s => Number($(s, d).value.replace(/[₹,\s]/g, "")), says = $("#ld_c", d).value;
    await busy($("#ld_save", d), async () => {
      try { put(await call("PUT", "/admin/leads/" + l.ref, { customerSays: says, amount: says === "ordered" ? num("#ld_a") : 0, bakerSays: $("#ld_b", d).value, bakerAmount: $("#ld_b", d).value === "ordered" ? num("#ld_ba") : 0, note: $("#ld_n", d).value })); toast("Saved."); d.close(); done(); } catch (x) { bad(x); }
    }, "Saving…");
  };
  $("#ld_del", d).onclick = async () => {
    if (!await confirmBox({ title: "Delete this record?", ok: "Delete", danger: true, body: `<p>The customer’s details and answer for <b>${esc(l.ref)}</b> will be erased. This cannot be undone.</p>` })) return;
    try { await call("DELETE", "/admin/leads/" + l.ref); L.list = L.list.filter(x => x.ref !== l.ref); toast("Deleted."); d.close(); done(); } catch (x) { bad(x); }
  };
  d.showModal();
}
