/* Baker's Bridge admin - Vendors / Suppliers: records, approval and the "show on website" switch.
   The public supplier page is not on the website yet (the homepage says "Vendor network · Coming soon"),
   so the switch is saved now and takes effect when that page opens. */
import { S, $, $$, toast, fail, busy, confirmBox, fld, setErrors, selectHtml } from "./ui.js";
import { esc, tidyCity, fmtDateTime } from "./lib.js";
import { VENDOR_CATEGORY, VENDOR_STATUS, emptyVendor, validateVendor, vendorLive, newId } from "./lib-content.js";
import { chip } from "./data.js";
import { imageField, wireImageFields } from "./bakers.js";
import { imgSrc } from "./data.js";

const F = { q: "", cat: "", st: "", city: "" };
const byId = id => S.vendors.find(v => v.id === id);
const clean = rec => JSON.parse(JSON.stringify((({ id, ...r }) => r)(rec)));
const stChip = v => chip({ pending: "warn", approved: "ok", declined: "bad" }[v.status] || "", VENDOR_STATUS[v.status] || v.status);
const visChip = v => vendorLive(v) ? chip("ok", "Set to show") : v.status === "approved" ? chip("", "Not shown") : "";
const logo = v => `<span class="lg${v.logo ? "" : " mono"}">${v.logo ? `<img src="${esc(imgSrc(v.logo))}" alt="" loading="lazy" data-fb="${esc((v.name || "S").trim().charAt(0).toUpperCase())}">` : esc((v.name || "S").trim().charAt(0).toUpperCase())}</span>`;

async function save(rec) {
  const doc = clean({ ...rec, updatedAt: Date.now() });
  await S.be.setVendor(rec.id, doc);
  const full = { id: rec.id, ...doc }, i = S.vendors.findIndex(v => v.id === rec.id);
  if (i >= 0) S.vendors[i] = full; else S.vendors.push(full);
  return full;
}

const filtered = () => {
  const s = F.q.trim().toLowerCase();
  return S.vendors.filter(v => (!s || [v.name, v.city, v.offerings, v.phone, v.whatsapp].join(" ").toLowerCase().includes(s)) && (!F.cat || v.category === F.cat) && (!F.st || v.status === F.st) && (!F.city || tidyCity(v.city) === F.city))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), "en", { sensitivity: "base" }));
};

function card(v) {
  return `<article class="bcard cs" data-id="${esc(v.id)}"><div class="bc-top">${logo(v)}<div class="bc-name"><h3>${esc(v.name)}</h3><p>${esc(tidyCity(v.city))}</p></div></div>
    <div class="chips">${chip("", VENDOR_CATEGORY[v.category] || v.category)}${stChip(v)}${visChip(v)}</div>
    ${v.offerings ? `<p class="hint">${esc(v.offerings.length > 110 ? v.offerings.slice(0, 110) + "…" : v.offerings)}</p>` : ""}
    <div class="bc-actions"><button type="button" class="btn ghost sm" data-act="edit">Edit</button>
      ${v.status !== "approved" ? `<button type="button" class="btn ghost sm" data-act="approve">Approve</button>` : ""}
      ${v.status === "pending" ? `<button type="button" class="btn ghost sm danger-t" data-act="decline">Decline</button>` : ""}
      ${v.status === "approved" ? `<button type="button" class="btn ghost sm" data-act="show" aria-pressed="${!!v.visible}">${v.visible ? "Hide from website" : "Show on website"}</button>` : ""}
      <button type="button" class="btn ghost sm danger-t" data-act="delete">Delete</button></div></article>`;
}

export function vendorsPage(el) {
  const cities = [...new Set(S.vendors.map(v => tidyCity(v.city)).filter(Boolean))].sort();
  el.innerHTML = `<div class="page-head"><div><h1>Vendors / Suppliers</h1><p class="sub">Suppliers of ingredients, packaging, equipment and printing for home bakers. You approve each one, and you choose who is shown.</p></div>
      <div class="actions"><button type="button" class="btn gold" id="vdAdd"${S.vendorsError ? " disabled" : ""}>+ Add supplier</button></div></div>
    ${S.vendorsError ? `<div class="note warn"><b>The suppliers could not be loaded.</b> Your Firebase security rules probably do not include the latest version yet. Paste the new <code>firestore.rules</code> into Firestore, Rules, and press Publish. Then reload this page.</div>` : ""}
    <p class="note">The public supplier page is not on the website yet. “Show on website” is saved now, so a supplier is ready when that page opens. Nothing about suppliers is shown to visitors today.</p>
    <div class="toolbar cs"><label class="sr" for="vdQ">Search suppliers</label><input id="vdQ" type="search" placeholder="Search by name, city or what they supply" value="${esc(F.q)}">
      ${selectHtml("vdCat", "All categories", Object.entries(VENDOR_CATEGORY), F.cat)}${selectHtml("vdSt", "All listing statuses", Object.entries(VENDOR_STATUS), F.st)}${selectHtml("vdCity", "All cities", cities.map(c => [c, c]), F.city)}</div>
    <div id="vdRes"></div>`;
  const draw = () => {
    const list = filtered(), box = $("#vdRes", el);
    if (!S.vendors.length) { box.innerHTML = `<div class="empty cs"><h3>No suppliers yet</h3><p>Add the first supplier you know and trust. Only suppliers you approve and choose to show will ever be public.</p></div>`; return; }
    if (!list.length) { box.innerHTML = `<div class="empty cs"><h3>No suppliers match</h3><p>Try a different search or clear a filter.</p></div>`; return; }
    box.innerHTML = `<p class="count" aria-live="polite">${list.length} of ${S.vendors.length} supplier${S.vendors.length === 1 ? "" : "s"}</p><div class="bgrid">${list.map(card).join("")}</div>`;
  };
  draw();
  const again = () => vendorsPage(el);
  $("#vdAdd", el).onclick = () => openVendor(null, again);
  $("#vdQ", el).oninput = e => { F.q = e.target.value; draw(); };
  [["vdCat", "cat"], ["vdSt", "st"], ["vdCity", "city"]].forEach(([id, k]) => { $("#" + id, el).onchange = e => { F[k] = e.target.value; draw(); }; });
  el.onclick = async e => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const v = byId(b.closest("[data-id]").dataset.id); if (!v) return;
    const act = b.dataset.act;
    if (act === "edit") { openVendor(v.id, again); return; }
    if (act === "delete") {
      if (!(await confirmBox({ title: "Delete this supplier?", ok: "Delete supplier", danger: true, body: `<p>Delete <b>${esc(v.name)}</b>? This cannot be undone. Enquiries that mention them keep the name you typed.</p>` }))) return;
      try { await S.be.deleteVendor(v.id); S.vendors = S.vendors.filter(x => x.id !== v.id); toast("Supplier deleted."); } catch (err) { fail(err, "Could not delete."); }
      again(); return;
    }
    const patch = act === "approve" ? { status: "approved" } : act === "decline" ? { status: "declined", visible: false } : { visible: !v.visible };
    const next = { ...v, ...patch };
    if (act === "show" && next.visible && !v.consent) { toast("Tick “The supplier agreed to be listed” in Edit before showing them.", "warn"); return; }
    await busy(b, async () => {
      try { await save(next); toast(act === "approve" ? `${v.name} approved.` : act === "decline" ? `${v.name} declined.` : next.visible ? `${v.name} will be shown on the website when the supplier page opens.` : `${v.name} is hidden.`); } catch (err) { fail(err, "Could not save."); }
    });
    again();
  };
}

export function openVendor(id, done) {
  const existing = id ? byId(id) : null, d = $("#dlg"), v = existing || emptyVendor();
  const inp = (k, label, extra = "", hint = "") => fld("v_" + k, label, `<input id="v_${k}" value="${esc(v[k])}" ${extra}>`, { hint });
  const cities = [...new Set([...S.cities.map(c => c.name), ...S.vendors.map(x => tidyCity(x.city)), ...S.bakers.map(b => tidyCity(b.city))].filter(Boolean))].sort();
  d.innerHTML = `<form class="dlg-in" id="vdForm" novalidate><div class="dlg-head"><h2>${existing ? "Edit " + esc(v.name) : "Add a supplier"}</h2><button type="button" class="x" data-close aria-label="Close">×</button></div>
    <div class="dlg-body">
      ${inp("name", "Supplier or company name", 'maxlength="100" autocomplete="off"')}
      ${imageField("v_logo", "Logo", v.logo, { shape: "circle" })}
      <div class="two">${fld("v_category", "Category", `<select id="v_category">${Object.entries(VENDOR_CATEGORY).map(([k, t]) => `<option value="${k}"${k === v.category ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`)}
        ${fld("v_city", "City", `<input id="v_city" list="vdCities" value="${esc(v.city)}" maxlength="60" autocomplete="off"><datalist id="vdCities">${cities.map(c => `<option value="${esc(c)}">`).join("")}</datalist>`)}</div>
      ${inp("address", "Address", 'maxlength="200" autocomplete="off"')}
      <div class="two">${inp("phone", "Contact number", 'inputmode="tel" maxlength="15"', "Digits only, for example 9876543210")}${inp("whatsapp", "WhatsApp number", 'inputmode="tel" maxlength="15"')}</div>
      ${fld("v_offerings", "Products or services", `<textarea id="v_offerings" rows="2" maxlength="300">${esc(v.offerings)}</textarea>`, { hint: "For example: baking chocolate, food colours, piping nozzles." })}
      ${fld("v_description", "Business description", `<textarea id="v_description" rows="3" maxlength="600">${esc(v.description)}</textarea>`)}
      <div class="two">${inp("website", "Website", 'type="url" placeholder="https://…" maxlength="200"')}${inp("instagram", "Instagram handle (without @)", 'maxlength="31" autocomplete="off"')}</div>
      <fieldset class="sec"><legend>Listing</legend>
        <div class="two">${fld("v_status", "Listing status", `<select id="v_status">${Object.entries(VENDOR_STATUS).map(([k, t]) => `<option value="${k}"${k === v.status ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`, { hint: "Approve only suppliers you have checked yourself." })}
          ${fld("v_note", "Private note", `<input id="v_note" value="${esc(v.note)}" maxlength="500">`)}</div>
        <fieldset class="checks"><legend class="sr">Website</legend>
          <label class="ck"><input type="checkbox" id="v_consent"${v.consent ? " checked" : ""}> The supplier agreed (WhatsApp is fine) to be listed publicly, with their logo and contact number</label>
          <label class="ck"><input type="checkbox" id="v_visible"${v.visible ? " checked" : ""}> Show on the website (when the supplier page opens)</label></fieldset>
        <p class="ferr" id="e_v_visible" role="alert"></p></fieldset>
    </div>
    <div class="dlg-foot"><button type="button" class="btn ghost" data-close>Close</button><button type="submit" class="btn gold" id="v_save">${existing ? "Save changes" : "Add supplier"}</button></div></form>`;
  wireImageFields(d);
  $$("[data-close]", d).forEach(x => x.onclick = () => d.close());
  $("#vdForm", d).onsubmit = async e => {
    e.preventDefault();
    const val = k => $("#v_" + k, d).value.trim();
    const f = { name: val("name"), logo: val("logo"), logoAlt: v.logoAlt || "", category: val("category"), city: val("city"), address: val("address"), phone: val("phone"), whatsapp: val("whatsapp"), offerings: val("offerings"),
      description: val("description"), website: val("website"), instagram: val("instagram").replace(/^@/, ""), status: val("status"), note: val("note"), consent: $("#v_consent", d).checked, visible: $("#v_visible", d).checked };
    const errs = validateVendor(f); setErrors(d, Object.fromEntries(Object.entries(errs).map(([k, m]) => ["v_" + k, m])));
    if (Object.keys(errs).length) return;
    const now = Date.now(), rec = { ...v, ...f, city: tidyCity(f.city), id: existing ? existing.id : newId("s"), createdAt: v.createdAt || now };
    await busy($("#v_save", d), async () => {
      try { await save(rec); toast(existing ? "Supplier saved." : "Supplier added."); d.close(); } catch (err) { fail(err, "Could not save."); }
    }, "Saving…");
  };
  const hash0 = location.hash; d.addEventListener("close", () => { if (done && location.hash === hash0) done(); }, { once: true });
  d.showModal();
}
