/* Baker's Bridge admin - bakers list, baker editor, product manager, image upload, publishing. */
import { CLOUDINARY } from "./config.js";
import { S, $, $$, store, toast, fail, busy, confirmBox, fld, setErrors } from "./ui.js";
import {
  esc, slugify, tidyCity, fmtDate, fmtDateTime, isImageRef, emptyBaker, validateBaker, validateProduct,
  buildSnapshot, snapshotDocument, friendly, PLAN_LIMIT, PLAN_NAME, VERIF_NAME
} from "./lib.js";

/* ---------- records ---------- */
export function normalize(raw) {
  const e = emptyBaker();
  return {
    ...e, ...raw,
    verification: { ...e.verification, ...(raw.verification || {}) },
    specs: Array.isArray(raw.specs) ? raw.specs : [],
    products: Array.isArray(raw.products) ? raw.products : []
  };
}
const strip = rec => { const { id, ...rest } = rec; return rest; };
const byId = id => S.bakers.find(b => b.id === id);
const initial = b => esc((String(b.name || "B").trim().charAt(0) || "B").toUpperCase());
const imgSrc = u => String(u || "").replace(/ /g, "%20");

/* ---------- publishing (the public copy of published bakers) ---------- */
export async function publish() {
  const doc = snapshotDocument(buildSnapshot(S.bakers));
  await S.be.setSnapshot(doc);
  S.snap = { generatedAt: doc.generatedAt, count: doc.count, size: doc.json.length };
  return doc.count;
}
export async function publishNow(btn) {
  await busy(btn, async () => {
    try { const n = await publish(); toast(`Done. The website now shows ${n} baker${n === 1 ? "" : "s"}.`); } catch (e) { fail(e, "Could not publish."); }
  }, "Publishing…");
}

/* Saves one baker, then refreshes the public copy. Returns true if the baker was saved. */
export async function saveBaker(id, data, okMsg) {
  // The round trip removes any "undefined" values, which Firestore refuses to store.
  const doc = JSON.parse(JSON.stringify(strip({ ...data, updatedAt: Date.now() })));
  await S.be.setBaker(id, doc);
  const rec = normalize({ id, ...doc });
  const i = S.bakers.findIndex(b => b.id === id);
  if (i >= 0) S.bakers[i] = rec; else S.bakers.push(rec);
  try {
    const n = await publish();
    toast(`${okMsg} The website shows ${n} baker${n === 1 ? "" : "s"}.`);
  } catch (e) {
    console.error(e);
    toast(`${okMsg} But the website copy was not updated (${friendly(e)}). Press “Publish to website”.`, "warn", 12000);
  }
  return true;
}

/* ---------- image upload (Cloudinary, unsigned) ---------- */
export const uploadReady = () => !!(CLOUDINARY.cloudName && CLOUDINARY.uploadPreset);

async function shrink(file, max = 1200) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  c.getContext("2d").drawImage(bmp, 0, 0, w, h);
  const blob = await new Promise(r => c.toBlob(r, "image/webp", 0.82));
  return blob || await new Promise(r => c.toBlob(r, "image/jpeg", 0.85));
}
export async function uploadImage(file) {
  if (!uploadReady()) throw new Error("UPLOAD_NOT_READY");
  if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) throw new Error("NOT_IMAGE");
  if (file.size > 20 * 1024 * 1024) throw new Error("TOO_BIG");
  const blob = await shrink(file);
  const fd = new FormData();
  fd.append("file", blob, "upload." + (blob.type === "image/webp" ? "webp" : "jpg"));
  fd.append("upload_preset", CLOUDINARY.uploadPreset);
  if (CLOUDINARY.folder) fd.append("folder", CLOUDINARY.folder);
  const r = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(CLOUDINARY.cloudName)}/image/upload`, { method: "POST", body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.secure_url) throw new Error("UPLOAD_FAILED:" + ((j.error && j.error.message) || r.status));
  return j.secure_url;
}
const uploadMsg = e => {
  const m = String(e && e.message || e);
  if (m === "UPLOAD_NOT_READY") return "Image upload is not set up yet. Add the Cloudinary cloud name and upload preset in config.js, or paste an image link instead.";
  if (m === "NOT_IMAGE") return "Please choose a PNG, JPG or WebP picture.";
  if (m === "TOO_BIG") return "That picture is larger than 20 MB. Please choose a smaller one.";
  if (m.startsWith("UPLOAD_FAILED")) return "The upload did not work (" + m.slice(14) + "). Check the Cloudinary cloud name and upload preset.";
  return friendly(e);
};

/* An image field: preview, upload button, remove, and "paste a link". The value lives in a hidden input. */
function imageField(id, label, value, { shape = "square", required = false } = {}) {
  return `<div class="fld imgw" data-img="${id}">
    <label>${label}${required ? "" : " <span class=\"opt\">(optional)</span>"}</label>
    <div class="imgrow">
      <div class="imgprev ${shape}" aria-hidden="true">${value && isImageRef(value) ? `<img src="${esc(imgSrc(value))}" alt="">` : "<span>No image</span>"}</div>
      <div class="imgbtns">
        <input type="file" accept="image/png,image/jpeg,image/webp" class="imgfile" hidden>
        <button type="button" class="btn ghost sm imgpick">${value ? "Replace image" : "Upload image"}</button>
        <button type="button" class="btn ghost sm imgrm"${value ? "" : " hidden"}>Remove</button>
        <button type="button" class="linkbtn imglink">Paste an image link instead</button>
        <div class="imglinkbox" hidden><input type="url" class="imglinkin" placeholder="https://…" aria-label="Image link"><button type="button" class="btn ghost sm imglinkok">Use link</button></div>
        <p class="hint imgstate" role="status"></p>
      </div>
    </div>
    <input type="hidden" id="${id}" value="${esc(value || "")}">
    <p class="ferr" id="e_${id}" role="alert"></p>
  </div>`;
}
function wireImageFields(root) {
  $$(".imgw", root).forEach(w => {
    const hid = $("input[type=hidden]", w), prev = $(".imgprev", w), st = $(".imgstate", w), pick = $(".imgpick", w), rm = $(".imgrm", w), file = $(".imgfile", w);
    const show = v => {
      hid.value = v || "";
      prev.innerHTML = v && isImageRef(v) ? `<img src="${esc(imgSrc(v))}" alt="">` : "<span>No image</span>";
      pick.textContent = v ? "Replace image" : "Upload image"; rm.hidden = !v;
    };
    pick.onclick = () => { if (!uploadReady()) { st.textContent = uploadMsg(new Error("UPLOAD_NOT_READY")); return; } file.click(); };
    file.onchange = async () => {
      const f = file.files[0]; if (!f) return;
      st.textContent = "Uploading…"; pick.disabled = true;
      try { show(await uploadImage(f)); st.textContent = "Uploaded."; } catch (e) { console.error(e); st.textContent = uploadMsg(e); }
      pick.disabled = false; file.value = "";
    };
    rm.onclick = () => { show(""); st.textContent = ""; };
    $(".imglink", w).onclick = () => { $(".imglinkbox", w).hidden = false; $(".imglinkin", w).focus(); };
    $(".imglinkok", w).onclick = () => {
      const v = $(".imglinkin", w).value.trim();
      if (!/^https:\/\/[^\s<>"]+$/.test(v)) { st.textContent = "The link must start with https://"; return; }
      show(v); st.textContent = "Link added."; $(".imglinkbox", w).hidden = true;
    };
  });
}

/* ---------- chips ---------- */
const chip = (cls, text) => `<span class="chip ${cls}">${esc(text)}</span>`;
const verChip = b => chip({ verified: "ok", pending: "warn", rejected: "bad" }[b.verification.status] || "", VERIF_NAME[b.verification.status] || "Pending");
const availChip = b => b.available ? chip("ok", "Available") : chip("bad", "Unavailable");
const planChip = b => chip(b.plan === "basic_growth" ? "gold" : "", b.plan === "basic_growth" ? "Basic Growth" : "Free");
const liveChip = b => b.published && b.consent ? chip("ok", "On website") : chip("", b.published && !b.consent ? "Needs consent" : "Not on website");
const logoEl = (b, cls = "") => `<span class="lg ${cls}${b.logo ? "" : " mono"}">${b.logo && isImageRef(b.logo) ? `<img src="${esc(imgSrc(b.logo))}" alt="" loading="lazy" data-fb="${initial(b)}">` : initial(b)}</span>`;

document.addEventListener("error", e => {
  const t = e.target; if (t && t.tagName === "IMG" && t.dataset && t.dataset.fb) { t.parentNode.classList.add("mono"); t.replaceWith(document.createTextNode(t.dataset.fb)); }
}, true);

/* ---------- bakers page ---------- */
function filtered() {
  const f = S.f, q = f.q.trim().toLowerCase();
  return S.bakers.filter(b =>
    (!q || [b.name, b.city, b.area, b.phone, b.whatsapp].join(" ").toLowerCase().includes(q)) &&
    (!f.city || tidyCity(b.city) === f.city) &&
    (!f.ver || b.verification.status === f.ver) &&
    (!f.plan || b.plan === f.plan) &&
    (!f.avail || String(b.available) === f.avail) &&
    (!f.pub || (f.pub === "live" ? (b.published && b.consent) : !(b.published && b.consent)))
  ).sort((a, b) => String(a.name).localeCompare(String(b.name), "en", { sensitivity: "base" }));
}
const cityOptions = () => [...new Set(S.bakers.map(b => tidyCity(b.city)).filter(Boolean))].sort();

function cardHtml(b) {
  const cnt = `${b.products.length}/${b.productLimit}`;
  return `<article class="bcard cs" data-id="${esc(b.id)}">
    <div class="bc-top">${logoEl(b)}<div class="bc-name"><h3>${esc(b.name)}</h3><p>${esc([b.area, tidyCity(b.city)].filter(Boolean).join(", "))}</p></div></div>
    <div class="chips">${verChip(b)}${availChip(b)}${planChip(b)}${liveChip(b)}</div>
    <div class="bc-actions">
      <button type="button" class="btn ghost sm" data-act="edit">Edit</button>
      <button type="button" class="btn ghost sm" data-act="products">Products ${cnt}</button>
      <button type="button" class="btn ghost sm" data-act="toggle" aria-pressed="${b.available}">${b.available ? "Set unavailable" : "Set available"}</button>
      ${b.verification.status !== "verified" ? `<button type="button" class="btn ghost sm" data-act="verify">Approve verification</button>` : ""}
      <button type="button" class="btn ghost sm danger-t" data-act="delete">Delete</button>
    </div></article>`;
}
function rowHtml(b) {
  return `<tr data-id="${esc(b.id)}">
    <td><div class="tname">${logoEl(b, "sm")}<span>${esc(b.name)}</span></div></td>
    <td>${esc(tidyCity(b.city))}</td>
    <td>${esc(b.phone || b.whatsapp || "—")}</td>
    <td>${verChip(b)}</td><td>${availChip(b)}</td><td>${planChip(b)}</td>
    <td>${esc(fmtDate(b.createdAt) || "—")}</td>
    <td class="tact">
      <button type="button" class="btn ghost sm" data-act="edit">Edit</button>
      <button type="button" class="btn ghost sm" data-act="products">Products ${b.products.length}/${b.productLimit}</button>
      <button type="button" class="btn ghost sm" data-act="toggle">${b.available ? "Set unavailable" : "Set available"}</button>
      ${b.verification.status !== "verified" ? `<button type="button" class="btn ghost sm" data-act="verify">Approve</button>` : ""}
      <button type="button" class="btn ghost sm danger-t" data-act="delete">Delete</button>
    </td></tr>`;
}

export function bakersPage(el) {
  const sel = (id, label, opts, val) => `<label class="sr" for="${id}">${label}</label><select id="${id}"><option value="">${label}</option>${opts.map(([v, t]) => `<option value="${esc(v)}"${v === val ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
  el.innerHTML = `
    <div class="page-head"><div><h1>Bakers</h1><p class="sub">Add and manage the home bakers shown on the website.</p></div>
      <div class="actions"><button type="button" class="btn ghost" id="bkPublish">Publish to website</button><button type="button" class="btn gold" id="bkAdd">+ Add baker</button></div></div>
    <div class="toolbar cs">
      <label class="sr" for="bkQ">Search bakers</label><input id="bkQ" type="search" placeholder="Search by name, city or number" value="${esc(S.f.q)}">
      ${sel("bkCity", "All cities", cityOptions().map(c => [c, c]), S.f.city)}
      ${sel("bkVer", "All verification", Object.entries(VERIF_NAME), S.f.ver)}
      ${sel("bkPlan", "All plans", [["free", "Free"], ["basic_growth", "Basic Growth"]], S.f.plan)}
      ${sel("bkAvail", "Any availability", [["true", "Available"], ["false", "Unavailable"]], S.f.avail)}
      ${sel("bkPub", "Website: all", [["live", "On the website"], ["off", "Not on the website"]], S.f.pub)}
      <div class="seg" role="group" aria-label="View"><button type="button" id="vCards" aria-pressed="${S.view === "cards"}">Cards</button><button type="button" id="vTable" aria-pressed="${S.view === "table"}">Table</button></div>
    </div>
    <div id="bkResults"></div>`;
  const draw = () => {
    const list = filtered(), box = $("#bkResults", el);
    if (!S.bakers.length) { box.innerHTML = `<div class="empty cs"><h3>No bakers yet</h3><p>Add your first baker, or import the ones from the old admin page.</p><div class="actions"><button type="button" class="btn gold" data-go="add">+ Add baker</button><a class="btn ghost" href="#/import">Import from old admin</a></div></div>`; return; }
    if (!list.length) { box.innerHTML = `<div class="empty cs"><h3>No bakers match</h3><p>Try a different search or clear a filter.</p></div>`; return; }
    box.innerHTML = `<p class="count" aria-live="polite">${list.length} of ${S.bakers.length} baker${S.bakers.length === 1 ? "" : "s"}</p>` + (S.view === "cards"
      ? `<div class="bgrid">${list.map(cardHtml).join("")}</div>`
      : `<div class="tablewrap cs"><table class="tbl"><thead><tr><th>Baker</th><th>City</th><th>Contact</th><th>Verification</th><th>Availability</th><th>Plan</th><th>Registered</th><th>Actions</th></tr></thead><tbody>${list.map(rowHtml).join("")}</tbody></table></div>`);
  };
  draw();
  const bind = (id, key) => { $("#" + id, el).addEventListener(key === "q" ? "input" : "change", e => { S.f[key] = e.target.value; draw(); }); };
  bind("bkQ", "q"); bind("bkCity", "city"); bind("bkVer", "ver"); bind("bkPlan", "plan"); bind("bkAvail", "avail"); bind("bkPub", "pub");
  $("#vCards", el).onclick = () => { S.view = "cards"; store.set("bb.view", "cards"); bakersPage(el); };
  $("#vTable", el).onclick = () => { S.view = "table"; store.set("bb.view", "table"); bakersPage(el); };
  $("#bkAdd", el).onclick = () => openEditor(null, () => bakersPage(el));
  $("#bkPublish", el).onclick = e => publishNow(e.currentTarget);
  el.onclick = async e => {
    const goAdd = e.target.closest("[data-go=add]"); if (goAdd) { openEditor(null, () => bakersPage(el)); return; }
    const btn = e.target.closest("[data-act]"); if (!btn) return;
    const id = btn.closest("[data-id]").dataset.id, b = byId(id); if (!b) return;
    const again = () => bakersPage(el);
    if (btn.dataset.act === "edit") openEditor(id, again);
    else if (btn.dataset.act === "products") openProducts(id, again);
    else if (btn.dataset.act === "toggle") await busy(btn, async () => { try { await saveBaker(id, { ...b, available: !b.available }, `${b.name} is now ${b.available ? "unavailable" : "available"}.`); again(); } catch (err) { fail(err, "Could not save."); } });
    else if (btn.dataset.act === "verify") {
      const ok = await confirmBox({ title: "Approve verification?", ok: "Approve", body: `<p>This gives <b>${esc(b.name)}</b> the “Verified by Baker’s Bridge” badge on the website.</p><p>Only approve after you have checked their FSSAI certificate and menu card.</p>` });
      if (ok) await busy(btn, async () => { try { await saveBaker(id, { ...b, verification: { ...b.verification, status: "verified", updatedAt: Date.now(), by: S.user.uid } }, `${b.name} is now verified.`); again(); } catch (err) { fail(err, "Could not save."); } });
    } else if (btn.dataset.act === "delete") {
      const ok = await confirmBox({ title: "Delete this baker?", ok: "Delete baker", danger: true, body: `<p>You are about to delete <b>${esc(b.name)}</b> (${esc(tidyCity(b.city))}) and all of their products from Firebase.</p><p>This cannot be undone. To hide a baker without deleting, switch off “Show on website” in Edit.</p>` });
      if (ok) await busy(btn, async () => {
        try {
          await S.be.deleteBaker(id); S.bakers = S.bakers.filter(x => x.id !== id);
          try { const n = await publish(); toast(`${b.name} was deleted. The website shows ${n} baker${n === 1 ? "" : "s"}.`); } catch (pe) { toast(`${b.name} was deleted, but the website copy was not updated. Press “Publish to website”.`, "warn", 12000); }
          again();
        } catch (err) { fail(err, "Could not delete."); }
      });
    }
  };
}

/* ---------- baker editor ---------- */
export function openEditor(id, done) {
  if (id && !byId(id)) return;
  const isNew = !id, rec = isNew ? normalize({}) : normalize(byId(id));
  const d = $("#dlg"); let specs = [...rec.specs];
  const v = rec.verification;
  const cities = [...new Set(["Chennai", ...cityOptions()])];
  const sec = (t, inner) => `<fieldset class="sec"><legend>${t}</legend>${inner}</fieldset>`;
  const inp = (id, label, val, extra = "", hint = "", cls = "") => fld("f_" + id, label, `<input id="f_${id}" value="${esc(val)}" ${extra}>`, { hint, cls });
  d.innerHTML = `<form class="dlg-in" id="bkForm" novalidate>
    <div class="dlg-head"><h2>${isNew ? "Add a baker" : "Edit " + esc(rec.name)}</h2><button type="button" class="x" data-close aria-label="Close">×</button></div>
    <div class="dlg-body">
    ${sec("1. Brand", `${inp("name", "Bakery / brand name", rec.name, 'maxlength="80" autocomplete="off"')}
      ${imageField("f_logo", "Bakery logo (the only image on the baker card)", rec.logo, { shape: "circle" })}
      ${inp("logoAlt", "Describe the logo (for screen readers)", rec.logoAlt, 'maxlength="100"', "", "")}`)}
    ${sec("2. Details", `<div class="two">${fld("f_city", "City", `<input id="f_city" list="cityList" value="${esc(rec.city)}" maxlength="60"><datalist id="cityList">${cities.map(c => `<option value="${esc(c)}">`).join("")}</datalist>`)}
      ${inp("area", "Location / service area", rec.area, 'maxlength="80"')}</div>
      <div class="two">${inp("phone", "Contact number (for Call)", rec.phone, 'inputmode="tel" maxlength="15"', "Digits only, for example 9876543210")}
      ${inp("whatsapp", "WhatsApp number", rec.whatsapp, 'inputmode="tel" maxlength="15"', "Used for the WhatsApp Enquiry button")}</div>
      ${fld("f_specs", "Specialities", `<div class="chipbox" id="specBox"></div><input id="f_specs" placeholder="Type a speciality and press Enter" maxlength="40" autocomplete="off">`, { hint: "Add 1 to 6. They appear as tags on the profile." })}
      <div class="two"><fieldset class="checks"><legend>Pickup and delivery</legend>
        <label class="ck"><input type="checkbox" id="f_pickup"${rec.pickup ? " checked" : ""}> Pickup available</label>
        <label class="ck"><input type="checkbox" id="f_delivery"${rec.delivery ? " checked" : ""}> Delivery available</label></fieldset>
      ${inp("lead", "Lead time (for example 2 days)", rec.lead, 'maxlength="30"')}</div>
      <div class="two">${inp("insta", "Instagram handle (without the @)", rec.insta, 'maxlength="31" autocomplete="off"')}
      ${inp("website", "Website link (optional)", rec.website, 'type="url" placeholder="https://" maxlength="200"')}</div>`)}
    ${sec("3. Description", `${inp("aboutTitle", "Heading for the description (optional)", rec.aboutTitle, 'maxlength="50" placeholder="About our business"', "Shown above the description. Leave empty to show About.")}
      ${fld("f_about", "One-line description", `<textarea id="f_about" rows="2" maxlength="200">${esc(rec.about)}</textarea>`, { hint: "Up to 200 characters. Shown on the profile." })}
      ${fld("f_aboutFull", "Full business description (optional)", `<textarea id="f_aboutFull" rows="5" maxlength="1500">${esc(rec.aboutFull)}</textarea>`, { hint: "Up to 1500 characters. Visitors see it when they press Show more." })}`)}
    ${sec("4. Status and business", `
      <div class="switches">
        <label class="ck"><input type="checkbox" id="f_available"${rec.available ? " checked" : ""}> <b>Available</b> (accepting orders). Switch off to show “Currently unavailable”.</label>
        <label class="ck"><input type="checkbox" id="f_consent"${rec.consent ? " checked" : ""}> The baker has agreed in writing (WhatsApp is fine) to be listed on this website, including showing their logo, product photos, prices and contact number publicly</label>
        <p class="ferr" id="e_f_consent" role="alert"></p>
        <label class="ck"><input type="checkbox" id="f_published"${rec.published ? " checked" : ""}> <b>Show on the website</b> (needs the consent box above)</label>
      </div>
      <div class="two">${fld("f_vstatus", "Verification", `<select id="f_vstatus">${Object.entries(VERIF_NAME).map(([k, t]) => `<option value="${k}"${v.status === k ? " selected" : ""}>${t}</option>`).join("")}</select>`, { hint: "Approve only after you have checked the FSSAI certificate and menu card yourself. Only Verified shows the badge." })}
      ${inp("vnote", "Verification note (private)", v.note || "", 'maxlength="200"')}</div>
      <div class="two">${fld("f_plan", "Plan", `<select id="f_plan">${Object.entries(PLAN_NAME).map(([k, t]) => `<option value="${k}"${rec.plan === k ? " selected" : ""}>${t}</option>`).join("")}</select>`, { hint: "Free allows 5 products, Basic Growth allows 25." })}
      ${inp("productLimit", "Product limit", rec.productLimit, 'type="number" min="0" max="100" step="1"', "Set automatically from the plan. Change only if you agreed something different.")}</div>
      ${inp("priority", "Priority placement (0 to 100)", rec.priority, 'type="number" min="0" max="100" step="1"', "Higher numbers show first on the website. Then Basic Growth, then A to Z.")}`)}
    ${isNew ? "" : `<p class="idnote">Web address ID: <code>${esc(rec.id)}</code> (cannot be changed). Registered ${esc(fmtDate(rec.createdAt) || "—")}.</p>`}
    </div>
    <div class="dlg-foot"><button type="button" class="btn ghost" data-close>Cancel</button><button type="submit" class="btn gold" id="bkSave">Save baker</button></div></form>`;
  const form = $("#bkForm", d);
  const drawSpecs = () => { $("#specBox", d).innerHTML = specs.map((s, i) => `<span class="tag">${esc(s)}<button type="button" data-rm="${i}" aria-label="Remove ${esc(s)}">×</button></span>`).join(""); };
  drawSpecs();
  const addSpec = () => { const i = $("#f_specs", d), t = i.value.replace(/,/g, " ").trim(); if (!t) return; if (specs.length >= 6) { setErrors(d, { f_specs: "You can add at most 6 specialities." }); return; } if (!specs.some(s => s.toLowerCase() === t.toLowerCase())) specs.push(t.slice(0, 40)); i.value = ""; drawSpecs(); };
  $("#f_specs", d).addEventListener("keydown", e => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addSpec(); } });
  $("#specBox", d).addEventListener("click", e => { const b = e.target.closest("[data-rm]"); if (b) { specs.splice(+b.dataset.rm, 1); drawSpecs(); } });
  $("#f_plan", d).addEventListener("change", e => { $("#f_productLimit", d).value = PLAN_LIMIT[e.target.value]; });
  wireImageFields(d);
  $$("[data-close]", d).forEach(b => b.onclick = () => d.close());
  form.addEventListener("submit", async e => {
    e.preventDefault(); addSpec();
    const g = k => $("#f_" + k, d).value.trim(), c = k => $("#f_" + k, d).checked;
    const next = {
      ...rec,
      name: g("name"), logo: $("#f_logo", d).value, logoAlt: g("logoAlt"), city: g("city"), area: g("area"),
      phone: g("phone"), whatsapp: g("whatsapp"), specs: [...specs], pickup: c("pickup"), delivery: c("delivery"),
      lead: g("lead"), insta: g("insta").replace(/^@/, ""), website: g("website"),
      aboutTitle: g("aboutTitle"), about: g("about"), aboutFull: g("aboutFull"),
      available: c("available"), consent: c("consent"), published: c("published"),
      verification: { ...rec.verification, status: $("#f_vstatus", d).value, note: g("vnote") },
      plan: $("#f_plan", d).value, productLimit: Number(g("productLimit")), priority: Number(g("priority"))
    };
    if (next.verification.status !== rec.verification.status) { next.verification.updatedAt = Date.now(); next.verification.by = S.user.uid; }
    const errs = validateBaker(next); setErrors(d, Object.fromEntries(Object.entries(errs).map(([k, m]) => ["f_" + k, m])));
    if (Object.keys(errs).length) return;
    let bid = rec.id;
    if (isNew) { const base = slugify(next.name) || "baker"; bid = base; let n = 2; while (byId(bid)) bid = base + "-" + n++; next.createdAt = Date.now(); }
    await busy($("#bkSave", d), async () => {
      try { await saveBaker(bid, next, `${next.name} saved.`); d.close(); if (done) done(); } catch (err) { fail(err, "Could not save."); }
    }, "Saving…");
  });
  d.showModal();
}

/* ---------- product manager ---------- */
const newPid = () => "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export function openProducts(id, done) {
  const d = $("#dlg"); const b0 = byId(id); if (!b0) return;
  let edit = null; // null = list, {…} = form
  const cur = () => byId(id);
  const save = async (products, msg) => { const b = cur(); await saveBaker(id, { ...b, products }, msg); };
  const list = () => {
    const b = cur(), full = b.products.length >= b.productLimit;
    d.innerHTML = `<div class="dlg-in"><div class="dlg-head"><div><h2>Products: ${esc(b.name)}</h2><p class="sub">${b.products.length} of ${b.productLimit} used (${esc(PLAN_NAME[b.plan] || b.plan)})</p></div><button type="button" class="x" data-close aria-label="Close">×</button></div>
      <div class="dlg-body">
      ${full ? `<p class="note warn">This baker has reached the product limit. To add more, change the plan or the limit in Edit baker.</p>` : ""}
      ${b.products.length ? `<ul class="plist">${b.products.map((p, i) => `<li data-i="${i}">
        <span class="pth">${p.image && isImageRef(p.image) ? `<img src="${esc(imgSrc(p.image))}" alt="" loading="lazy">` : ""}</span>
        <div class="pinfo"><b>${esc(p.title)}</b><span>${esc([p.category, p.price].filter(Boolean).join(" · "))}${p.status === "hidden" ? " · Hidden" : ""}</span></div>
        <div class="pact"><button type="button" class="btn ghost sm" data-p="up" aria-label="Move up"${i === 0 ? " disabled" : ""}>↑</button><button type="button" class="btn ghost sm" data-p="down" aria-label="Move down"${i === b.products.length - 1 ? " disabled" : ""}>↓</button>
        <button type="button" class="btn ghost sm" data-p="edit">Edit</button><button type="button" class="btn ghost sm" data-p="hide">${p.status === "hidden" ? "Show" : "Hide"}</button><button type="button" class="btn ghost sm danger-t" data-p="del">Delete</button></div></li>`).join("")}</ul>` : `<p class="note">No products yet. Add the first one.</p>`}
      </div>
      <div class="dlg-foot"><button type="button" class="btn ghost" data-close>Close</button><button type="button" class="btn gold" id="pAdd"${full ? " disabled" : ""}>+ Add product</button></div></div>`;
    $$("[data-close]", d).forEach(x => x.onclick = () => d.close());
    $("#pAdd", d).onclick = () => { edit = { id: newPid(), title: "", description: "", price: "", category: "", status: "active", image: "", _new: true }; form(); };
    $(".plist", d) && ($(".plist", d).onclick = async e => {
      const bt = e.target.closest("[data-p]"); if (!bt) return;
      const i = +bt.closest("li").dataset.i, b = cur(), arr = [...b.products], p = arr[i], act = bt.dataset.p;
      try {
        if (act === "edit") { edit = { ...p }; form(); return; }
        if (act === "up" || act === "down") { const j = act === "up" ? i - 1 : i + 1; [arr[i], arr[j]] = [arr[j], arr[i]]; await busy(bt, () => save(arr, "Order updated.")); }
        else if (act === "hide") await busy(bt, () => save(arr.map((x, k) => k === i ? { ...x, status: x.status === "hidden" ? "active" : "hidden" } : x), p.status === "hidden" ? `${p.title} is visible again.` : `${p.title} is hidden from the website.`));
        else if (act === "del") {
          const ok = await confirmBox({ title: "Delete this product?", ok: "Delete product", danger: true, body: `<p>Delete <b>${esc(p.title)}</b> from ${esc(b.name)}?</p>` });
          if (!ok) return; await busy(bt, () => save(arr.filter((_, k) => k !== i), `${p.title} was deleted.`));
        }
        list();
      } catch (err) { fail(err, "Could not save."); }
    });
  };
  const form = () => {
    const p = edit, b = cur();
    d.innerHTML = `<form class="dlg-in" id="pForm" novalidate><div class="dlg-head"><div><h2>${p._new ? "Add a product" : "Edit product"}</h2><p class="sub">${esc(b.name)}</p></div><button type="button" class="x" data-close aria-label="Close">×</button></div>
      <div class="dlg-body">
        ${imageField("p_image", "Product image (click to replace)", p.image, { shape: "square", required: true })}
        ${fld("p_title", "Product title (for example Red Velvet Cake)", `<input id="p_title" value="${esc(p.title)}" maxlength="60" autocomplete="off">`)}
        <div class="two">${fld("p_price", "Price (optional)", `<input id="p_price" value="${esc(p.price)}" maxlength="40" placeholder="₹850 per kg or from ₹450">`)}
        ${fld("p_category", "Category (optional)", `<input id="p_category" list="catList" value="${esc(p.category)}" maxlength="30"><datalist id="catList">${["Cakes", "Cupcakes", "Cookies", "Breads", "Desserts", "Chocolates", "Other"].map(c => `<option value="${c}">`).join("")}</datalist>`)}</div>
        ${fld("p_description", "Short description (optional)", `<input id="p_description" value="${esc(p.description)}" maxlength="120">`, { hint: "Up to 120 characters." })}
        ${fld("p_status", "Status", `<select id="p_status"><option value="active"${p.status !== "hidden" ? " selected" : ""}>Active (shown on the website)</option><option value="hidden"${p.status === "hidden" ? " selected" : ""}>Hidden</option></select>`)}
      </div>
      <div class="dlg-foot"><button type="button" class="btn ghost" id="pBack">Back</button><button type="submit" class="btn gold" id="pSave">Save product</button></div></form>`;
    $$("[data-close]", d).forEach(x => x.onclick = () => d.close());
    wireImageFields(d);
    $("#pBack", d).onclick = () => { edit = null; list(); };
    $("#pForm", d).addEventListener("submit", async e => {
      e.preventDefault();
      const g = k => $("#p_" + k, d).value.trim();
      const np = { id: p.id, title: g("title"), image: $("#p_image", d).value, price: g("price"), category: g("category"), description: g("description"), status: $("#p_status", d).value };
      const errs = validateProduct(np); setErrors(d, Object.fromEntries(Object.entries(errs).map(([k, m]) => ["p_" + k, m])));
      if (Object.keys(errs).length) return;
      const b2 = cur();
      if (p._new && b2.products.length >= b2.productLimit) { toast(`The product limit (${b2.productLimit}) has been reached.`, "err"); return; }
      const arr = p._new ? [...b2.products, np] : b2.products.map(x => x.id === np.id ? np : x);
      await busy($("#pSave", d), async () => { try { await save(arr, `${np.title} saved.`); edit = null; list(); } catch (err) { fail(err, "Could not save."); } }, "Saving…");
    });
  };
  d.addEventListener("close", () => { if (done) done(); }, { once: true });
  list(); d.showModal();
}

/* ---------- products page (all products from every baker) ---------- */
export function productsPage(el) {
  const rows = S.bakers.flatMap(b => b.products.map((p, i) => ({ b, p, i })));
  const f = { q: "", baker: "", st: "" };
  el.innerHTML = `<div class="page-head"><div><h1>Products</h1><p class="sub">Every product from every baker. To add or change one, open that baker’s products.</p></div></div>
    <div class="toolbar cs"><label class="sr" for="pQ">Search products</label><input id="pQ" type="search" placeholder="Search by product or baker">
      <label class="sr" for="pB">Baker</label><select id="pB"><option value="">All bakers</option>${S.bakers.map(b => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join("")}</select>
      <label class="sr" for="pS">Status</label><select id="pS"><option value="">Any status</option><option value="active">Active</option><option value="hidden">Hidden</option></select></div>
    <div id="pRes"></div>`;
  const draw = () => {
    const q = f.q.toLowerCase();
    const l = rows.filter(r => (!q || (r.p.title + " " + r.b.name).toLowerCase().includes(q)) && (!f.baker || r.b.id === f.baker) && (!f.st || (r.p.status === "hidden" ? "hidden" : "active") === f.st));
    $("#pRes", el).innerHTML = !rows.length ? `<div class="empty cs"><h3>No products yet</h3><p>Open a baker and choose Products to add the first one.</p></div>`
      : !l.length ? `<div class="empty cs"><h3>No products match</h3></div>`
      : `<div class="tablewrap cs"><table class="tbl"><thead><tr><th>Product</th><th>Baker</th><th>Category</th><th>Price</th><th>Status</th><th></th></tr></thead><tbody>${l.map(r => `<tr data-id="${esc(r.b.id)}"><td><div class="tname"><span class="pth sm">${r.p.image && isImageRef(r.p.image) ? `<img src="${esc(imgSrc(r.p.image))}" alt="" loading="lazy">` : ""}</span><span>${esc(r.p.title)}</span></div></td><td>${esc(r.b.name)}</td><td>${esc(r.p.category || "—")}</td><td>${esc(r.p.price || "—")}</td><td>${chip(r.p.status === "hidden" ? "" : "ok", r.p.status === "hidden" ? "Hidden" : "Active")}</td><td class="tact"><button type="button" class="btn ghost sm" data-act="products">Manage</button></td></tr>`).join("")}</tbody></table></div>`;
  };
  draw();
  $("#pQ", el).oninput = e => { f.q = e.target.value; draw(); };
  $("#pB", el).onchange = e => { f.baker = e.target.value; draw(); };
  $("#pS", el).onchange = e => { f.st = e.target.value; draw(); };
  el.onclick = e => { const bt = e.target.closest("[data-act=products]"); if (bt) openProducts(bt.closest("[data-id]").dataset.id, () => productsPage(el)); };
}
