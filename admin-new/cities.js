/* Baker's Bridge admin - Cities page: slot limits, who is live, website order, moving bakers between cities. */
import { S, $, $$, toast, fail, busy, confirmBox, fld, setErrors } from "./ui.js";
import { esc, tidyCity, SLOT_DEFAULT, validateCity, cityId, bakersIn, isLive, sortLive, reorderPriorities, slotCheck, rankOf } from "./lib.js";
import { byId, saveMany, chip, planChip, verChip, logoEl, availChip } from "./data.js";

const usage = c => { const inCity = bakersIn(S.bakers, c.name), live = inCity.filter(isLive); return { live, waiting: inCity.filter(b => !isLive(b)), used: live.length, free: Math.max(0, c.slotLimit - live.length) }; };
const meter = (used, limit) => { const pct = Math.min(100, Math.round(used / limit * 100)); return `<div class="meter" role="img" aria-label="${used} of ${limit} slots used"><i style="width:${pct}%" class="${used > limit ? "over" : used === limit ? "full" : ""}"></i></div>`; };

export function citiesPage(el) {
  const unmanaged = [...new Set(S.bakers.map(b => tidyCity(b.city)).filter(Boolean))].filter(n => !S.cities.some(c => c.name === n)).sort();
  el.innerHTML = `<div class="page-head"><div><h1>Cities</h1><p class="sub">Each city has a fixed number of bakers on the website. Chennai comes first.</p></div>
    <div class="actions"><button type="button" class="btn gold" id="ctAdd">+ Add city</button></div></div>
    ${S.citiesError ? `<div class="note warn"><b>The cities could not be loaded.</b> Your Firebase security rules probably do not include the latest version yet. Paste the new <code>firestore.rules</code> into Firestore, Rules, and press Publish. Then reload this page.</div>` : ""}
    <div id="ctBody"></div>`;
  const body = $("#ctBody", el);
  if (!S.cities.length) {
    body.innerHTML = `<div class="empty cs"><h3>No cities set up yet</h3><p>Start with Chennai (${SLOT_DEFAULT} bakers), or add any city. You can change the number of bakers at any time.</p>
      <div class="actions"><button type="button" class="btn gold" id="ctChennai"${S.citiesError ? " disabled" : ""}>Start with Chennai</button></div></div>`;
  } else {
    body.innerHTML = `<div class="bgrid">${S.cities.map(c => {
      const u = usage(c);
      return `<article class="bcard cs" data-city="${esc(c.id)}"><div class="bc-top"><div class="bc-name"><h3>${esc(c.name)}</h3><p>${u.used} of ${c.slotLimit} slots used${u.used > c.slotLimit ? ` (over by ${u.used - c.slotLimit})` : u.used === c.slotLimit ? " (full)" : `, ${u.free} free`}</p></div></div>
        ${meter(u.used, c.slotLimit)}
        <div class="chips">${chip(c.status === "paused" ? "warn" : "ok", c.status === "paused" ? "Paused: no new bakers" : "Open")}${u.waiting.length ? chip("", `${u.waiting.length} not on the website`) : ""}</div>
        ${c.note ? `<p class="hint">${esc(c.note)}</p>` : ""}
        <div class="bc-actions"><button type="button" class="btn ghost sm" data-act="manage">Manage</button></div></article>`; }).join("")}</div>`;
  }
  if (unmanaged.length) body.insertAdjacentHTML("beforeend", `<section class="cs panel" style="margin-top:18px"><h2>Cities with bakers that are not set up</h2><p>These cities have no slot limit yet, so any number of bakers can go live there.</p>
    <div class="chips">${unmanaged.map(n => `<span class="tag">${esc(n)} <button type="button" class="linkbtn" data-setup="${esc(n)}"${S.citiesError ? " disabled" : ""}>Set up</button></span>`).join("")}</div></section>`);
  const again = () => citiesPage(el);
  $("#ctAdd", el).onclick = () => openCity(null, again);
  const ch = $("#ctChennai", el); if (ch) ch.onclick = () => openCity({ name: "Chennai", slotLimit: SLOT_DEFAULT }, again);
  el.onclick = e => {
    const m = e.target.closest("[data-act=manage]"); if (m) { openCity(S.cities.find(c => c.id === m.closest("[data-city]").dataset.city), again); return; }
    const s = e.target.closest("[data-setup]"); if (s) openCity({ name: s.dataset.setup, slotLimit: Math.max(SLOT_DEFAULT, bakersIn(S.bakers, s.dataset.setup).filter(isLive).length) }, again);
  };
}

/* arg: an existing city record, a draft { name, slotLimit } for a new one, or null */
export function openCity(arg, done) {
  const d = $("#dlg"); const existing = arg && arg.id ? S.cities.find(c => c.id === arg.id) : null;
  const draft = existing || { name: arg ? arg.name : "", slotLimit: arg ? arg.slotLimit : SLOT_DEFAULT, status: "open", note: "" };
  const cur = () => existing ? S.cities.find(c => c.id === existing.id) || draft : draft;
  const draw = () => {
    const c = cur(), u = existing ? usage(c) : null;
    const liveSorted = u ? sortLive(u.live) : [];
    d.innerHTML = `<form class="dlg-in" id="ctForm" novalidate><div class="dlg-head"><div><h2>${existing ? esc(c.name) : "Add a city"}</h2><p class="sub">${existing ? `${u.used} of ${c.slotLimit} slots used` : "Set how many bakers this city can show."}</p></div><button type="button" class="x" data-close aria-label="Close">×</button></div>
      <div class="dlg-body">
        <div class="two">${fld("c_name", "City name", `<input id="c_name" value="${esc(c.name)}" maxlength="60"${existing ? " readonly" : ""}>`, { hint: existing ? "The name cannot be changed. Add a new city if you need a different name." : "" })}
          ${fld("c_slotLimit", "Bakers allowed on the website", `<input id="c_slotLimit" type="number" min="1" max="50" step="1" value="${c.slotLimit}">`, { hint: `Usually 5 to 6 while the city is new.` })}</div>
        <div class="two">${fld("c_status", "Status", `<select id="c_status"><option value="open"${c.status !== "paused" ? " selected" : ""}>Open: bakers can go live</option><option value="paused"${c.status === "paused" ? " selected" : ""}>Paused: no new bakers can go live</option></select>`)}
          ${fld("c_note", "Note (optional, private)", `<input id="c_note" value="${esc(c.note || "")}" maxlength="200">`)}</div>
        ${existing ? `<h3 class="h3s">On the website, in this order</h3>
          ${liveSorted.length ? `<ol class="plist order">${liveSorted.map((b, i) => `<li data-id="${esc(b.id)}">${logoEl(b, "sm")}<div class="pinfo"><b>${i + 1}. ${esc(b.name)}</b><span>${b.plan === "basic_growth" ? "Basic Growth · " : ""}${b.verification.status === "verified" ? "Verified · " : ""}${b.available ? "Available" : "Unavailable"}</span></div>
            <div class="pact"><button type="button" class="btn ghost sm" data-m="up" aria-label="Move ${esc(b.name)} up"${i === 0 ? " disabled" : ""}>↑</button><button type="button" class="btn ghost sm" data-m="down" aria-label="Move ${esc(b.name)} down"${i === liveSorted.length - 1 ? " disabled" : ""}>↓</button></div></li>`).join("")}</ol>
            <p class="hint">The top baker is shown first to visitors. Moving a baker saves straight away.</p>` : `<p class="hint">Nobody is live in this city yet.</p>`}
          ${u.waiting.length ? `<h3 class="h3s">In this city, not on the website</h3><ul class="plist">${u.waiting.map(b => `<li>${logoEl(b, "sm")}<div class="pinfo"><b>${esc(b.name)}</b><span>${esc(!b.consent ? "No consent recorded" : "Not shown")}</span></div></li>`).join("")}</ul>` : ""}
          <h3 class="h3s">Move a baker into ${esc(c.name)}</h3>
          <div class="movebox"><label class="sr" for="c_move">Baker</label><select id="c_move"><option value="">Choose a baker from another city</option>${S.bakers.filter(b => tidyCity(b.city) !== c.name).sort((a, b) => a.name.localeCompare(b.name)).map(b => `<option value="${esc(b.id)}">${esc(b.name)} (${esc(tidyCity(b.city))})</option>`).join("")}</select><button type="button" class="btn ghost" id="c_moveBtn">Move here</button></div>
          <p class="ferr" id="e_c_move" role="alert"></p>` : ""}
      </div>
      <div class="dlg-foot">${existing ? `<button type="button" class="btn ghost danger-t" id="c_del" style="margin-right:auto">Delete city</button>` : ""}<button type="button" class="btn ghost" data-close>Close</button><button type="submit" class="btn gold" id="c_save">${existing ? "Save settings" : "Add city"}</button></div></form>`;
    $$("[data-close]", d).forEach(x => x.onclick = () => d.close());
    $("#ctForm", d).onsubmit = async e => {
      e.preventDefault();
      const rec = { name: tidyCity($("#c_name", d).value), slotLimit: Number($("#c_slotLimit", d).value), status: $("#c_status", d).value, note: $("#c_note", d).value.trim() };
      const errs = validateCity(rec); const id = existing ? existing.id : cityId(rec.name);
      if (!errs.name && !existing && S.cities.some(x => x.id === id)) errs.name = "That city is already set up.";
      setErrors(d, Object.fromEntries(Object.entries(errs).map(([k, m]) => ["c_" + k, m])));
      if (Object.keys(errs).length) return;
      await busy($("#c_save", d), async () => {
        try {
          const now = Date.now(), doc = { ...rec, createdAt: existing ? existing.createdAt || now : now, updatedAt: now };
          await S.be.setCity(id, doc);
          const full = { id, ...doc }, i = S.cities.findIndex(x => x.id === id);
          if (i >= 0) S.cities[i] = full; else S.cities.push(full);
          S.cities.sort((a, b) => a.name.localeCompare(b.name));
          toast(existing ? `${rec.name} saved.` : `${rec.name} added with ${rec.slotLimit} slots.`);
          if (existing) draw(); else d.close();
        } catch (err) { fail(err, "Could not save."); }
      }, "Saving…");
    };
    if (!existing) return;
    $(".order", d) && ($(".order", d).onclick = async e => {
      const bt = e.target.closest("[data-m]"); if (!bt) return;
      const ups = reorderPriorities(liveSorted, bt.closest("li").dataset.id, bt.dataset.m); if (!ups.length) return;
      await busy(bt, async () => {
        try { await saveMany(ups.map(u => ({ id: u.id, data: { ...byId(u.id), priority: u.priority } })), "Order updated."); draw(); } catch (err) { fail(err, "Could not save the order."); }
      });
    });
    $("#c_moveBtn", d).onclick = async e => {
      const mvBtn = e.currentTarget;
      const bid = $("#c_move", d).value; if (!bid) { setErrors(d, { c_move: "Choose a baker first." }); return; }
      const b = byId(bid), next = { ...b, city: c.name };
      const chk = slotCheck(S.bakers, S.cities, next, b);
      if (!chk.ok) { setErrors(d, { c_move: chk.message }); return; }
      setErrors(d, {});
      if (!(await confirmBox({ title: "Move this baker?", ok: "Move baker", body: `<p>Move <b>${esc(b.name)}</b> from ${esc(tidyCity(b.city))} to <b>${esc(c.name)}</b>?${isLive(b) ? " They are on the website, so they will show under the new city straight away." : ""}</p>` }))) return;
      await busy(mvBtn, async () => { try { await saveMany([{ id: bid, data: next }], `${b.name} moved to ${c.name}.`); draw(); } catch (err) { fail(err, "Could not move."); } });
    };
    $("#c_del", d).onclick = async () => {
      if (!(await confirmBox({ title: "Delete this city?", ok: "Delete city", danger: true, body: `<p>Delete the city <b>${esc(c.name)}</b>? The bakers stay exactly as they are. The city simply stops having a slot limit.</p>` }))) return;
      try { await S.be.deleteCity(existing.id); S.cities = S.cities.filter(x => x.id !== existing.id); toast(`${c.name} was removed from Cities.`); d.close(); } catch (err) { fail(err, "Could not delete."); }
    };
  };
  const hash0 = location.hash; d.addEventListener("close", () => { if (done && location.hash === hash0) done(); }, { once: true });
  draw(); d.showModal();
}
