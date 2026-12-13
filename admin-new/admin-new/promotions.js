/* Baker's Bridge admin - Promotions: a record of the campaigns you run for each baker.
   This page keeps records only. It does not post anything and it does not change the website by itself
   (the order of bakers on the website is set in Plans & Subscriptions). */
import { S, $, $$, toast, fail, busy, confirmBox, fld, setErrors, selectHtml } from "./ui.js";
import { esc, fmtDay, fmtDateTime, istToday } from "./lib.js";
import { PROMO_STATUS, PROMO_CHANNEL, emptyPromo, validatePromo, promoStatus, promoReminder, newId } from "./lib-content.js";
import { chip, who } from "./data.js";
import { imageField, wireImageFields } from "./bakers.js";

const F = { q: "", baker: "", st: "", ch: "" };       // filters stay while you move between pages
const stChip = s => chip({ planned: "warn", active: "gold", completed: "ok", cancelled: "" }[s] || "", PROMO_STATUS[s] || s);
const byId = id => S.promos.find(p => p.id === id);
const clean = rec => JSON.parse(JSON.stringify((({ id, ...r }) => r)(rec)));   // no "undefined" values (Firestore refuses them)
const bakerName = p => (S.bakers.find(b => b.id === p.bakerId) || {}).name || p.bakerName || "(removed baker)";
const chans = p => (p.channels || []).map(c => c === "other" ? (p.otherChannel || "Other approved channel") : PROMO_CHANNEL[c] || c);

async function save(rec) {
  const doc = clean({ ...rec, updatedAt: Date.now() });
  await S.be.setPromotion(rec.id, doc);
  const full = { id: rec.id, ...doc }, i = S.promos.findIndex(p => p.id === rec.id);
  if (i >= 0) S.promos[i] = full; else S.promos.push(full);
  return full;
}

const sorted = list => [...list].sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)) || (b.createdAt || 0) - (a.createdAt || 0));
const matches = p => {
  const s = F.q.trim().toLowerCase();
  return (!s || [p.title, bakerName(p), p.notes].join(" ").toLowerCase().includes(s)) && (!F.baker || p.bakerId === F.baker) && (!F.st || p.status === F.st) && (!F.ch || (p.channels || []).includes(F.ch));
};
const counts = list => ({ total: list.length, planned: list.filter(p => p.status === "planned").length, active: list.filter(p => p.status === "active").length, completed: list.filter(p => p.status === "completed").length, cancelled: list.filter(p => p.status === "cancelled").length });

export function promotionsPage(el) {
  const c = counts(S.promos), today = istToday();
  const needs = S.promos.filter(p => promoReminder(p, today));
  // baker list for the filter: everyone with a campaign, plus everyone who exists
  const people = new Map(); for (const b of S.bakers) people.set(b.id, b.name); for (const p of S.promos) if (!people.has(p.bakerId)) people.set(p.bakerId, (p.bakerName || "(removed baker)") + " (removed)");
  const bakerOpts = [...people.entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1])));
  el.innerHTML = `<div class="page-head"><div><h1>Promotions</h1><p class="sub">Keep a record of the campaigns you run for each baker: the dates, pictures, channels and how they went. This page only keeps records. It does not post anything and it does not change the website (the order of bakers on the website is set in Plans &amp; Subscriptions).</p></div>
      <div class="actions"><button type="button" class="btn gold" id="pmAdd"${S.promosError || !S.bakers.length ? " disabled" : ""}>+ New campaign</button></div></div>
    ${S.promosError ? `<div class="note warn"><b>The campaigns could not be loaded.</b> Your Firebase security rules probably do not include the latest version yet. Paste the new <code>firestore.rules</code> into Firestore, Rules, and press Publish. Then reload this page.</div>` : ""}
    ${!S.promosError && needs.length ? `<div class="note warn" role="status"><b>${needs.length} campaign${needs.length === 1 ? " needs" : "s need"} a look.</b> ${needs.slice(0, 3).map(p => `${esc(p.title)}: ${esc(promoReminder(p, today))}`).join(" ")}${needs.length > 3 ? " …" : ""}</div>` : ""}
    <div class="stats">${[["", "All campaigns", c.total], ["planned", "Planned", c.planned], ["active", "Active", c.active], ["completed", "Completed", c.completed], ["cancelled", "Cancelled", c.cancelled]].map(([k, t, n]) =>
      `<button type="button" class="stat cs statbtn" data-st="${k}" aria-pressed="${F.st === k}"><span>${esc(t)}</span><b>${S.promosError ? "—" : n}</b></button>`).join("")}</div>
    <div class="toolbar cs">
      <label class="sr" for="pmQ">Search campaigns</label><input id="pmQ" type="search" placeholder="Search by title, baker or notes" value="${esc(F.q)}">
      ${selectHtml("pmBaker", "All bakers", bakerOpts, F.baker)}${selectHtml("pmSt", "All statuses", Object.entries(PROMO_STATUS), F.st)}${selectHtml("pmCh", "All channels", Object.entries(PROMO_CHANNEL), F.ch)}
    </div><div id="pmHist"></div><div id="pmRes"></div>`;
  const draw = () => {
    const list = sorted(S.promos.filter(matches)), box = $("#pmRes", el);
    $$(".statbtn", el).forEach(b => b.setAttribute("aria-pressed", String(b.dataset.st === F.st)));
    drawHistory();
    if (S.promosError) { box.innerHTML = ""; return; }
    if (!S.promos.length) { box.innerHTML = `<div class="empty cs"><h3>No campaigns yet</h3><p>${S.bakers.length ? "Press “New campaign”, choose a baker and note what you are promoting, where and when." : "Add a baker first, then you can record a campaign for them."}</p></div>`; return; }
    if (!list.length) { box.innerHTML = `<div class="empty cs"><h3>No campaigns match</h3><p>Try a different search or clear a filter.</p></div>`; return; }
    box.innerHTML = `<p class="count" aria-live="polite">${list.length} of ${S.promos.length} campaign${S.promos.length === 1 ? "" : "s"}</p>
      <div class="tablewrap cs"><table class="tbl pmtbl"><thead><tr><th>Campaign</th><th>Baker</th><th>Channels</th><th>Dates</th><th>Status</th><th></th></tr></thead><tbody>${list.map(p => {
        const r = promoReminder(p, today);
        return `<tr data-id="${esc(p.id)}"><td><b>${esc(p.title)}</b>${(p.images || []).length ? `<br><small>${p.images.length} picture${p.images.length === 1 ? "" : "s"}</small>` : ""}${r ? `<br><small class="remind">${esc(r)}</small>` : ""}</td>
          <td><button type="button" class="linkbtn" data-act="baker">${esc(bakerName(p))}</button></td><td>${chans(p).map(x => `<span class="tag plain">${esc(x)}</span>`).join(" ")}</td>
          <td>${esc(fmtDay(p.startDate))} to ${esc(fmtDay(p.endDate))}${p.status === "completed" && p.completedOn ? `<br><small>Completed ${esc(fmtDay(p.completedOn))}</small>` : ""}</td>
          <td><label class="sr" for="ps_${esc(p.id)}">Status of ${esc(p.title)}</label><select class="stsel" id="ps_${esc(p.id)}" data-act="status">${Object.entries(PROMO_STATUS).map(([k, t]) => `<option value="${k}"${k === p.status ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></td>
          <td class="tact"><button type="button" class="btn ghost sm" data-act="open">Open</button></td></tr>`;
      }).join("")}</tbody></table></div>`;
  };
  // The history of one baker: every campaign, newest first, with simple totals.
  const drawHistory = () => {
    const box = $("#pmHist", el);
    if (!F.baker || S.promosError) { box.innerHTML = ""; return; }
    const mine = sorted(S.promos.filter(p => p.bakerId === F.baker)), name = people.get(F.baker) || "this baker", k = counts(mine);
    box.innerHTML = `<section class="cs panel pmhist" aria-labelledby="pmHistH"><h2 id="pmHistH">Promotion history: ${esc(name)}</h2>
      ${mine.length ? `<p>${k.total} campaign${k.total === 1 ? "" : "s"} recorded: ${k.completed} completed, ${k.active} active, ${k.planned} planned, ${k.cancelled} cancelled.</p>
      <ul class="hist">${mine.map(p => `<li><b>${esc(p.title)}</b> ${stChip(p.status)} <span>${esc(fmtDay(p.startDate))} to ${esc(fmtDay(p.endDate))} · ${esc(chans(p).join(", "))}</span>${p.result ? `<small>${esc(p.result)}</small>` : ""}</li>`).join("")}</ul>`
      : `<p>No campaigns recorded for this baker yet.</p>`}</section>`;
  };
  draw();
  const again = () => promotionsPage(el);
  $("#pmAdd", el).onclick = () => openPromo(null, again);
  $("#pmQ", el).oninput = e => { F.q = e.target.value; draw(); };
  [["pmBaker", "baker"], ["pmSt", "st"], ["pmCh", "ch"]].forEach(([id, k]) => { $("#" + id, el).onchange = e => { F[k] = e.target.value; draw(); }; });
  el.onclick = e => {
    const sb = e.target.closest(".statbtn"); if (sb) { F.st = sb.dataset.st; $("#pmSt", el).value = F.st; draw(); return; }
    const bb = e.target.closest("[data-act=baker]"); if (bb) { const p = byId(bb.closest("[data-id]").dataset.id); if (p) { F.baker = p.bakerId; $("#pmBaker", el).value = F.baker; draw(); } return; }
    const ob = e.target.closest("[data-act=open]"); if (ob) openPromo(ob.closest("[data-id]").dataset.id, again);
  };
  el.onchange = async e => {
    const s = e.target.closest("[data-act=status]"); if (!s) return;
    const p = byId(s.closest("[data-id]").dataset.id); if (!p) return;
    const next = promoStatus(p, s.value, "", who());
    const errs = validatePromo(next);
    if (Object.keys(errs).length) { s.value = p.status; toast(`${Object.values(errs)[0]} Open the campaign to fix it.`, "err"); return; }
    try { await save(next); toast(`${p.title}: ${PROMO_STATUS[s.value]}.`); } catch (err) { s.value = p.status; fail(err, "Could not save."); }
    again();
  };
}

export function openPromo(id, done) {
  const existing = id ? byId(id) : null, d = $("#dlg"), p = existing || emptyPromo();
  const opt = (k, t, v) => `<option value="${esc(k)}"${k === v ? " selected" : ""}>${esc(t)}</option>`;
  const bakers = [...S.bakers].sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const removed = existing && p.bakerId && !S.bakers.some(b => b.id === p.bakerId);
  const imgs = [...(p.images || [])];
  let slots = Math.min(6, Math.max(1, imgs.length));
  const slotHtml = () => Array.from({ length: slots }, (_, i) => imageField("pm_img" + i, "Picture " + (i + 1), imgs[i] || "", { shape: "square" })).join("");
  d.innerHTML = `<form class="dlg-in" id="pmForm" novalidate><div class="dlg-head"><div><h2>${existing ? esc(p.title) : "New campaign"}</h2><p class="sub">${existing ? `For ${esc(bakerName(p))} · recorded ${esc(fmtDateTime(p.createdAt))}` : "Record what you are promoting for a baker, where and when."}</p></div><button type="button" class="x" data-close aria-label="Close">×</button></div>
    <div class="dlg-body">
      <div class="two">${fld("pm_bakerId", "Baker", `<select id="pm_bakerId"><option value="">Choose a baker</option>${removed ? opt(p.bakerId, (p.bakerName || "Removed baker") + " (removed)", p.bakerId) : ""}${bakers.map(b => opt(b.id, `${b.name} (${b.city})`, p.bakerId)).join("")}</select>`)}
        ${fld("pm_title", "Campaign title", `<input id="pm_title" value="${esc(p.title)}" maxlength="100" autocomplete="off">`)}</div>
      <fieldset class="checks" id="pm_channelsBox"><legend>Where it runs</legend>${Object.entries(PROMO_CHANNEL).map(([k, t]) => `<label class="ck"><input type="checkbox" name="pm_ch" value="${k}"${(p.channels || []).includes(k) ? " checked" : ""}> ${esc(t)}</label>`).join("")}</fieldset>
      <p class="ferr" id="e_pm_channels" role="alert"></p>
      <div id="pm_otherWrap"${(p.channels || []).includes("other") ? "" : " hidden"}>${fld("pm_otherChannel", "Name the other channel", `<input id="pm_otherChannel" value="${esc(p.otherChannel)}" maxlength="60" autocomplete="off">`)}</div>
      <div class="three">${fld("pm_startDate", "Starts", `<input id="pm_startDate" type="date" value="${esc(p.startDate)}">`)}${fld("pm_endDate", "Ends", `<input id="pm_endDate" type="date" value="${esc(p.endDate)}">`)}
        ${fld("pm_status", "Status", `<select id="pm_status">${Object.entries(PROMO_STATUS).map(([k, t]) => opt(k, t, p.status)).join("")}</select>`)}</div>
      <div id="pm_doneWrap"${p.status === "completed" ? "" : " hidden"}>${fld("pm_completedOn", "Completed on", `<input id="pm_completedOn" type="date" value="${esc(p.completedOn)}" max="${istToday()}">`, { hint: "The day it was finished. It cannot be in the future." })}</div>
      <div id="pm_imgs">${slotHtml()}</div>
      <p class="ferr" id="e_pm_images" role="alert"></p>
      <div class="actions"><button type="button" class="btn ghost sm" id="pm_moreImg"${slots >= 6 ? " hidden" : ""}>+ Add another picture</button></div>
      ${fld("pm_notes", "Plan or notes (private)", `<textarea id="pm_notes" rows="2" maxlength="500">${esc(p.notes)}</textarea>`, { hint: "For example what you agreed with the baker. Only admins see this." })}
      ${fld("pm_result", "What was done (private)", `<textarea id="pm_result" rows="2" maxlength="500">${esc(p.result)}</textarea>`, { hint: "Write what actually happened, such as “one Instagram post and two stories”. Do not record results that did not happen." })}
      <p class="hint">Baker’s Bridge does not promise sales or enquiries from any promotion.</p>
      ${existing && (p.history || []).length ? `<h3 class="h3s">Status history</h3><ul class="hist">${[...p.history].reverse().map(h => `<li><b>${esc(PROMO_STATUS[h.to] || h.to)}</b> <span>${esc(fmtDateTime(h.at))}${h.byEmail ? " · " + esc(h.byEmail) : ""}</span>${h.note ? `<small>${esc(h.note)}</small>` : ""}</li>`).join("")}</ul>` : ""}
    </div>
    <div class="dlg-foot">${existing ? `<button type="button" class="btn ghost danger-t" id="pm_del" style="margin-right:auto">Delete</button>` : ""}<button type="button" class="btn ghost" data-close>Close</button><button type="submit" class="btn gold" id="pm_save">${existing ? "Save changes" : "Save campaign"}</button></div></form>`;
  $$("[data-close]", d).forEach(x => x.onclick = () => d.close());
  wireImageFields(d);
  const readSlots = () => Array.from({ length: slots }, (_, i) => ($("#pm_img" + i, d) || {}).value || "");
  const readImgs = () => readSlots().filter(Boolean);
  $("#pm_moreImg", d).onclick = e => {
    // redraw with one more empty slot; the pictures already chosen stay in their slots
    const keep = readSlots(); imgs.length = 0; imgs.push(...keep); slots = Math.min(6, slots + 1);
    $("#pm_imgs", d).innerHTML = slotHtml(); wireImageFields(d); if (slots >= 6) e.currentTarget.hidden = true;
  };
  const sync = () => { $("#pm_otherWrap", d).hidden = !$("[name=pm_ch][value=other]", d).checked; $("#pm_doneWrap", d).hidden = $("#pm_status", d).value !== "completed"; };
  $$("[name=pm_ch]", d).forEach(c => c.onchange = sync); $("#pm_status", d).onchange = sync;
  $("#pmForm", d).onsubmit = async e => {
    e.preventDefault();
    const val = k => $("#pm_" + k, d).value, bid = val("bakerId"), b = S.bakers.find(x => x.id === bid);
    const f = { ...p, bakerId: bid, bakerName: b ? b.name : (p.bakerId === bid ? p.bakerName : ""), title: val("title").trim(), channels: $$("[name=pm_ch]:checked", d).map(c => c.value),
      otherChannel: $$("[name=pm_ch]:checked", d).some(c => c.value === "other") ? val("otherChannel").trim() : "", images: readImgs(), startDate: val("startDate"), endDate: val("endDate"), status: val("status"),
      completedOn: val("status") === "completed" ? val("completedOn") : "", notes: val("notes").trim(), result: val("result").trim() };
    const errs = validatePromo(f); setErrors(d, Object.fromEntries(Object.entries(errs).map(([k, m]) => ["pm_" + k, m])));
    if (Object.keys(errs).length) return;
    let rec = f;
    if (!existing) { const now = Date.now(); rec = { ...f, id: newId("p"), createdAt: now, history: [{ at: now, from: "", to: f.status, note: "Recorded", by: who().uid, byEmail: who().email }] }; }
    else if (f.status !== p.status) rec = { ...promoStatus({ ...f, status: p.status }, f.status, "", who()), completedOn: f.completedOn || istToday() };
    await busy($("#pm_save", d), async () => {
      try { await save(rec); toast(existing ? "Campaign saved." : "Campaign recorded."); d.close(); } catch (err) { fail(err, "Could not save."); }
    }, "Saving…");
  };
  const del = $("#pm_del", d);
  if (del) del.onclick = async () => {
    if (!(await confirmBox({ title: "Delete this campaign?", ok: "Delete campaign", danger: true, body: `<p>Delete <b>${esc(p.title)}</b> from ${esc(bakerName(p))}’s promotion history? This cannot be undone. To keep the record, set the status to Cancelled instead.</p>` }))) return;
    try { await S.be.deletePromotion(p.id); S.promos = S.promos.filter(x => x.id !== p.id); toast("Campaign deleted."); d.close(); } catch (err) { fail(err, "Could not delete."); }
  };
  const hash0 = location.hash; d.addEventListener("close", () => { if (done && location.hash === hash0) done(); }, { once: true });
  d.showModal();
}
