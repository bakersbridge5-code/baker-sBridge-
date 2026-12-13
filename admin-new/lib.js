/* Baker's Bridge admin - pure helpers (no Firebase, no DOM), so they can be tested on their own. */

export const PLAN_LIMIT = { free: 5, basic_growth: 25 };
export const PLAN_NAME = { free: "Free (Standard listing)", basic_growth: "Basic Growth (₹599/month)" };
export const VERIF_NAME = { pending: "Pending", verified: "Verified", rejected: "Rejected" };
export const SNAPSHOT_MAX_CHARS = 900000; // Firestore documents are limited to 1 MiB

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const slugify = s => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

export const tidyCity = s => String(s || "").trim().replace(/\s+/g, " ").toLowerCase().replace(/(^|[\s-])([a-z])/g, (m, a, b) => a + b.toUpperCase());

export const modeOf = (pickup, delivery) => pickup && delivery ? "Pickup and delivery" : pickup ? "Pickup only" : delivery ? "Delivery only" : "";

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

export function emptyBaker() {
  return {
    name: "", logo: "", logoAlt: "", city: "", area: "", phone: "", whatsapp: "",
    aboutTitle: "", about: "", aboutFull: "", specs: [], pickup: true, delivery: false, lead: "", insta: "", website: "",
    available: true, published: false, consent: false,
    verification: { status: "pending", note: "", updatedAt: 0 },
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

/* The public copy of the published bakers (what the website reads). Same key names as the old bakers.json, plus new fields. */
export function buildSnapshot(bakers, now = Date.now()) {
  const pub = bakers.filter(b => b && b.published === true && b.consent === true && b.name && b.city);
  const rank = b => (Number(b.priority) || 0) * 10 + (b.plan === "basic_growth" ? 1 : 0);
  pub.sort((a, b) => rank(b) - rank(a) || String(a.name).localeCompare(String(b.name), "en", { sensitivity: "base" }));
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
