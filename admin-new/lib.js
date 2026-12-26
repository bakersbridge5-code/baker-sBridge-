/* Baker's Bridge admin - pure helpers (no Firebase, no DOM), so they can be tested on their own. */

export const PLAN_LIMIT = { free: 5, basic_growth: 25 };   // Free is a hard cap of 5; Basic Growth starts at 25 and the owner can set any number from 6 to 100
export const FREE_MAX = 5;
export const BASIC_MIN = 6;
export const PLAN_PRICE = 599;                            // Basic Growth, rupees per month (shown as information only: nothing is charged automatically)
export const DUE_DAYS = 7;                                // "renewal due" window
export const SLOT_DEFAULT = 6;                            // default number of live bakers per city
export const PLAN_NAME = { free: "Free (Standard listing)", basic_growth: "Basic Growth (₹599/month)" };
export const VERIF_NAME = { pending: "Pending", verified: "Verified", rejected: "Rejected" };
export const SNAPSHOT_MAX_CHARS = 900000; // Firestore documents are limited to 1 MiB

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const slugify = s => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

export const tidyCity = s => String(s || "").trim().replace(/\s+/g, " ").toLowerCase().replace(/(^|[\s-])([a-z])/g, (m, a, b) => a + b.toUpperCase());

export const modeOf = (pickup, delivery) => pickup && delivery ? "Pickup and delivery" : pickup ? "Pickup only" : delivery ? "Delivery only" : "";

/* the first other record that uses the same phone or WhatsApp number (compared on the last 10 digits), or undefined */
export function samePhone(list, id, f) {
  const nums = r => [r.phone, r.whatsapp].map(x => digits(x).slice(-10)).filter(x => x.length === 10), mine = nums(f);
  return list.find(r => r.id !== id && nums(r).some(x => mine.includes(x)));
}
export const digits = s => String(s ?? "").replace(/\D/g, "");

export function fmtDate(ms) {
  if (!ms) return "";
  try { return new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }); } catch (e) { return ""; }
}
export function fmtDateTime(ms) {
  if (!ms) return "";
  try { return new Date(ms).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }); } catch (e) { return ""; }
}

/* An image may be a path on this site (/images/...) or an https link (Cloudinary or similar). */
export const isImageRef = u => typeof u === "string" && /^(\/images\/|https:\/\/)[^\x00-\x1f\\<>"]+$/.test(u.trim());

export const emptyVerification = () => ({ status: "pending", note: "", updatedAt: 0, fssai: false, menu: false, other: "", driveLink: "" });
export const emptySub = () => ({ status: "none", startDate: "", expiryDate: "", amount: 0, history: [] });

export function emptyBaker() {
  return {
    name: "", logo: "", logoAlt: "", city: "", area: "", phone: "", whatsapp: "",
    aboutTitle: "", about: "", aboutFull: "", specs: [], pickup: true, delivery: false, lead: "", insta: "", website: "",
    available: true, published: false, consent: false,
    verification: emptyVerification(), subscription: emptySub(),
    plan: "free", productLimit: PLAN_LIMIT.free, priority: 0, products: [],
    createdAt: 0, updatedAt: 0
  };
}

/* Checks the baker form. Returns { field: message } (empty object = fine). */
export function validateBaker(f) {
  const e = {};
  const name = String(f.name || "").trim(), city = String(f.city || "").trim();
  if (!name) e.name = "Enter the bakery or brand name."; else if (name.length > 80) e.name = "Keep the name under 80 characters.";
  if (!city) e.city = "Enter the city."; else if (city.length > 60) e.city = "Keep the city under 60 characters.";
  const num = /^[0-9+ ]{10,15}$/;
  if (f.phone && !num.test(f.phone)) e.phone = "Use digits only (10 to 15 characters), for example 9876543210.";
  if (f.whatsapp && !num.test(f.whatsapp)) e.whatsapp = "Use digits only (10 to 15 characters), for example 9876543210.";
  const ig = String(f.insta || "").replace(/^@/, "");
  if (ig && !/^[A-Za-z0-9._]{1,30}$/.test(ig)) e.insta = "Instagram handle: letters, numbers, dots and underscores only.";
  if (f.website && !/^https:\/\/[^\s<>"]+$/.test(f.website)) e.website = "The website link must start with https://";
  if ((f.aboutTitle || "").length > 50) e.aboutTitle = "Keep the heading under 50 characters.";
  if ((f.about || "").length > 200) e.about = "Keep the one-line description under 200 characters.";
  if ((f.aboutFull || "").length > 1500) e.aboutFull = "Keep the full description under 1500 characters.";
  if ((f.lead || "").length > 30) e.lead = "Keep the lead time under 30 characters.";
  if (!Array.isArray(f.specs) || f.specs.length > 6) e.specs = "Add at most 6 specialities.";
  if (f.logo && !isImageRef(f.logo)) e.logo = "The logo must be an uploaded image or an https:// link.";
  if (f.published && !f.consent) e.consent = "Tick the consent box before showing this baker on the website.";
  if (f.published && !(f.specs || []).length) e.specs = "Add at least one speciality before showing this baker on the website.";
  const lim = Number(f.productLimit);
  if (!Number.isInteger(lim) || lim < 0 || lim > 100) e.productLimit = "Product limit must be a whole number from 0 to 100.";
  else if (f.plan === "free" && lim > FREE_MAX) e.productLimit = `The Free plan allows at most ${FREE_MAX} products. Change the plan from the Plan button on the baker's card.`;
  else if (f.plan === "basic_growth" && lim < BASIC_MIN) e.productLimit = `Basic Growth allows more than ${FREE_MAX} products (${BASIC_MIN} or more).`;
  else if ((f.products || []).length > lim) e.productLimit = `This baker already has ${f.products.length} products, so the limit cannot be lower than that.`;
  const pr = Number(f.priority);
  if (!Number.isInteger(pr) || pr < 0 || pr > 100) e.priority = "Priority must be a whole number from 0 to 100.";
  return e;
}

export function validateProduct(p) {
  const e = {};
  if (!String(p.title || "").trim()) e.title = "Enter the product title."; else if (p.title.length > 60) e.title = "Keep the title under 60 characters.";
  if (!isImageRef(p.image)) e.image = "Add a product image (upload one or paste an https:// link).";
  if ((p.description || "").length > 120) e.description = "Keep the description under 120 characters.";
  if ((p.price || "").length > 40) e.price = "Keep the price text under 40 characters.";
  if ((p.category || "").length > 30) e.category = "Keep the category under 30 characters.";
  return e;
}

/* Website order: higher priority number first, then Basic Growth before Free, then A to Z. */
export const rankOf = b => (Number(b.priority) || 0) * 10 + (b.plan === "basic_growth" ? 1 : 0);
export const isLive = b => !!(b && b.published === true && b.consent === true && b.name && b.city);
export const sortLive = list => [...list].sort((a, b) => rankOf(b) - rankOf(a) || String(a.name).localeCompare(String(b.name), "en", { sensitivity: "base" }));

/* The public copy of the published bakers (what the website reads). Same key names as the old bakers.json, plus new fields.
   Private things (documents, Drive link, notes, subscription, payments, consent) are never copied here. */
export function buildSnapshot(bakers, now = Date.now()) {
  const pub = sortLive(bakers.filter(isLive));
  return {
    v: 1, generatedAt: now,
    bakers: pub.map(b => ({
      id: b.id, name: b.name, city: tidyCity(b.city), area: b.area || "", specs: b.specs || [],
      about_title: b.aboutTitle || "", about: b.about || "", about_full: b.aboutFull || "",
      lead: b.lead || "", mode: modeOf(b.pickup, b.delivery), pickup: !!b.pickup, delivery: !!b.delivery,
      insta: b.insta || "", website: b.website || "", phone: b.phone || "", whatsapp: b.whatsapp || "",
      logo: b.logo || "", logo_alt: b.logoAlt || "", photo: (b.legacy && b.legacy.photo) || "",
      verified: !!(b.verification && b.verification.status === "verified"),
      available: b.available !== false, plan: b.plan || "free", priority: Number(b.priority) || 0,
      products: (b.products || []).filter(p => p && p.status !== "hidden" && p.image).slice(0, Number(b.productLimit) || 0)
        .map(p => ({ image: p.image, title: p.title || "", description: p.description || "", price: p.price || "", category: p.category || "" }))
    }))
  };
}

export function snapshotDocument(snapshot) {
  const json = JSON.stringify(snapshot);
  if (json.length > SNAPSHOT_MAX_CHARS) throw new Error("SNAPSHOT_TOO_LARGE");
  return { json, generatedAt: snapshot.generatedAt, count: snapshot.bakers.length, v: 1 };
}

/* Compare an original (old CMS) record with what is saved in Firebase. Returns a list of differences. */
export function diffRecords(orig, saved) {
  const out = [];
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const simple = ["name", "city", "area", "specs", "about", "aboutTitle", "lead", "pickup", "delivery", "insta", "phone", "whatsapp", "logo", "logoAlt", "consent", "published"];
  for (const k of simple) if (!eq(orig[k], saved ? saved[k] : undefined)) out.push({ field: k, original: orig[k], saved: saved ? saved[k] : undefined });
  const op = orig.products || [], sp = (saved && saved.products) || [];
  if (op.length !== sp.length) out.push({ field: "products (count)", original: op.length, saved: sp.length });
  op.forEach((p, i) => { for (const k of ["image", "title", "description", "price"]) if (!eq(p[k] || "", (sp[i] || {})[k] || "")) out.push({ field: `products[${i + 1}].${k}`, original: p[k], saved: (sp[i] || {})[k] }); });
  const ol = orig.legacy || {}, sl = (saved && saved.legacy) || {};
  for (const k of Object.keys(ol)) if (!eq(ol[k], sl[k])) out.push({ field: "legacy." + k, original: ol[k], saved: sl[k] });
  return out;
}

/* Turns Firebase / network errors into plain words. */
export function friendly(e) {
  const c = String((e && (e.code || e.message)) || e || "");
  const map = [
    [/auth\/(invalid-credential|wrong-password|user-not-found|invalid-login-credentials)/, "That email or password is not correct."],
    [/auth\/invalid-email/, "That email address does not look right."],
    [/auth\/too-many-requests/, "Too many attempts. Please wait a few minutes, or reset your password."],
    [/auth\/network-request-failed|unavailable|network/i, "Cannot reach Firebase. Check your internet connection and try again."],
    [/auth\/operation-not-allowed/, "Email and password sign-in is switched off in Firebase. In the Firebase console open Authentication, Sign-in method, and turn on Email/Password."],
    [/auth\/user-disabled/, "This account has been disabled in Firebase."],
    [/permission-denied|Missing or insufficient permissions/i, "Firebase refused this action. Your account may not be set up as an admin yet, or the security rules were not published."],
    [/failed-precondition|not-found|does not exist/i, "The Firestore database was not found. In the Firebase console open Firestore Database and click Create database."],
    [/SNAPSHOT_TOO_LARGE/, "The public bakers list is too large for one record. Tell Claude so the list can be split by city."]
  ];
  for (const [re, msg] of map) if (re.test(c)) return msg;
  return "Something went wrong (" + c.slice(0, 120) + ").";
}


/* =====================  Phase 2: verification, subscriptions, cities  ===================== */

/* ---------- dates (all in Indian time; stored as YYYY-MM-DD text) ---------- */
export const istToday = (now = Date.now()) => new Date(now + 19800000).toISOString().slice(0, 10);
const dayNum = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || "")); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5 : NaN; };
export const validDay = s => { const n = dayNum(s); return !isNaN(n) && new Date(n * 864e5).toISOString().slice(0, 10) === s; };
export const daysBetween = (a, b) => dayNum(b) - dayNum(a);
export function addMonths(s, n) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || "")); if (!m) return "";
  const y0 = +m[1], mo0 = +m[2] - 1 + Number(n), y = y0 + Math.floor(mo0 / 12), mo = ((mo0 % 12) + 12) % 12;
  const last = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate(), d = Math.min(+m[3], last);
  return new Date(Date.UTC(y, mo, d)).toISOString().slice(0, 10);
}
export const fmtDay = s => validDay(s) ? new Date(dayNum(s) * 864e5).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "";

/* ---------- verification ---------- */
export const DRIVE_RE = /^https:\/\/(drive|docs)\.google\.com\/[^\s<>"'\\]+$/;

/* decision: "save" (keep progress), "approve", "reject", "pending" (back to pending / remove badge).
   Returns { errors, verification }. */
export function verifyPatch(cur, f, decision, who = {}, now = Date.now()) {
  const errors = {};
  const note = String(f.note || "").trim(), other = String(f.other || "").trim(), link = String(f.driveLink || "").trim();
  if (link && !DRIVE_RE.test(link)) errors.driveLink = "Paste a Google Drive link (it starts with https://drive.google.com/).";
  if (note.length > 200) errors.note = "Keep the note under 200 characters.";
  if (other.length > 100) errors.other = "Keep this under 100 characters.";
  if (decision === "approve" && !(f.fssai && f.menu)) errors.docs = "Tick both the FSSAI certificate and the bakery menu card before approving. The badge is only for bakers whose documents you have checked.";
  if (decision === "reject" && !note) errors.note = "Write the reason in the note so you remember why it was rejected.";
  const v = { ...emptyVerification(), ...(cur || {}), fssai: !!f.fssai, menu: !!f.menu, other, driveLink: link, note };
  if (decision !== "save") {
    v.status = { approve: "verified", reject: "rejected", pending: "pending" }[decision] || v.status;
    v.updatedAt = now; v.by = who.uid || ""; v.byEmail = who.email || "";
  }
  return { errors, verification: v };
}

/* ---------- subscriptions ---------- */
/* Where a baker stands. Nothing here changes any record: it is only worked out from the dates when you look. */
export function subState(b, today = istToday()) {
  const s = b.subscription || {};
  if (b.plan !== "basic_growth") return { kind: "free", label: "Free", daysLeft: null };
  if (s.status === "expired") return { kind: "expired", label: "Expired", daysLeft: null };
  if (!validDay(s.expiryDate)) return { kind: "undated", label: "No dates set", daysLeft: null };
  const left = daysBetween(today, s.expiryDate);
  if (left < 0) return { kind: "expired", label: "Expired", daysLeft: left, auto: true };
  if (left <= DUE_DAYS) return { kind: "due", label: "Renewal due", daysLeft: left };
  return { kind: "active", label: "Active", daysLeft: left };
}
const hist = (b, entry, who, now) => [...((b.subscription && b.subscription.history) || []), { at: now, ...entry, by: who.uid || "", byEmail: who.email || "" }].slice(-100);

export function validateSubForm(kind, b, f, today = istToday()) {
  const e = {}, n = (b.products || []).length;
  if (kind === "activate" || kind === "edit") {
    if (!validDay(f.startDate)) e.startDate = "Enter the start date.";
    if (!validDay(f.expiryDate)) e.expiryDate = "Enter the expiry date.";
    else if (validDay(f.startDate) && daysBetween(f.startDate, f.expiryDate) <= 0) e.expiryDate = "The expiry date must be after the start date.";
    const lim = Number(f.productLimit);
    if (!Number.isInteger(lim) || lim < BASIC_MIN || lim > 100) e.productLimit = `Enter a whole number from ${BASIC_MIN} to 100 (Basic Growth allows more than ${FREE_MAX} products).`;
    else if (n > lim) e.productLimit = `This baker has ${n} products, so the limit cannot be lower than that.`;
  }
  if (kind === "activate") {
    const a = String(f.amount ?? "").trim();
    if (a !== "" && !(/^\d{1,6}$/.test(a))) e.amount = "Enter the amount in rupees as a whole number, or leave it empty.";
  }
  if ((kind === "free" || (kind === "expire" && f.downgrade)) && n > FREE_MAX)
    e[kind === "free" ? "products" : "downgrade"] = `${b.name} has ${n} products but Free allows ${FREE_MAX}. Hide or delete ${n - FREE_MAX} first.`;
  if (String(f.note || "").length > 120) e.note = "Keep the note under 120 characters.";
  return e;
}

/* Each returns the fields to merge into the baker record. */
export function subActivate(b, f, who, now = Date.now()) {
  const was = b.plan === "basic_growth";   // still on Basic Growth (even if lapsed) means this is a renewal
  const amount = String(f.amount ?? "").trim() === "" ? 0 : Number(f.amount);
  return {
    plan: "basic_growth", productLimit: Number(f.productLimit),
    subscription: { status: "active", startDate: f.startDate, expiryDate: f.expiryDate, amount,
      history: hist(b, { action: was ? "renewed" : "activated", plan: "basic_growth", startDate: f.startDate, expiryDate: f.expiryDate, amount, note: String(f.note || "").trim() }, who, now) }
  };
}
export function subEdit(b, f, who, now = Date.now()) {
  const s = b.subscription || {};
  return {
    productLimit: Number(f.productLimit),
    subscription: { ...s, startDate: f.startDate, expiryDate: f.expiryDate,
      history: hist(b, { action: "edited", plan: b.plan, startDate: f.startDate, expiryDate: f.expiryDate, amount: 0, note: String(f.note || "").trim() }, who, now) }
  };
}
export function subExpire(b, f, who, now = Date.now()) {
  const s = b.subscription || {}, patch = { subscription: { ...s, status: "expired", history: hist(b, { action: f.downgrade ? "expired, moved to Free" : "marked expired", plan: b.plan, startDate: s.startDate || "", expiryDate: s.expiryDate || "", amount: 0, note: String(f.note || "").trim() }, who, now) } };
  if (f.downgrade) { patch.plan = "free"; patch.productLimit = FREE_MAX; patch.priority = 0; }
  return patch;
}
export function subFree(b, f, who, now = Date.now()) {
  const s = b.subscription || {};
  return { plan: "free", productLimit: FREE_MAX, priority: 0,
    subscription: { ...s, status: "ended", history: hist(b, { action: "moved to Free", plan: "free", startDate: s.startDate || "", expiryDate: s.expiryDate || "", amount: 0, note: String(f.note || "").trim() }, who, now) } };
}
export const paymentsTotal = bakers => bakers.reduce((t, b) => t + (((b.subscription || {}).history) || []).filter(h => (h.action === "activated" || h.action === "renewed") && Number(h.amount) > 0).reduce((a, h) => a + Number(h.amount), 0), 0);

/* ---------- cities and slots ---------- */
export const validateCity = f => {
  const e = {}, name = String(f.name || "").trim();
  if (!name) e.name = "Enter the city name."; else if (name.length > 60) e.name = "Keep the name under 60 characters.";
  const n = Number(f.slotLimit);
  if (!Number.isInteger(n) || n < 1 || n > 50) e.slotLimit = "Enter a whole number from 1 to 50.";
  if (String(f.note || "").length > 200) e.note = "Keep the note under 200 characters.";
  return e;
};
export const cityId = name => slugify(tidyCity(name));
export const bakersIn = (bakers, name) => bakers.filter(b => tidyCity(b.city) === tidyCity(name));

/* Is this baker allowed to go live in their city? `prev` is the saved version (null for a new baker). Only bakers in a city you have set up are limited. */
export function slotCheck(bakers, cities, next, prev) {
  if (!isLive(next)) return { ok: true };
  const was = prev && isLive(prev) && tidyCity(prev.city) === tidyCity(next.city);
  if (was) return { ok: true };
  const city = (cities || []).find(c => c.name === tidyCity(next.city));
  if (!city) return { ok: true };
  if (city.status === "paused") return { ok: false, message: `${city.name} is paused for new bakers. Open Cities and reopen it first.` };
  const live = bakersIn(bakers, city.name).filter(b => isLive(b) && b.id !== next.id).length;
  if (live >= city.slotLimit) return { ok: false, message: `${city.name} is full (${live} of ${city.slotLimit} slots used). Raise the slot number in Cities, or take another baker off the website first.` };
  return { ok: true };
}

/* Move one live baker up or down inside a city. Returns [{ id, priority }] for the bakers whose number changes.
   The live bakers get 0..n-1 (top = highest), so the order you see in Cities is the order on the website. */
export function reorderPriorities(liveInOrder, id, dir) {
  const ids = liveInOrder.map(b => b.id), i = ids.indexOf(id), j = i + (dir === "up" ? -1 : 1);
  if (i < 0 || j < 0 || j >= ids.length) return [];
  [ids[i], ids[j]] = [ids[j], ids[i]];
  const byId = Object.fromEntries(liveInOrder.map(b => [b.id, b]));
  return ids.map((x, k) => ({ id: x, priority: ids.length - 1 - k })).filter(u => (Number(byId[u.id].priority) || 0) !== u.priority);
}
