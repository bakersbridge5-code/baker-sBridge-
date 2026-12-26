/* Baker's Bridge admin - Enquiries: the website forms save here by themselves; WhatsApp, Instagram and phone enquiries are added by hand.
   Nothing here is sent to a customer or a baker, and no result is promised to anyone. */
import { S, $, $$, toast, fail, busy, confirmBox, fld, setErrors, selectHtml } from "./ui.js";
import { esc, fmtDay, fmtDateTime, istToday, samePhone } from "./lib.js";
import { ENQ_STATUS, ENQ_TYPE, ENQ_SOURCE, emptyEnquiry, validateEnquiry, newId, enquiryStatus, enquiryCounts, waLink } from "./lib-content.js";
import { chip, who } from "./data.js";

const F = { q: "", st: "", type: "", source: "" };      // filters stay while you move between pages
const stChip = s => chip({ new: "warn", contacted: "gold", in_progress: "gold", closed: "ok" }[s] || "", ENQ_STATUS[s] || s);
const byId = id => S.enquiries.find(q => q.id === id);
const clean = rec => JSON.parse(JSON.stringify((({ id, ...r }) => r)(rec)));   // no "undefined" values (Firestore refuses them)

async function save(rec) {
  const doc = clean({ ...rec, updatedAt: Date.now() });
  await S.be.setEnquiry(rec.id, doc);
  const full = { id: rec.id, ...doc }, i = S.enquiries.findIndex(q => q.id === rec.id);
  if (i >= 0) S.enquiries[i] = full; else S.enquiries.push(full);
  return full;
}

const sorted = list => [...list].sort((a, b) => String(b.date).localeCompare(String(a.date)) || (b.createdAt || 0) - (a.createdAt || 0));
const matches = q => {
  const s = F.q.trim().toLowerCase();
  return (!s || [q.customerName, q.phone, q.interest, q.message].join(" ").toLowerCase().includes(s)) && (!F.st || q.status === F.st) && (!F.type || q.type === F.type) && (!F.source || q.source === F.source);
};
const contact = q => {
  const wa = waLink(q.phone);
  return `<a href="tel:${esc(String(q.phone).replace(/[^0-9+]/g, ""))}">${esc(q.phone)}</a>${wa ? `<br><a class="small" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : ""}`;
};

export function enquiriesPage(el) {
  const c = enquiryCounts(S.enquiries);
  el.innerHTML = `<div class="page-head"><div><h1>Enquiries</h1><p class="sub">Enquiries sent from the website forms appear here by themselves. Add the ones you receive on WhatsApp, Instagram or by phone by hand. Nothing is sent to anyone from this page.</p></div>
      <div class="actions"><button type="button" class="btn ghost" id="eqRef">Refresh</button><button type="button" class="btn gold" id="eqAdd"${S.enquiriesError ? " disabled" : ""}>+ Log an enquiry</button></div></div>
    ${S.enquiriesError ? `<div class="note warn"><b>The enquiries could not be loaded.</b> Your Firebase security rules probably do not include the latest version yet. Paste the new <code>firestore.rules</code> into Firestore, Rules, and press Publish. Then reload this page.</div>` : ""}
    <div class="stats">${[["", "All enquiries", c.total], ["new", "New", c.new], ["contacted", "Contacted", c.contacted], ["in_progress", "In Progress", c.in_progress], ["closed", "Closed", c.closed]].map(([k, t, n]) =>
      `<button type="button" class="stat cs statbtn" data-st="${k}" aria-pressed="${F.st === k}"><span>${esc(t)}</span><b>${n}</b></button>`).join("")}</div>
    <div class="toolbar cs">
      <label class="sr" for="eqQ">Search enquiries</label><input id="eqQ" type="search" placeholder="Search by name, number, baker or message" value="${esc(F.q)}">
      ${selectHtml("eqSt", "All statuses", Object.entries(ENQ_STATUS), F.st)}${selectHtml("eqType", "All types", Object.entries(ENQ_TYPE), F.type)}${selectHtml("eqSrc", "All sources", Object.entries(ENQ_SOURCE), F.source)}
    </div><div id="eqRes"></div>`;
  const draw = () => {
    const list = sorted(S.enquiries.filter(matches)), box = $("#eqRes", el);
    $$(".statbtn", el).forEach(b => b.setAttribute("aria-pressed", String(b.dataset.st === F.st)));
    if (!S.enquiries.length) { box.innerHTML = `<div class="empty cs"><h3>No enquiries logged yet</h3><p>Website enquiries will show here. When a customer messages you on WhatsApp or Instagram, press “Log an enquiry” and note it down. You can then follow it from New to Closed.</p></div>`; return; }
    if (!list.length) { box.innerHTML = `<div class="empty cs"><h3>No enquiries match</h3><p>Try a different search or clear a filter.</p></div>`; return; }
    box.innerHTML = `<p class="count" aria-live="polite">${list.length} of ${S.enquiries.length} enquir${S.enquiries.length === 1 ? "y" : "ies"}</p>
      <div class="tablewrap cs"><table class="tbl eqtbl"><thead><tr><th>Date</th><th>Customer</th><th>Contact</th><th>Type</th><th>Interested in</th><th>Message</th><th>Status</th><th></th></tr></thead><tbody>${list.map(q =>
        `<tr data-id="${esc(q.id)}"><td>${esc(fmtDay(q.date))}<br><small>${esc(ENQ_SOURCE[q.source] || "")}</small></td><td><b>${esc(q.customerName)}</b></td><td>${contact(q)}</td><td>${esc(ENQ_TYPE[q.type] || "")}</td><td>${esc(q.interest || "—")}</td>
        <td class="msg">${esc((q.message || "").length > 90 ? q.message.slice(0, 90) + "…" : q.message || "—")}</td>
        <td><label class="sr" for="st_${esc(q.id)}">Status of ${esc(q.customerName)}</label><select class="stsel" id="st_${esc(q.id)}" data-act="status">${Object.entries(ENQ_STATUS).map(([k, t]) => `<option value="${k}"${k === q.status ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></td>
        <td class="tact"><button type="button" class="btn ghost sm" data-act="open">Open</button></td></tr>`).join("")}</tbody></table></div>`;
  };
  draw();
  const again = () => enquiriesPage(el);
  $("#eqRef", el).onclick = e => busy(e.currentTarget, async () => {
    try { S.enquiries = await S.be.listEnquiries(); S.enquiriesError = false; toast("Enquiries are up to date."); again(); } catch (err) { fail(err, "Could not load the enquiries."); }
  }, "Loading…");
  $("#eqAdd", el).onclick = () => openEnquiry(null, again);
  $("#eqQ", el).oninput = e => { F.q = e.target.value; draw(); };
  [["eqSt", "st"], ["eqType", "type"], ["eqSrc", "source"]].forEach(([id, k]) => { $("#" + id, el).onchange = e => { F[k] = e.target.value; draw(); }; });
  el.onclick = e => {
    const sb = e.target.closest(".statbtn"); if (sb) { F.st = sb.dataset.st; $("#eqSt", el).value = F.st; draw(); return; }
    const ob = e.target.closest("[data-act=open]"); if (ob) openEnquiry(ob.closest("[data-id]").dataset.id, again);
  };
  el.onchange = async e => {
    const s = e.target.closest("[data-act=status]"); if (!s) return;
    const q = byId(s.closest("[data-id]").dataset.id); if (!q) return;
    const next = enquiryStatus(q, s.value, "", who());
    try { await save(next); toast(`${q.customerName}: ${ENQ_STATUS[s.value]}.`); } catch (err) { s.value = q.status; fail(err, "Could not save."); }
    again();
  };
}

export function openEnquiry(id, done) {
  const existing = id ? byId(id) : null, d = $("#dlg");
  const q = existing || emptyEnquiry();
  const link = q.bakerId ? "b:" + q.bakerId : q.vendorId ? "v:" + q.vendorId : "";
  const opt = (k, t, v) => `<option value="${esc(k)}"${k === v ? " selected" : ""}>${esc(t)}</option>`;
  const bakers = [...S.bakers].sort((a, b) => String(a.name).localeCompare(String(b.name))), vendors = [...S.vendors].sort((a, b) => String(a.name).localeCompare(String(b.name)));
  d.innerHTML = `<form class="dlg-in" id="eqForm" novalidate><div class="dlg-head"><div><h2>${existing ? "Enquiry from " + esc(q.customerName) : "Log an enquiry"}</h2><p class="sub">${existing ? `Logged ${esc(fmtDateTime(q.createdAt))}` : "Write down what the customer asked, so nothing is forgotten."}</p></div><button type="button" class="x" data-close aria-label="Close">×</button></div>
    <div class="dlg-body">
      <div class="two">${fld("q_customerName", "Customer name", `<input id="q_customerName" value="${esc(q.customerName)}" maxlength="80" autocomplete="off">`)}
        ${fld("q_phone", "Contact number", `<input id="q_phone" value="${esc(q.phone)}" inputmode="tel" maxlength="15" autocomplete="off">`, { hint: "Digits only, for example 9876543210." })}</div>
      <div class="three">${fld("q_date", "Date received", `<input id="q_date" type="date" value="${esc(q.date)}" max="${istToday()}">`)}
        ${fld("q_type", "Enquiry type", `<select id="q_type">${Object.entries(ENQ_TYPE).map(([k, t]) => opt(k, t, q.type)).join("")}</select>`)}
        ${fld("q_source", "Came from", `<select id="q_source">${Object.entries(ENQ_SOURCE).map(([k, t]) => opt(k, t, q.source)).join("")}</select>`)}</div>
      <div class="two">${fld("q_link", "Interested baker or supplier (optional)", `<select id="q_link"><option value="">Not linked to anyone</option>
          ${bakers.length ? `<optgroup label="Bakers">${bakers.map(b => opt("b:" + b.id, `${b.name} (${b.city})`, link)).join("")}</optgroup>` : ""}
          ${vendors.length ? `<optgroup label="Suppliers">${vendors.map(v => opt("v:" + v.id, `${v.name} (${v.city})`, link)).join("")}</optgroup>` : ""}</select>`)}
        ${fld("q_interest", "Name to show (you can write it yourself)", `<input id="q_interest" value="${esc(q.interest)}" maxlength="100" autocomplete="off">`, { hint: "Filled in when you pick someone from the list." })}</div>
      ${fld("q_message", "What the customer asked", `<textarea id="q_message" rows="4" maxlength="1500">${esc(q.message)}</textarea>`)}
      <div class="two">${fld("q_status", "Status", `<select id="q_status">${Object.entries(ENQ_STATUS).map(([k, t]) => opt(k, t, q.status)).join("")}</select>`)}
        ${fld("q_note", "Private note (only admins see this)", `<input id="q_note" value="${esc(q.note)}" maxlength="500">`)}</div>
      <p class="hint">Baker’s Bridge passes an enquiry on but does not promise that any enquiry will lead to an order.</p>
      ${existing && (q.history || []).length ? `<h3 class="h3s">History</h3><ul class="hist">${[...q.history].reverse().map(h => `<li><b>${esc(ENQ_STATUS[h.to] || h.to)}</b> <span>${esc(fmtDateTime(h.at))}${h.byEmail ? " · " + esc(h.byEmail) : ""}</span>${h.note ? `<small>${esc(h.note)}</small>` : ""}</li>`).join("")}</ul>` : ""}
    </div>
    <div class="dlg-foot">${existing && S.admin.role === "owner" ? `<button type="button" class="btn ghost danger-t" id="q_del" style="margin-right:auto">Delete</button>` : ""}<button type="button" class="btn ghost" data-close>Close</button><button type="submit" class="btn gold" id="q_save">${existing ? "Save changes" : "Save enquiry"}</button></div></form>`;
  $$("[data-close]", d).forEach(x => x.onclick = () => d.close());
  $("#q_link", d).onchange = e => {
    const v = e.target.value; if (!v) return;
    const item = v[0] === "b" ? S.bakers.find(b => b.id === v.slice(2)) : S.vendors.find(x => x.id === v.slice(2));
    if (item) { $("#q_interest", d).value = item.name; $("#q_type", d).value = v[0] === "b" ? "baker" : "supplier"; }
  };
  $("#eqForm", d).onsubmit = async e => {
    e.preventDefault();
    const val = k => $("#q_" + k, d).value, lk = val("link");
    const f = { customerName: val("customerName").trim(), phone: val("phone").trim(), date: val("date"), type: val("type"), source: val("source"), interest: val("interest").trim(),
      message: val("message").trim(), status: val("status"), note: val("note").trim() };
    const errs = validateEnquiry(f); setErrors(d, Object.fromEntries(Object.entries(errs).map(([k, m]) => ["q_" + k, m])));
    if (Object.keys(errs).length) return;
    const twin = existing ? null : samePhone(S.enquiries.filter(x => x.status !== "closed"), "", f);
    if (twin && !(await confirmBox({ title: "There is already an open enquiry from this number", ok: "Log it anyway", body: `<p><b>${esc(twin.customerName)}</b> has an open enquiry from ${esc(fmtDay(twin.date))} with the same number. Log another one only if it is about something new.</p>` }))) return;
    let rec = { ...q, ...f, bakerId: lk[0] === "b" ? lk.slice(2) : "", vendorId: lk[0] === "v" ? lk.slice(2) : "" };
    if (!existing) { const now = Date.now(); rec = { ...rec, id: newId("e"), createdAt: now, history: [{ at: now, from: "", to: f.status, note: "Logged", by: who().uid, byEmail: who().email }] }; }
    else rec = enquiryStatus({ ...rec, status: q.status }, f.status, "", who());
    await busy($("#q_save", d), async () => {
      try { await save(rec); toast(existing ? "Enquiry saved." : "Enquiry logged."); d.close(); } catch (err) { fail(err, "Could not save."); }
    }, "Saving…");
  };
  const del = $("#q_del", d);
  if (del) del.onclick = async () => {
    if (!(await confirmBox({ title: "Delete this enquiry?", ok: "Delete enquiry", danger: true, body: `<p>Delete the enquiry from <b>${esc(q.customerName)}</b>? This cannot be undone. To keep a record, set the status to Closed instead.</p>` }))) return;
    try { await S.be.deleteEnquiry(q.id); S.enquiries = S.enquiries.filter(x => x.id !== q.id); toast("Enquiry deleted."); d.close(); } catch (err) { fail(err, "Could not delete."); }
  };
  const hash0 = location.hash; d.addEventListener("close", () => { if (done && location.hash === hash0) done(); }, { once: true });
  d.showModal();
}
