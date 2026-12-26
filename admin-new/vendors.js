/* Baker's Bridge admin - Vendors / Suppliers: records, approval, the "show on website" switch, each supplier's products,
   and the public copy that the website's Packaging section reads (site_content/vendors_snapshot). */
import { S, $, $$, toast, fail, busy, confirmBox, fld, setErrors, selectHtml } from "./ui.js";
import { esc, tidyCity, fmtDateTime } from "./lib.js";
import { VENDOR_CATEGORY, VENDOR_STATUS, VENDOR_BUSINESS_TYPES, emptyVendor, validateVendor, vendorLive, newId, VENDOR_PRODUCT_LIMIT, VENDOR_PUBLIC_CATEGORIES, validateVendorProduct, buildVendorSnapshot } from "./lib-content.js";
import { chip } from "./data.js";
import { imageField, wireImageFields } from "./bakers.js";
import { imgSrc } from "./data.js";
import { isImageRef, samePhone } from "./lib.js";

const F = { q: "", cat: "", st: "", city: "" };
const byId = id => S.vendors.find(v => v.id === id);
const clean = rec => JSON.parse(JSON.stringify((({ id, ...r }) => r)(rec)));
const stChip = v => chip({ pending: "warn", approved: "ok", declined: "bad" }[v.status] || "", VENDOR_STATUS[v.status] || v.status);
const onSite = v => vendorLive(v) && VENDOR_PUBLIC_CATEGORIES.includes(v.category);
const visChip = v => onSite(v) ? chip("ok", "On website") : vendorLive(v) ? chip("", "Set to show (no website section yet)") : v.status === "approved" ? chip("", "Not shown") : "";
const prods = v => Array.isArray(v.products) ? v.products : [];
const logo = v => `<span class="lg sq${v.logo ? "" : " mono"}">${v.logo ? `<img src="${esc(imgSrc(v.logo))}" alt="" loading="lazy" data-fb="${esc((v.name || "S").trim().charAt(0).toUpperCase())}">` : esc((v.name || "S").trim().charAt(0).toUpperCase())}</span>`;

/* Writes the public supplier list the website reads. Returns how many suppliers are shown. */
export async function publishVendors() {
  S.vendors = await S.be.listVendors();   // read again first, so a tab that has been open for a while can never publish an old list
  const doc = buildVendorSnapshot(S.vendors);
  await S.be.setVendorSnapshot(doc);
  return doc.count;
}
/* After any change, refresh the website copy. If that fails, the change is still saved and the owner is told how to retry. */
async function publishAfter() {
  try { await publishVendors(); return true; }
  catch (e) { console.error(e); toast(`Saved, but the website was not updated (${e && e.code === "permission-denied" ? "Firebase refused it. Only the owner can update the website" : e.message || e}). Press “Update website” to try again.`, "warn", 12000); return false; }
}

async function save(rec) {
  const doc = clean({ ...rec, updatedAt: Date.now() });
  await S.be.setVendor(rec.id, doc);
  const full = { id: rec.id, ...doc }, i = S.vendors.findIndex(v => v.id === rec.id);
  if (i >= 0) S.vendors[i] = full; else S.vendors.push(full);
  await publishAfter();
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
      <button type="button" class="btn ghost sm" data-act="products">Products ${prods(v).length}/${VENDOR_PRODUCT_LIMIT}</button>
      ${v.status !== "approved" ? `<button type="button" class="btn ghost sm" data-act="approve">Approve</button>` : ""}
      ${v.status === "pending" ? `<button type="button" class="btn ghost sm danger-t" data-act="decline">Decline</button>` : ""}
      ${v.status === "approved" ? `<button type="button" class="btn ghost sm" data-act="show" aria-pressed="${!!v.visible}">${v.visible ? "Hide from website" : "Show on website"}</button>` : ""}
      <button type="button" class="btn ghost sm danger-t" data-act="delete">Delete</button></div></article>`;
}

export function vendorsPage(el) {
  const cities = [...new Set(S.vendors.map(v => tidyCity(v.city)).filter(Boolean))].sort();
  el.innerHTML = `<div class="page-head"><div><h1>Vendors / Suppliers</h1><p class="sub">Suppliers of ingredients, packaging, equipment and printing for home bakers. You approve each one, and you choose who is shown.</p></div>
      <div class="actions"><button type="button" class="btn ghost" id="vdPub"${S.vendorsError ? " disabled" : ""}>Update website</button><button type="button" class="btn gold" id="vdAdd"${S.vendorsError ? " disabled" : ""}>+ Add supplier</button></div></div>
    ${S.vendorsError ? `<div class="note warn"><b>The suppliers could not be loaded.</b> Your Firebase security rules probably do not include the latest version yet. Paste the new <code>firestore.rules</code> into Firestore, Rules, and press Publish. Then reload this page.</div>` : ""}
    <p class="note"><b>Packaging suppliers are live on the website.</b> A Packaging supplier appears in the website’s Packaging section once you approve them, tick their consent and switch on “Show on website”. Each one gets a storefront page with their logo, cover, about text, catalogue and contact details. The private note is never shown, and the address only if you tick “Show this address”. Suppliers in other categories are kept here until those sections open.</p>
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
  $("#vdPub", el).onclick = e => busy(e.currentTarget, async () => {
    try { const n = await publishVendors(); toast(`Done. The website’s Packaging section now shows ${n} supplier${n === 1 ? "" : "s"}.`); } catch (err) { fail(err, "Could not update the website."); }
  }, "Updating…");
  $("#vdQ", el).oninput = e => { F.q = e.target.value; draw(); };
  [["vdCat", "cat"], ["vdSt", "st"], ["vdCity", "city"]].forEach(([id, k]) => { $("#" + id, el).onchange = e => { F[k] = e.target.value; draw(); }; });
  el.onclick = async e => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const v = byId(b.closest("[data-id]").dataset.id); if (!v) return;
    const act = b.dataset.act;
    if (act === "edit") { openVendor(v.id, again); return; }
    if (act === "products") { openVendorProducts(v.id, again); return; }
    if (act === "delete") {
      if (!(await confirmBox({ title: "Delete this supplier?", ok: "Delete supplier", danger: true, body: `<p>Delete <b>${esc(v.name)}</b>? This cannot be undone. Enquiries that mention them keep the name you typed.</p>` }))) return;
      try { await S.be.deleteVendor(v.id); S.vendors = S.vendors.filter(x => x.id !== v.id); await publishAfter(); toast("Supplier deleted."); } catch (err) { fail(err, "Could not delete."); }
      again(); return;
    }
    const patch = act === "approve" ? { status: "approved" } : act === "decline" ? { status: "declined", visible: false } : { visible: !v.visible };
    const next = { ...v, ...patch };
    if (act === "show" && next.visible && !v.consent) { toast("Tick “The supplier agreed to be listed” in Edit before showing them.", "warn"); return; }
    await busy(b, async () => {
      try { await save(next); toast(act === "approve" ? `${v.name} approved.` : act === "decline" ? `${v.name} declined.` : next.visible ? (onSite(next) ? `${v.name} is now on the website.` : `${v.name} is set to show. Their category has no website section yet.`) : `${v.name} is hidden from the website.`); } catch (err) { fail(err, "Could not save."); }
    });
    again();
  };
}

export function openVendor(id, done) {
  const existing = id ? byId(id) : null, d = $("#dlg"), v = { ...emptyVendor(), ...(existing || { category: "packaging" }) };
  const inp = (k, label, extra = "", hint = "") => fld("v_" + k, label, `<input id="v_${k}" value="${esc(v[k])}" ${extra}>`, { hint });
  const cities = [...new Set([...S.cities.map(c => c.name), ...S.vendors.map(x => tidyCity(x.city)), ...S.bakers.map(b => tidyCity(b.city))].filter(Boolean))].sort();
  d.innerHTML = `<form class="dlg-in" id="vdForm" novalidate><div class="dlg-head"><h2>${existing ? "Edit " + esc(v.name) : "Add a supplier"}</h2><button type="button" class="x" data-close aria-label="Close">×</button></div>
    <div class="dlg-body">
      ${inp("name", "Supplier or company name", 'maxlength="100" autocomplete="off"')}
      ${inp("tagline", "Tagline (optional)", 'maxlength="120" autocomplete="off" placeholder="Food-grade cake boxes and custom printed packaging"')}
      <div class="two">${imageField("v_logo", "Logo", v.logo, { shape: "square" })}${imageField("v_cover", "Cover banner", v.cover, { shape: "wide" })}</div>
      <p class="hint">Logo: any shape works. It is shown whole, never cropped. Cover: a wide photo of the factory, products or shop, at least 1600 × 600.</p>
      <div class="two">${fld("v_category", "Category", `<select id="v_category">${Object.entries(VENDOR_CATEGORY).map(([k, t]) => `<option value="${k}"${k === v.category ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`)}
        ${fld("v_city", "City", `<input id="v_city" list="vdCities" value="${esc(v.city)}" maxlength="60" autocomplete="off"><datalist id="vdCities">${cities.map(c => `<option value="${esc(c)}">`).join("")}</datalist>`)}</div>
      ${inp("address", "Address", 'maxlength="200" autocomplete="off"')}
      <label class="ck"><input type="checkbox" id="v_showAddress"${v.showAddress ? " checked" : ""}> Show this address on the website</label>
      <div class="two">${fld("v_businessType", "Business type (optional)", `<input id="v_businessType" list="vdTypes" value="${esc(v.businessType)}" maxlength="40" autocomplete="off"><datalist id="vdTypes">${VENDOR_BUSINESS_TYPES.map(t => `<option value="${esc(t)}">`).join("")}</datalist>`)}
        ${inp("established", "Year established (optional)", 'inputmode="numeric" maxlength="4" placeholder="2015"')}</div>
      <div class="two">${inp("phone", "Contact number", 'inputmode="tel" maxlength="15"', "Digits only, for example 9876543210")}${inp("whatsapp", "WhatsApp number", 'inputmode="tel" maxlength="15"')}</div>
      ${fld("v_offerings", "Products or services", `<textarea id="v_offerings" rows="2" maxlength="300">${esc(v.offerings)}</textarea>`, { hint: "For example: baking chocolate, food colours, piping nozzles." })}
      ${fld("v_description", "About the company", `<textarea id="v_description" rows="8" maxlength="3000">${esc(v.description)}</textarea>`, { hint: "Up to 3000 characters. Leave an empty line between paragraphs; the website keeps them." })}
      ${fld("v_customisation", "Customisation and branding options (optional)", `<textarea id="v_customisation" rows="3" maxlength="600">${esc(v.customisation)}</textarea>`, { hint: "For example: logo printing from 500 pieces, foil stamping, custom sizes." })}
      <div class="two">${inp("deliveryArea", "Delivery area (optional)", 'maxlength="160" placeholder="All of Tamil Nadu, courier across India"')}${inp("email", "Business email (optional)", 'type="email" maxlength="120" autocomplete="off"')}</div>
      <div class="two">${inp("website", "Website", 'type="url" placeholder="https://…" maxlength="200"')}${inp("instagram", "Instagram handle (without @)", 'maxlength="31" autocomplete="off"')}</div>
      <fieldset class="sec"><legend>Listing</legend>
        <div class="two">${fld("v_status", "Listing status", `<select id="v_status">${Object.entries(VENDOR_STATUS).map(([k, t]) => `<option value="${k}"${k === v.status ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`, { hint: "Approve only suppliers you have checked yourself." })}
          ${fld("v_note", "Private note", `<input id="v_note" value="${esc(v.note)}" maxlength="500">`)}</div>
        <label class="ck"><input type="checkbox" id="v_verified"${v.verified ? " checked" : ""}> Verified by Baker’s Bridge (you have checked their business documents)</label>
        <p class="ferr" id="e_v_verified" role="alert"></p>
        <fieldset class="checks"><legend class="sr">Website</legend>
          <label class="ck"><input type="checkbox" id="v_consent"${v.consent ? " checked" : ""}> The supplier agreed (WhatsApp is fine) to be listed publicly, with their logo, product photos, prices and contact number</label>
          <label class="ck"><input type="checkbox" id="v_visible"${v.visible ? " checked" : ""}> Show on the website (Packaging suppliers appear in the Packaging Suppliers directory)</label></fieldset>
        <p class="ferr" id="e_v_visible" role="alert"></p></fieldset>
    </div>
    <div class="dlg-foot"><button type="button" class="btn ghost" data-close>Close</button><button type="submit" class="btn gold" id="v_save">${existing ? "Save changes" : "Add supplier"}</button></div></form>`;
  wireImageFields(d);
  $$("[data-close]", d).forEach(x => x.onclick = () => d.close());
  $("#vdForm", d).onsubmit = async e => {
    e.preventDefault();
    const val = k => $("#v_" + k, d).value.trim();
    const f = { products: prods(v), name: val("name"), logo: val("logo"), logoAlt: v.logoAlt || "", category: val("category"), city: val("city"), address: val("address"), phone: val("phone"), whatsapp: val("whatsapp"), offerings: val("offerings"),
      description: val("description"), website: val("website"), instagram: val("instagram").replace(/^@/, ""), status: val("status"), note: val("note"), consent: $("#v_consent", d).checked, visible: $("#v_visible", d).checked,
      tagline: val("tagline"), cover: val("cover"), businessType: val("businessType"), established: val("established"), deliveryArea: val("deliveryArea"), customisation: val("customisation"), email: val("email"),
      showAddress: $("#v_showAddress", d).checked, verified: $("#v_verified", d).checked };
    const errs = validateVendor(f); setErrors(d, Object.fromEntries(Object.entries(errs).map(([k, m]) => ["v_" + k, m])));
    if (Object.keys(errs).length) return;
    const twin = samePhone(S.vendors, existing ? existing.id : "", f);
    if (twin && !(await confirmBox({ title: "Same number as another supplier", ok: "Save anyway", body: `<p><b>${esc(twin.name)}</b> already uses this phone or WhatsApp number. Save only if this is really a different supplier.</p>` }))) return;
    const now = Date.now(), rec = { ...v, ...f, city: tidyCity(f.city), id: existing ? existing.id : newId("s"), createdAt: v.createdAt || now };
    await busy($("#v_save", d), async () => {
      try { await save(rec); toast(existing ? "Supplier saved." : "Supplier added."); d.close(); } catch (err) { fail(err, "Could not save."); }
    }, "Saving…");
  };
  const hash0 = location.hash; d.addEventListener("close", () => { if (done && location.hash === hash0) done(); }, { once: true });
  d.showModal();
}

/* ---------- a supplier's products ---------- */
export function openVendorProducts(id, done) {
  const d = $("#dlg"); if (!byId(id)) return;
  let edit = null;
  const cur = () => byId(id);
  const saveList = async (products, msg) => { await save({ ...cur(), products }); toast(msg); };
  const list = () => {
    const v = cur(), arr = prods(v), full = arr.length >= VENDOR_PRODUCT_LIMIT;
    d.innerHTML = `<div class="dlg-in"><div class="dlg-head"><div><h2>Products: ${esc(v.name)}</h2><p class="sub">${arr.length} of ${VENDOR_PRODUCT_LIMIT} used${onSite(v) ? " · shown on the website" : " · not on the website yet"}</p></div><button type="button" class="x" data-close aria-label="Close">×</button></div>
      <div class="dlg-body">
      ${full ? `<p class="note warn">This supplier has reached ${VENDOR_PRODUCT_LIMIT} products. Delete one to add another.</p>` : ""}
      ${!onSite(v) ? `<p class="note">These products appear on the website once the supplier is in the Packaging category, approved, has agreed to be listed and is switched to “Show on website”.</p>` : ""}
      ${arr.length ? `<ul class="plist">${arr.map((p, i) => `<li data-i="${i}">
        <span class="pth">${p.image && isImageRef(p.image) ? `<img src="${esc(imgSrc(p.image))}" alt="" loading="lazy">` : ""}</span>
        <div class="pinfo"><b>${esc(p.title)}</b><span>${esc([p.type, p.price, p.moq && "MOQ " + p.moq, p.material].filter(Boolean).join(" · "))}${p.status === "hidden" ? " · Hidden" : ""}</span></div>
        <div class="pact"><button type="button" class="btn ghost sm" data-p="up" aria-label="Move up"${i === 0 ? " disabled" : ""}>↑</button><button type="button" class="btn ghost sm" data-p="down" aria-label="Move down"${i === arr.length - 1 ? " disabled" : ""}>↓</button>
        <button type="button" class="btn ghost sm" data-p="edit">Edit</button><button type="button" class="btn ghost sm" data-p="hide">${p.status === "hidden" ? "Show" : "Hide"}</button><button type="button" class="btn ghost sm danger-t" data-p="del">Delete</button></div></li>`).join("")}</ul>` : `<p class="note">No products yet. Add the first one: for example “Cake box 8×8×5 inch, window lid”.</p>`}
      </div>
      <div class="dlg-foot"><button type="button" class="btn ghost" data-close>Close</button><button type="button" class="btn gold" id="vpAdd"${full ? " disabled" : ""}>+ Add product</button></div></div>`;
    $$("[data-close]", d).forEach(x => x.onclick = () => d.close());
    $("#vpAdd", d).onclick = () => { edit = { id: newId("vp"), title: "", image: "", price: "", moq: "", type: "", description: "", sizes: "", material: "", custom: "", status: "active", _new: true }; form(); };
    const ul = $(".plist", d);
    if (ul) ul.onclick = async e => {
      const bt = e.target.closest("[data-p]"); if (!bt) return;
      const i = +bt.closest("li").dataset.i, arr = [...prods(cur())], p = arr[i], act = bt.dataset.p;
      try {
        if (act === "edit") { edit = { ...p }; form(); return; }
        if (act === "up" || act === "down") { const j = act === "up" ? i - 1 : i + 1; [arr[i], arr[j]] = [arr[j], arr[i]]; await busy(bt, () => saveList(arr, "Order updated.")); }
        else if (act === "hide") await busy(bt, () => saveList(arr.map((x, k) => k === i ? { ...x, status: x.status === "hidden" ? "active" : "hidden" } : x), p.status === "hidden" ? `${p.title} is visible again.` : `${p.title} is hidden from the website.`));
        else if (act === "del") {
          if (!(await confirmBox({ title: "Delete this product?", ok: "Delete product", danger: true, body: `<p>Delete <b>${esc(p.title)}</b> from ${esc(cur().name)}?</p>` }))) return;
          await busy(bt, () => saveList(arr.filter((_, k) => k !== i), `${p.title} was deleted.`));
        }
        list();
      } catch (err) { fail(err, "Could not save."); }
    };
  };
  const form = () => {
    const p = edit, v = cur();
    d.innerHTML = `<form class="dlg-in" id="vpForm" novalidate><div class="dlg-head"><div><h2>${p._new ? "Add a product" : "Edit product"}</h2><p class="sub">${esc(v.name)}</p></div><button type="button" class="x" data-close aria-label="Close">×</button></div>
      <div class="dlg-body">
        ${imageField("vp_image", "Product photo", p.image, { shape: "square", required: true })}
        ${fld("vp_title", "Product name", `<input id="vp_title" value="${esc(p.title)}" maxlength="60" autocomplete="off" placeholder="Cake box 8×8×5 inch, window lid">`)}
        <div class="two">${fld("vp_type", "Type (optional)", `<input id="vp_type" list="vpTypes" value="${esc(p.type)}" maxlength="30"><datalist id="vpTypes">${["Cake boxes", "Cake boards", "Cupcake boxes", "Dessert jars", "Cookie boxes", "Bags", "Labels and stickers", "Ribbons", "Gift hampers", "Other"].map(c => `<option value="${c}">`).join("")}</datalist>`)}
          ${fld("vp_price", "Price (optional)", `<input id="vp_price" value="${esc(p.price)}" maxlength="40" placeholder="₹18 per piece">`)}</div>
        ${fld("vp_moq", "Minimum order (optional)", `<input id="vp_moq" value="${esc(p.moq)}" maxlength="40" placeholder="50 pieces">`)}
        <div class="two">${fld("vp_sizes", "Sizes available (optional)", `<input id="vp_sizes" value="${esc(p.sizes || "")}" maxlength="160" placeholder="6×6×4, 8×8×5, 10×10×5 inch">`)}
          ${fld("vp_material", "Material (optional)", `<input id="vp_material" value="${esc(p.material || "")}" maxlength="100" placeholder="350 GSM food-grade board">`)}</div>
        ${fld("vp_custom", "Customisation (optional)", `<input id="vp_custom" value="${esc(p.custom || "")}" maxlength="160" placeholder="Logo print from 500 pieces">`)}
        ${fld("vp_description", "Description (optional)", `<textarea id="vp_description" rows="3" maxlength="300">${esc(p.description || "")}</textarea>`, { hint: "Up to 300 characters." })}
        ${fld("vp_status", "Status", `<select id="vp_status"><option value="active"${p.status !== "hidden" ? " selected" : ""}>Active (shown on the website)</option><option value="hidden"${p.status === "hidden" ? " selected" : ""}>Hidden</option></select>`)}
      </div>
      <div class="dlg-foot"><button type="button" class="btn ghost" id="vpBack">Back</button><button type="submit" class="btn gold" id="vpSave">Save product</button></div></form>`;
    $$("[data-close]", d).forEach(x => x.onclick = () => d.close());
    wireImageFields(d);
    $("#vpBack", d).onclick = () => { edit = null; list(); };
    $("#vpForm", d).addEventListener("submit", async e => {
      e.preventDefault();
      const g = k => $("#vp_" + k, d).value.trim();
      const np = { id: p.id, title: g("title"), image: $("#vp_image", d).value, type: g("type"), price: g("price"), moq: g("moq"), description: g("description"), sizes: g("sizes"), material: g("material"), custom: g("custom"), status: $("#vp_status", d).value };
      const errs = validateVendorProduct(np); setErrors(d, Object.fromEntries(Object.entries(errs).map(([k, m]) => ["vp_" + k, m])));
      if (Object.keys(errs).length) return;
      const arr = prods(cur());
      if (p._new && arr.length >= VENDOR_PRODUCT_LIMIT) { toast(`The limit of ${VENDOR_PRODUCT_LIMIT} products has been reached.`, "err"); return; }
      const next = p._new ? [...arr, np] : arr.map(x => x.id === np.id ? np : x);
      await busy($("#vpSave", d), async () => { try { await saveList(next, `${np.title} saved.`); edit = null; list(); } catch (err) { fail(err, "Could not save."); } }, "Saving…");
    });
  };
  const hash0 = location.hash; d.addEventListener("close", () => { if (done && location.hash === hash0) done(); }, { once: true });
  list(); d.showModal();
}
