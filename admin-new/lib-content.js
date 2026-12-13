/* Baker's Bridge admin - Phase 3 helpers: roles, enquiries, suppliers and blog posts.
   Pure functions only (no screen code), so they can be tested on their own. */
import { esc, slugify, validDay, istToday, isImageRef } from "./lib.js";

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
  website: "", instagram: "", status: "pending", visible: false, consent: false, note: "", createdAt: 0, updatedAt: 0
});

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
  if (String(f.description || "").length > 600) e.description = "Keep the description under 600 characters.";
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
