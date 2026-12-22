/* Baker's Bridge admin - Phase 3 and 4 helpers: roles, enquiries, suppliers, blog posts, promotions, website content, analytics, backup.
   Pure functions only (no screen code), so they can be tested on their own. */
import { esc, slugify, validDay, istToday, isImageRef, tidyCity, subState, isLive } from "./lib.js";

/* =====================  roles  ===================== */
export const KNOWN_ROLES = ["owner", "editor", "support"];
/* owner can open everything. editor writes the blog. support keeps the enquiry log. */
const ROLE_PAGES = { editor: ["dashboard", "blog", "settings"], support: ["dashboard", "enquiries", "settings"] };
export const canOpen = (role, page) => role === "owner" || (ROLE_PAGES[role] || []).includes(page);
export const ROLE_NOTE = { owner: "Can do everything.", editor: "Writes and publishes blog posts.", support: "Keeps the customer enquiry log." };

/* =====================  enquiries  ===================== */
export const ENQ_STATUS = { new: "New", contacted: "Contacted", in_progress: "In Progress", closed: "Closed" };
export const ENQ_TYPE = { baker: "About a baker", supplier: "About a supplier", join: "Baker wants to join", other: "Other" };
export const ENQ_SOURCE = { whatsapp: "WhatsApp", instagram: "Instagram", call: "Phone call", website: "Website", other: "Other" };
export const PHONE_RE = /^[0-9+ ]{10,15}$/;

export const emptyEnquiry = (now = Date.now()) => ({
  customerName: "", phone: "", type: "baker", source: "whatsapp", bakerId: "", vendorId: "", interest: "", message: "",
  date: istToday(now), status: "new", note: "", history: [], createdAt: 0, updatedAt: 0
});

export function validateEnquiry(f, now = Date.now()) {
  const e = {};
  const name = String(f.customerName || "").trim();
  if (!name) e.customerName = "Enter the customer's name."; else if (name.length > 80) e.customerName = "Keep the name under 80 characters.";
  if (!PHONE_RE.test(String(f.phone || ""))) e.phone = "Enter the contact number: digits only (10 to 15 characters), for example 9876543210.";
  if (!ENQ_TYPE[f.type]) e.type = "Choose the enquiry type.";
  if (!ENQ_SOURCE[f.source]) e.source = "Choose where the enquiry came from.";
  if (!validDay(f.date)) e.date = "Choose the date the enquiry was received.";
  else if (f.date > istToday(now)) e.date = "The date cannot be in the future.";
  if (!ENQ_STATUS[f.status]) e.status = "Choose a status.";
  if (String(f.interest || "").length > 100) e.interest = "Keep this under 100 characters.";
  if (String(f.message || "").length > 1500) e.message = "Keep the message under 1500 characters.";
  if (String(f.note || "").length > 500) e.note = "Keep the private note under 500 characters.";
  return e;
}

export const newId = (prefix = "") => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/* Returns the enquiry with a new status and one more line in its history. Does nothing if the status is the same. */
export function enquiryStatus(cur, status, note = "", who = {}, now = Date.now()) {
  if (!ENQ_STATUS[status] || cur.status === status) return cur;
  const history = [...(cur.history || []), { at: now, from: cur.status || "", to: status, note: String(note || "").slice(0, 200), by: who.uid || "", byEmail: who.email || "" }].slice(-100);
  return { ...cur, status, history, updatedAt: now };
}

export const enquiryCounts = list => {
  const c = { total: list.length, new: 0, contacted: 0, in_progress: 0, closed: 0 };
  for (const q of list) if (c[q.status] !== undefined) c[q.status]++;
  return c;
};

/* A WhatsApp link for an Indian mobile number typed in any common way. */
export function waLink(phone) {
  let d = String(phone || "").replace(/\D/g, "");
  if (d.length === 11 && d[0] === "0") d = d.slice(1);
  if (d.length === 10) d = "91" + d;
  return d.length >= 11 ? "https://wa.me/" + d : "";
}

/* =====================  suppliers (vendors)  ===================== */
export const VENDOR_CATEGORY = {
  ingredients: "Baking Ingredients", packaging: "Packaging", equipment: "Equipment",
  printing: "Printing and Customization", wholesale: "Wholesale and Distribution", other: "Other"
};
export const VENDOR_STATUS = { pending: "Pending approval", approved: "Approved", declined: "Declined" };

export const emptyVendor = () => ({
  name: "", logo: "", logoAlt: "", city: "", address: "", phone: "", whatsapp: "", category: "ingredients", offerings: "", description: "",
  website: "", instagram: "", status: "pending", visible: false, consent: false, note: "", products: [], createdAt: 0, updatedAt: 0,
  /* supplier storefront (Packaging directory) */
  tagline: "", cover: "", businessType: "", established: "", deliveryArea: "", customisation: "", email: "", showAddress: false, verified: false
});
export const VENDOR_BUSINESS_TYPES = ["Manufacturer", "Wholesaler", "Distributor", "Printer / converter", "Retailer", "Importer"];

export function validateVendor(f) {
  const e = {};
  const name = String(f.name || "").trim(), city = String(f.city || "").trim();
  if (!name) e.name = "Enter the supplier or company name."; else if (name.length > 100) e.name = "Keep the name under 100 characters.";
  if (!city) e.city = "Enter the city."; else if (city.length > 60) e.city = "Keep the city under 60 characters.";
  if (String(f.address || "").length > 200) e.address = "Keep the address under 200 characters.";
  if (f.phone && !PHONE_RE.test(f.phone)) e.phone = "Use digits only (10 to 15 characters), for example 9876543210.";
  if (f.whatsapp && !PHONE_RE.test(f.whatsapp)) e.whatsapp = "Use digits only (10 to 15 characters), for example 9876543210.";
  if (!f.phone && !f.whatsapp) e.phone = "Add a contact number or a WhatsApp number.";
  if (!VENDOR_CATEGORY[f.category]) e.category = "Choose a category.";
  if (String(f.offerings || "").length > 300) e.offerings = "Keep this under 300 characters.";
  if (String(f.description || "").length > 3000) e.description = "Keep the description under 3000 characters.";
  if (String(f.tagline || "").length > 120) e.tagline = "Keep the tagline under 120 characters.";
  if (f.cover && !isImageRef(f.cover)) e.cover = "The cover must be an uploaded image or an https:// link.";
  if (String(f.businessType || "").length > 40) e.businessType = "Keep this under 40 characters.";
  if (f.established && !/^(19|20)\d{2}$/.test(String(f.established))) e.established = "Enter a year, for example 2015.";
  if (String(f.deliveryArea || "").length > 160) e.deliveryArea = "Keep this under 160 characters.";
  if (String(f.customisation || "").length > 600) e.customisation = "Keep this under 600 characters.";
  if (f.email && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(f.email)) e.email = "Enter a valid email address.";
  if (f.verified && f.status !== "approved") e.verified = "Approve the supplier before marking them verified.";
  if (f.website && !/^https:\/\/[^\s<>"]+$/.test(f.website)) e.website = "The website link must start with https://";
  const ig = String(f.instagram || "").replace(/^@/, "");
  if (ig && !/^[A-Za-z0-9._]{1,30}$/.test(ig)) e.instagram = "Instagram handle: letters, numbers, dots and underscores only.";
  if (f.logo && !isImageRef(f.logo)) e.logo = "The logo must be an uploaded image or an https:// link.";
  if (!VENDOR_STATUS[f.status]) e.status = "Choose a listing status.";
  if (f.visible && f.status !== "approved") e.visible = "Approve the supplier before showing them on the website.";
  else if (f.visible && !f.consent) e.visible = "Tick the consent box before showing this supplier on the website.";
  if (String(f.note || "").length > 500) e.note = "Keep the private note under 500 characters.";
  return e;
}
export const vendorLive = v => !!(v && v.status === "approved" && v.visible === true && v.consent === true);

/* ----- supplier products and the public supplier list ----- */
export const VENDOR_PRODUCT_LIMIT = 30;
/* Categories that have a section on the website. Suppliers in other categories are kept in the admin only. */
export const VENDOR_PUBLIC_CATEGORIES = ["packaging"];
export function validateVendorProduct(p) {
  const e = {};
  const t = String(p.title || "").trim();
  if (!t) e.title = "Enter the product name."; else if (t.length > 60) e.title = "Keep the name under 60 characters.";
  if (!isImageRef(p.image)) e.image = "Add a product photo (upload one or paste an https:// link).";
  if (String(p.price || "").length > 40) e.price = "Keep the price text under 40 characters.";
  if (String(p.moq || "").length > 40) e.moq = "Keep the minimum order under 40 characters.";
  if (String(p.type || "").length > 30) e.type = "Keep the type under 30 characters.";
  if (String(p.description || "").length > 300) e.description = "Keep the description under 300 characters.";
  if (String(p.sizes || "").length > 160) e.sizes = "Keep the sizes under 160 characters.";
  if (String(p.material || "").length > 100) e.material = "Keep the material under 100 characters.";
  if (String(p.custom || "").length > 160) e.custom = "Keep this under 160 characters.";
  return e;
}
/* The public copy: only suppliers that are approved, agreed to be listed and switched on, in a category that has a website section.
   Private fields (address, private note, status history) never leave the admin. */
export function buildVendorSnapshot(vendors, now = Date.now()) {
  const list = (vendors || []).filter(v => vendorLive(v) && VENDOR_PUBLIC_CATEGORIES.includes(v.category))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), "en", { sensitivity: "base" }))
    .map(v => ({
      id: v.id, name: String(v.name || ""), category: v.category, city: String(v.city || ""), logo: v.logo || "", logo_alt: v.logoAlt || "",
      offerings: String(v.offerings || ""), description: String(v.description || ""), phone: String(v.phone || ""), whatsapp: String(v.whatsapp || ""),
      website: String(v.website || ""), instagram: String(v.instagram || ""),
      tagline: String(v.tagline || ""), cover: v.cover && isImageRef(v.cover) ? v.cover : "", business_type: String(v.businessType || ""), established: String(v.established || ""),
      delivery_area: String(v.deliveryArea || ""), customisation: String(v.customisation || ""), email: String(v.email || ""), verified: v.verified === true,
      address: v.showAddress === true ? String(v.address || "") : "", updated_at: Number(v.updatedAt) || 0,
      products: (Array.isArray(v.products) ? v.products : []).filter(p => p && p.status !== "hidden" && isImageRef(p.image) && p.title)
        .map(p => ({ title: String(p.title), image: p.image, price: String(p.price || ""), moq: String(p.moq || ""), type: String(p.type || ""), description: String(p.description || ""),
          sizes: String(p.sizes || ""), material: String(p.material || ""), custom: String(p.custom || "") }))
    }));
  const json = JSON.stringify({ version: 1, generatedAt: now, vendors: list });
  return { json, count: list.length, generatedAt: now };
}

/* =====================  blog posts  ===================== */
export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const POST_STATUS = { draft: "Draft", published: "Published" };

export const emptyPost = (now = Date.now()) => ({
  title: "", slug: "", description: "", body: "", category: "", tags: [], author: "", date: istToday(now),
  image: "", imageAlt: "", seoTitle: "", metaDescription: "", status: "draft", legacyFile: "", slugHistory: [],
  publishedAt: 0, createdAt: 0, updatedAt: 0
});

export const postSlug = title => slugify(title);

/* Draft, live (on the website once the sync runs) or scheduled (published, but dated in the future). */
export function postState(p, today = istToday()) {
  if (p.status !== "published") return { kind: "draft" };
  return p.date > today ? { kind: "scheduled", date: p.date } : { kind: "live" };
}

/* intent: "save" (status stays as it is), "publish", "unpublish". `others` = all the other posts. */
export function validatePost(f, others = [], intent = "save") {
  const e = {};
  const title = String(f.title || "").trim(), slug = String(f.slug || "").trim();
  if (!title) e.title = "Enter the title."; else if (title.length > 150) e.title = "Keep the title under 150 characters.";
  if (!slug) e.slug = "Enter the web address (letters, numbers and dashes).";
  else if (!SLUG_RE.test(slug) || slug.length > 100) e.slug = "Use only small letters, numbers and single dashes, for example how-to-price-a-cake (up to 100 characters).";
  else if (others.some(o => o.slug === slug)) e.slug = "Another post already uses this web address. Choose a different one.";
  else if (others.some(o => (o.slugHistory || []).includes(slug))) e.slug = "An older post used this address and it redirects to that post. Choose a different one.";
  if (!validDay(f.date)) e.date = "Choose the publication date.";
  if (String(f.description || "").length > 300) e.description = "Keep the short description under 300 characters.";
  if (String(f.body || "").length > 100000) e.body = "The article is too long (over 100,000 characters). Split it into two posts.";
  if (String(f.category || "").length > 40) e.category = "Keep the category under 40 characters.";
  if (String(f.author || "").length > 60) e.author = "Keep the author name under 60 characters.";
  if (!Array.isArray(f.tags) || f.tags.length > 10 || f.tags.some(t => !t || t.length > 30)) e.tags = "Add up to 10 tags, each under 30 characters.";
  if (f.image && !isImageRef(f.image)) e.image = "The cover picture must be an uploaded image, a /images/ path or an https:// link.";
  if (String(f.imageAlt || "").length > 200) e.imageAlt = "Keep the picture description under 200 characters.";
  if (String(f.seoTitle || "").length > 70) e.seoTitle = "Keep the SEO title under 70 characters.";
  if (String(f.metaDescription || "").length > 170) e.metaDescription = "Keep the meta description under 170 characters.";
  if (intent === "publish") {
    if (!String(f.description || "").trim()) e.description = "Write a short description before publishing. It is shown in the blog list and on Google.";
    if (String(f.body || "").trim().length < 50) e.body = "The article is empty or too short to publish.";
  }
  return e;
}

/* Builds the record to save. If the web address of a post that has been public changes, the old address is remembered
   so the website can send visitors from the old address to the new one. */
export function buildPost(cur, f, intent = "save", now = Date.now()) {
  const slug = String(f.slug).trim();
  const wasPublic = cur.status === "published" || (cur.publishedAt || 0) > 0;
  let hist = [...(cur.slugHistory || [])];
  if (cur.slug && cur.slug !== slug && wasPublic && !hist.includes(cur.slug)) hist.push(cur.slug);
  hist = hist.filter(s => s !== slug).slice(-20);
  const status = intent === "publish" ? "published" : intent === "unpublish" ? "draft" : (cur.status || "draft");
  const tags = [...new Set((f.tags || []).map(t => String(t).trim()).filter(Boolean))];
  return {
    ...cur,
    title: String(f.title).trim(), slug, description: String(f.description || "").trim(), body: String(f.body || "").replace(/\r\n?/g, "\n"),
    category: String(f.category || "").trim(), tags, author: String(f.author || "").trim(), date: f.date,
    image: String(f.image || "").trim(), imageAlt: String(f.imageAlt || "").trim(),
    seoTitle: String(f.seoTitle || "").trim(), metaDescription: String(f.metaDescription || "").trim(),
    status, slugHistory: hist,
    publishedAt: status === "published" && !(cur.publishedAt > 0) ? now : (cur.publishedAt || 0),
    createdAt: cur.createdAt || now, updatedAt: now
  };
}

export const tagsFromText = s => [...new Set(String(s || "").split(/[,\n]/).map(t => t.trim()).filter(Boolean))];

/* The address Jekyll gives a post. It lower-cases the file-name part and turns every character other than letters,
   numbers and . _ ~ ! $ & ' ( ) + , ; = @ into a dash. The curly apostrophe in an old file name therefore becomes "-s-". */
export function jekyllSlug(s) {
  return String(s).replace(/[^\p{M}\p{L}\p{Nd}._~!$&'()+,;=@]+/gu, "-").replace(/^-|-$/g, "").toLowerCase();
}

/* Compares an original post (from the old admin) with what is saved in Firebase. Returns a list of differences. */
export function diffPost(orig, saved) {
  const out = [], eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const k of ["title", "slug", "date", "description", "image", "imageAlt", "category", "legacyFile"]) if (!eq(orig[k] || "", saved ? saved[k] || "" : undefined)) out.push({ field: k, original: orig[k] || "", saved: saved ? saved[k] || "" : undefined });
  if (String(orig.body || "").trim() !== String(saved ? saved.body || "" : "").trim()) out.push({ field: "body", original: `${String(orig.body || "").length} characters`, saved: `${String(saved ? saved.body || "" : "").length} characters` });
  return out;
}

/* =====================  article preview (approximate)  =====================
   A small, safe Markdown reader for the preview tab. All HTML in the text is shown as plain text.
   The real page is made by Jekyll, which may format tables or special blocks a little differently. */
const SAFE_URL = /^(https?:\/\/|\/(?!\/)|#|mailto:)/i;
function inline(t) {
  t = esc(t).replace(/\\([\\`*_{}\[\]()#+\-.!>])/g, "$1");
  t = t.replace(/`([^`\n]+)`/g, "<code>$1</code>");
  t = t.replace(/!\[([^\]\n]*)\]\(([^)\s]+)\)/g, (m, alt, url) => SAFE_URL.test(url) ? `<img src="${url}" alt="${alt}" loading="lazy">` : m);
  t = t.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (m, text, url) => SAFE_URL.test(url) ? `<a href="${url}" target="_blank" rel="noopener">${text}</a>` : m);
  t = t.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>").replace(/(^|[^_\w])__([^_\n]+)__(?!\w)/g, "$1<strong>$2</strong>");
  t = t.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>").replace(/(^|[^_\w])_([^_\n]+)_(?!\w)/g, "$1<em>$2</em>");
  return t;
}
export function mdToHtml(md) {
  const blocks = String(md || "").replace(/\r\n?/g, "\n").split(/\n{2,}/), out = [];
  for (const raw of blocks) {
    const b = raw.replace(/^\n+|\n+$/g, ""); if (!b.trim()) continue;
    const lines = b.split("\n"); let m;
    if ((m = /^(#{1,6})\s+(.*)$/.exec(lines[0])) && lines.length === 1) out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`);
    else if (/^(-{3,}|\*{3,})\s*$/.test(b)) out.push("<hr>");
    else if (lines.every(l => /^\s*[-*+]\s+/.test(l))) out.push("<ul>" + lines.map(l => `<li>${inline(l.replace(/^\s*[-*+]\s+/, ""))}</li>`).join("") + "</ul>");
    else if (lines.every(l => /^\s*\d+[.)]\s+/.test(l))) out.push("<ol>" + lines.map(l => `<li>${inline(l.replace(/^\s*\d+[.)]\s+/, ""))}</li>`).join("") + "</ol>");
    else if (lines.every(l => /^\s*>/.test(l))) out.push("<blockquote>" + inline(lines.map(l => l.replace(/^\s*>\s?/, "")).join(" ")) + "</blockquote>");
    else if ((m = /^(#{1,6})\s+(.*)$/.exec(lines[0]))) { out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); out.push(`<p>${inline(lines.slice(1).join(" "))}</p>`); }
    else out.push(`<p>${inline(lines.join(" "))}</p>`);
  }
  return out.join("\n");
}

/* Words and minutes, the same way the blog layout counts (200 words a minute). */
export const readMinutes = md => Math.max(1, Math.ceil(String(md || "").trim().split(/\s+/).filter(Boolean).length / 200));


/* =====================  Phase 4: promotions  ===================== */
export const PROMO_STATUS = { planned: "Planned", active: "Active", completed: "Completed", cancelled: "Cancelled" };
export const PROMO_CHANNEL = { instagram: "Baker’s Bridge Instagram", featured: "Website featured listing", ads: "Website advertising placement", other: "Other approved channel" };

export const emptyPromo = (now = Date.now()) => ({
  bakerId: "", bakerName: "", title: "", channels: [], otherChannel: "", images: [], startDate: istToday(now), endDate: "",
  status: "planned", notes: "", result: "", completedOn: "", history: [], createdAt: 0, updatedAt: 0
});

export function validatePromo(f, now = Date.now()) {
  const e = {}, today = istToday(now);
  if (!f.bakerId) e.bakerId = "Choose the baker this campaign is for.";
  const title = String(f.title || "").trim();
  if (!title) e.title = "Enter the campaign title."; else if (title.length > 100) e.title = "Keep the title under 100 characters.";
  const ch = Array.isArray(f.channels) ? f.channels : [];
  if (!ch.length) e.channels = "Choose at least one channel.";
  else if (ch.some(c => !PROMO_CHANNEL[c]) || new Set(ch).size !== ch.length) e.channels = "Choose from the listed channels only.";
  if (ch.includes("other")) { const o = String(f.otherChannel || "").trim(); if (!o) e.otherChannel = "Name the other channel."; else if (o.length > 60) e.otherChannel = "Keep it under 60 characters."; }
  else if (String(f.otherChannel || "").length > 60) e.otherChannel = "Keep it under 60 characters.";
  const imgs = Array.isArray(f.images) ? f.images : [];
  if (imgs.length > 6) e.images = "Add up to 6 pictures."; else if (imgs.some(u => !isImageRef(u))) e.images = "Each picture must be an uploaded image or an https:// link.";
  if (!validDay(f.startDate)) e.startDate = "Choose the start date.";
  if (!validDay(f.endDate)) e.endDate = "Choose the end date."; else if (validDay(f.startDate) && f.endDate < f.startDate) e.endDate = "The end date cannot be before the start date.";
  if (!PROMO_STATUS[f.status]) e.status = "Choose a status.";
  if (f.status === "completed") {
    if (!validDay(f.completedOn)) e.completedOn = "Enter the date it was completed.";
    else if (f.completedOn > today) e.completedOn = "The completion date cannot be in the future.";
    else if (validDay(f.startDate) && f.completedOn < f.startDate) e.completedOn = "It cannot be completed before it started.";
  }
  if (String(f.notes || "").length > 500) e.notes = "Keep the notes under 500 characters.";
  if (String(f.result || "").length > 500) e.result = "Keep this under 500 characters.";
  return e;
}

/* New status plus one more history line. Does nothing if the status is the same. */
export function promoStatus(cur, status, note = "", who = {}, now = Date.now()) {
  if (!PROMO_STATUS[status] || cur.status === status) return cur;
  const history = [...(cur.history || []), { at: now, from: cur.status || "", to: status, note: String(note || "").slice(0, 200), by: who.uid || "", byEmail: who.email || "" }].slice(-100);
  const completedOn = status === "completed" ? (cur.completedOn || istToday(now)) : "";
  return { ...cur, status, history, completedOn, updatedAt: now };
}

/* A gentle reminder, never an automatic change. */
export function promoReminder(p, today = istToday()) {
  if (p.status === "planned" && validDay(p.startDate) && p.startDate <= today) return "Start date reached. Mark it Active when it starts.";
  if (p.status === "active" && validDay(p.endDate) && p.endDate < today) return "End date passed. Mark it Completed (or Cancelled).";
  return "";
}

/* =====================  Phase 4: website content  ===================== */
export const LINK_RE = /^(https:\/\/[^\s<>"'\\]{3,300}|\/(?!\/)[^\s<>"'\\]{0,299}|#[A-Za-z][A-Za-z0-9_-]{0,60})$/;

export const emptyContent = () => ({
  announcement: { active: false, text: "", linkLabel: "", linkUrl: "", start: "", end: "" },
  banner: { active: false, heading: "", text: "", image: "", imageAlt: "", buttonLabel: "", buttonUrl: "", start: "", end: "" },
  articles: [], updatedAt: 0, updatedBy: ""
});
/* Stored content merged over the defaults, so a missing field never breaks a screen. */
export function mergeContent(d) {
  const base = emptyContent(), x = d && typeof d === "object" ? d : {};
  const pick = (b, o) => Object.fromEntries(Object.keys(b).map(k => [k, typeof b[k] === "boolean" ? !!(o && o[k] === true) : typeof b[k] === "string" ? (o && typeof o[k] === "string" ? o[k] : "") : b[k]]));
  return { announcement: pick(base.announcement, x.announcement), banner: pick(base.banner, x.banner), articles: Array.isArray(x.articles) ? x.articles.slice(0, 3).map(a => ({ slug: String(a.slug || ""), title: String(a.title || ""), description: String(a.description || ""), image: String(a.image || ""), imageAlt: String(a.imageAlt || "") })) : [],
    updatedAt: Number(x.updatedAt) || 0, updatedBy: typeof x.updatedBy === "string" ? x.updatedBy : "" };
}

export const inWindow = (start, end, today = istToday()) => (!start || start <= today) && (!end || end >= today);

export function validateContent(c, { posts = [], today = istToday() } = {}) {
  const e = {}, a = c.announcement || {}, b = c.banner || {};
  const link = (label, url, kLabel, kUrl) => {
    if (String(label).length > 30) e[kLabel] = "Keep the button words under 30 characters.";
    if (url && !LINK_RE.test(url)) e[kUrl] = "Use a full https:// link, a page on this site starting with /, or #section.";
    else if (String(url).length > 300) e[kUrl] = "That link is too long.";
    if (url && !String(label).trim()) e[kLabel] = "Add the words for the button.";
    if (!url && String(label).trim()) e[kUrl] = "Add the link for the button.";
  };
  const window_ = (s, en, kS, kE) => {
    if (s && !validDay(s)) e[kS] = "Choose a valid start date.";
    if (en && !validDay(en)) e[kE] = "Choose a valid end date.";
    if (s && en && validDay(s) && validDay(en) && en < s) e[kE] = "The end date cannot be before the start date.";
  };
  const t = String(a.text || "").trim();
  if (a.active && !t) e.ann_text = "Write the announcement, or switch it off."; else if (t.length > 140) e.ann_text = "Keep the announcement under 140 characters.";
  link(a.linkLabel || "", a.linkUrl || "", "ann_linkLabel", "ann_linkUrl"); window_(a.start, a.end, "ann_start", "ann_end");
  const h = String(b.heading || "").trim();
  if (b.active && !h) e.ban_heading = "Write the banner heading, or switch it off."; else if (h.length > 80) e.ban_heading = "Keep the heading under 80 characters.";
  if (String(b.text || "").length > 220) e.ban_text = "Keep the banner text under 220 characters.";
  if (b.image && !isImageRef(b.image)) e.ban_image = "The picture must be an uploaded image or an https:// link.";
  else if (b.image && !LINK_RE.test(b.image)) e.ban_image = "The picture link cannot contain spaces. Upload the picture again.";
  if (b.image && !String(b.imageAlt || "").trim()) e.ban_imageAlt = "Describe the picture (for Google and screen readers).";
  if (String(b.imageAlt || "").length > 150) e.ban_imageAlt = "Keep the picture description under 150 characters.";
  link(b.buttonLabel || "", b.buttonUrl || "", "ban_buttonLabel", "ban_buttonUrl"); window_(b.start, b.end, "ban_start", "ban_end");
  const arts = Array.isArray(c.articles) ? c.articles : [];
  if (arts.length > 3) e.articles = "Choose up to 3 articles.";
  else {
    const liveSlugs = new Set(posts.filter(p => postState(p, today).kind === "live").map(p => p.slug));
    const missing = arts.filter(x => !liveSlugs.has(x.slug));
    if (missing.length) e.articles = `“${missing[0].title || missing[0].slug}” is not published on the website. Remove it, or publish it first.`;
    else if (new Set(arts.map(x => x.slug)).size !== arts.length) e.articles = "The same article is chosen twice.";
  }
  return e;
}

/* Which parts are visible to visitors today. */
export function contentLive(c, today = istToday()) {
  const a = c.announcement || {}, b = c.banner || {};
  return { announcement: !!(a.active && String(a.text || "").trim() && inWindow(a.start, a.end, today)), banner: !!(b.active && String(b.heading || "").trim() && inWindow(b.start, b.end, today)), articles: (c.articles || []).length };
}

export const articleCard = p => ({ slug: p.slug, title: p.title, description: p.description || "", image: p.image || "", imageAlt: p.imageAlt || "" });

/* =====================  Phase 4: analytics  ===================== */
const monthOf = ts => new Date(ts + 19800000).toISOString().slice(0, 7);
export function lastMonths(n = 6, now = Date.now()) {
  const [y, m] = monthOf(now).split("-").map(Number), out = [];
  for (let i = n - 1; i >= 0; i--) { const t = y * 12 + (m - 1) - i; out.push(`${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, "0")}`); }
  return out;
}
const tally = (list, key) => { const o = {}; for (const x of list) { const k = key(x); if (k !== undefined && k !== "") o[k] = (o[k] || 0) + 1; } return o; };
const top = (obj, n = 8) => Object.entries(obj).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, n);

/* Everything on the Analytics page, worked out from the saved records. Nothing here is estimated:
   money is only what was typed in when a subscription was activated or renewed. */
export function analyze({ bakers = [], cities = [], vendors = [], enquiries = [], posts = [], promos = [] }, now = Date.now()) {
  const today = istToday(now), months = lastMonths(6, now);
  const subs = bakers.map(b => subState(b, today).kind);
  const byCity = {}; for (const b of bakers) { const c = tidyCity(b.city) || "No city"; (byCity[c] = byCity[c] || { city: c, total: 0, live: 0 }); byCity[c].total++; if (isLive(b)) byCity[c].live++; }
  for (const c of cities) { const k = tidyCity(c.name); byCity[k] = byCity[k] || { city: k, total: 0, live: 0 }; byCity[k].limit = c.slotLimit; byCity[k].status = c.status; }
  const cityRows = Object.values(byCity).map(r => ({ ...r, free: r.limit != null ? Math.max(0, r.limit - r.live) : null })).sort((a, b) => b.total - a.total || a.city.localeCompare(b.city));
  const pays = [];
  for (const b of bakers) for (const h of (b.subscription && b.subscription.history) || []) if ((h.action === "activated" || h.action === "renewed") && Number(h.amount) > 0) pays.push({ bakerId: b.id, name: b.name, at: Number(h.at) || 0, amount: Number(h.amount), action: h.action, startDate: h.startDate || "", expiryDate: h.expiryDate || "" });
  const payMonth = tally(pays, p => monthOf(p.at)), paySum = {}; for (const p of pays) paySum[monthOf(p.at)] = (paySum[monthOf(p.at)] || 0) + p.amount;
  const prodCounts = bakers.map(b => ({ name: b.name, count: (b.products || []).length }));
  const liveBakers = bakers.filter(isLive);
  const enqLinked = tally(enquiries.filter(q => q.bakerId), q => (bakers.find(b => b.id === q.bakerId) || {}).name || q.interest || q.bakerId);
  const kinds = posts.map(p => postState(p, today).kind);
  const livePosts = posts.filter(p => postState(p, today).kind === "live");
  const mm = (list, f) => months.map(m => ({ month: m, value: list.filter(x => String(f(x)).slice(0, 7) === m).length }));
  const promoBakers = tally(promos, p => (bakers.find(b => b.id === p.bakerId) || {}).name || p.bakerName || p.bakerId);
  const chan = {}; for (const p of promos) for (const c of p.channels || []) chan[c] = (chan[c] || 0) + 1;
  return {
    bakers: { total: bakers.length, live: liveBakers.length, verified: bakers.filter(b => b.verification && b.verification.status === "verified").length, available: bakers.filter(b => b.available).length,
      activeSubs: subs.filter(k => k === "active" || k === "due").length, due: subs.filter(k => k === "due").length, expired: subs.filter(k => k === "expired").length, basic: bakers.filter(b => b.plan === "basic_growth").length },
    cities: cityRows,
    revenue: { records: pays.length, total: pays.reduce((a, p) => a + p.amount, 0), thisMonth: paySum[months[months.length - 1]] || 0,
      byMonth: months.map(m => ({ month: m, value: paySum[m] || 0, count: payMonth[m] || 0 })), recent: [...pays].sort((a, b) => b.at - a.at).slice(0, 8) },
    products: { total: bakers.reduce((a, b) => a + (b.products || []).length, 0), onLive: liveBakers.reduce((a, b) => a + (b.products || []).length, 0), bakersWithNone: bakers.filter(b => !(b.products || []).length).length, perBaker: prodCounts.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 8) },
    enquiries: { total: enquiries.length, byStatus: tally(enquiries, q => q.status), byType: tally(enquiries, q => q.type), bySource: tally(enquiries, q => q.source), byMonth: mm(enquiries, q => q.date), topBakers: top(enqLinked, 5) },
    suppliers: { total: vendors.length, approved: vendors.filter(v => v.status === "approved").length, pending: vendors.filter(v => v.status === "pending").length, byCategory: tally(vendors, v => v.category) },
    blog: { total: posts.length, live: kinds.filter(k => k === "live").length, scheduled: kinds.filter(k => k === "scheduled").length, drafts: kinds.filter(k => k === "draft").length, byMonth: mm(livePosts, p => p.date) },
    promos: { total: promos.length, byStatus: tally(promos, p => p.status), byChannel: chan, topBakers: top(promoBakers, 5), months }
  };
}

/* =====================  Phase 4: backup and "can the old admin be retired?"  ===================== */
export function buildBackup(d, who = {}, now = Date.now()) {
  const keys = ["bakers", "cities", "vendors", "enquiries", "posts", "promos"];
  const out = { app: "Baker’s Bridge admin backup", format: 1, exportedAt: new Date(now).toISOString(), exportedBy: who.email || "", note: "Private. Contains baker contact details and customer enquiries. Do not share or upload this file." };
  out.counts = Object.fromEntries(keys.map(k => [k, (d[k] || []).length]));
  for (const k of keys) out[{ posts: "blog_posts", promos: "promotions" }[k] || k] = d[k] || [];
  out.homepage_content = d.content || null; out.published_bakers_copy = d.snap || null;
  out.notIncluded = Array.isArray(d.incomplete) ? d.incomplete : [];   // collections that could not be read, so they are NOT in this file
  return out;
}
export const backupName = (now = Date.now()) => `bakers-bridge-backup-${istToday(now)}.json`;

/* input: bakers, legacyBakers, posts, legacyPosts, snap, session {backupAt, securityOk}, web {blogUp:{slug:bool}|null, fallbackIds:[...]|null}.
   Returns lines for the "Retire the old admin" checklist. state: pass | fail | todo. */
export function readiness({ bakers = [], legacyBakers = [], posts = [], legacyPosts = [], snap = null, session = {}, web = {}, now = Date.now() }) {
  const L = [], line = (id, state, title, detail = "") => L.push({ id, state, title, detail });
  const have = new Set(bakers.map(b => b.id)), missing = legacyBakers.filter(b => !have.has(b.id));
  if (!legacyBakers.length) line("bakers", "todo", "Bakers from the old admin", "The list of old bakers could not be loaded here.");
  else line("bakers", missing.length ? "fail" : "pass", missing.length ? `${missing.length} baker${missing.length === 1 ? "" : "s"} from the old admin ${missing.length === 1 ? "is" : "are"} not in the new admin` : `All ${legacyBakers.length} bakers from the old admin are in the new admin`, missing.length ? "Missing: " + missing.map(b => b.name).join(", ") + ". Use Import from the old admin." : "");
  const bad = [];
  for (const lp of legacyPosts) { const sp = posts.find(p => p.id === lp.id); if (!sp) bad.push(`${lp.title} (not moved)`); else if (diffPost(lp, sp).length) bad.push(`${lp.title} (differs)`); }
  if (!legacyPosts.length) line("posts", "todo", "Blog posts from the old admin", "The list of old posts could not be loaded here.");
  else line("posts", bad.length ? "fail" : "pass", bad.length ? `${bad.length} old blog post${bad.length === 1 ? "" : "s"} not matching` : `All ${legacyPosts.length} old blog posts are here and match the originals`, bad.join("; "));
  const live = bakers.filter(isLive).length;
  line("snap", !snap ? "fail" : snap.count === live ? "pass" : "fail", !snap ? "The website's baker list has not been published" : snap.count === live ? `The website's baker list is up to date (${live} shown)` : "The website's baker list is out of date", !snap ? "Press Publish to website on the Dashboard." : snap.count === live ? "" : `The website shows ${snap.count} but ${live} should be live. Press Publish to website.`);
  line("security", session.securityOk === true ? "pass" : session.securityOk === false ? "fail" : "todo", session.securityOk === true ? "The security check passed in this visit" : session.securityOk === false ? "The security check found a problem" : "Run the security check in this visit", session.securityOk === null || session.securityOk === undefined ? "Press “Run security check” below." : "");
  line("backup", session.backupAt ? "pass" : "todo", session.backupAt ? "A backup was downloaded in this visit" : "Download a backup in this visit", session.backupAt ? "" : "Press “Download a full backup” above and keep the file safe.");
  if (web.blogUp) { const down = legacyPosts.filter(p => web.blogUp[p.slug] === false); line("blogweb", down.length ? "fail" : "pass", down.length ? `${down.length} old blog address${down.length === 1 ? "" : "es"} did not open` : "All the old blog addresses open on the website", down.map(p => "/blog/" + p.slug + "/").join(", ")); }
  else line("blogweb", "todo", "Old blog addresses open on the website", "Press “Check the website” to test them.");
  if (web.fallbackIds) {
    const want = bakers.filter(isLive).map(b => b.id).sort().join("|"), got = [...web.fallbackIds].sort().join("|"), same = want === got;
    line("fallback", same ? "pass" : "fail", same ? "The backup baker list on the website (bakers.json) matches" : "The backup baker list on the website (bakers.json) is different",
      same ? "" : `It lists ${web.fallbackIds.length} baker${web.fallbackIds.length === 1 ? "" : "s"}; ${live} should be live. It is only used if Firebase cannot be reached. The nightly job refreshes it, or run “Refresh baker backup list” in GitHub, Actions.`);
  }
  else line("fallback", "todo", "The backup baker list on the website (bakers.json) matches", "Press “Check the website” to test it.");
  return L;
}
