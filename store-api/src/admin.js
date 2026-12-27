/* The admin side. Uses the same sign-in and the same admin_users list as the rest of the Baker's Bridge admin. */
import { Oops, clean, invoiceNo, oneLine, mode, sign } from "./util.js";
import { ready, refresh, confirmByEmail } from "./orders.js";
import { LINK_DAYS } from "./mail.js";
import { dropFile, formatOf } from "./files.js";

/* Firestore itself checks the sign-in: it only returns admin_users/{uid} to that same signed-in person, and refuses forged or expired sign-ins. */
export async function needOwner(env, request) {
  const no = new Oops(401, "sign_in", "Please sign in to the admin again.");
  const token = (/^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(request.headers.get("Authorization") || "") || [])[1];
  if (!token) throw no;
  let uid;
  try { uid = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub; } catch (e) { throw no; }
  if (!/^[A-Za-z0-9]{10,64}$/.test(uid || "")) throw no;
  const r = await fetch(`${env.FIRESTORE_API}/v1/projects/${env.FIREBASE_PROJECT}/databases/(default)/documents/admin_users/${uid}`, { headers: { Authorization: "Bearer " + token }, signal: AbortSignal.timeout(10000) });
  if (r.status === 404) throw new Oops(403, "not_owner", "Only an owner can manage the store.");
  if (r.status === 401 || r.status === 403) throw no;
  if (!r.ok) throw new Oops(502, "firebase", "Your admin account could not be checked. Please try again.");
  const f = (await r.json()).fields || {};
  if (f.active?.booleanValue !== true || f.role?.stringValue !== "owner") throw new Oops(403, "not_owner", "Only an owner can manage the store.");
}

const list = s => { try { const a = JSON.parse(s); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
export const publicProduct = p => ({ id: p.id, title: p.title, short: p.short, description: p.description, includes: list(p.includes), audience: list(p.audience), category: p.category, price: p.price, cover: p.cover, previews: list(p.previews), format: formatOf(p.file_name), size: p.file_size });
const adminProduct = p => ({ ...publicProduct(p), published: !!p.published, fileName: p.file_name, sales: p.sales || 0, createdAt: p.created_at, updatedAt: p.updated_at });

const imageOk = u => /^(https:\/\/|\/images\/)[^\s"'<>\\]{3,400}$/.test(u);
function read(body) {
  const lines = (v, n, max) => (Array.isArray(v) ? v : []).map(x => oneLine(x, max)).filter(Boolean).slice(0, n);
  const p = {
    title: oneLine(body.title, 200), short: oneLine(body.short, 400), description: clean(body.description, 8000), includes: lines(body.includes, 20, 200), audience: lines(body.audience, 12, 200),
    category: oneLine(body.category, 100), price: body.price, cover: String(body.cover || "").trim(), previews: (Array.isArray(body.previews) ? body.previews : []).map(x => String(x).trim()).filter(Boolean).slice(0, 6), published: body.published === true
  };
  const bad = (f, m) => { throw new Oops(400, f, m); };
  if (!p.title || p.title.length > 100) bad("title", "Enter a title of up to 100 characters.");
  if (!p.short || p.short.length > 200) bad("short", "Enter a short description of up to 200 characters.");
  if (!p.category || p.category.length > 40) bad("category", "Enter a category of up to 40 characters.");
  if (!Number.isInteger(p.price) || p.price < 100 || p.price > 5000000) bad("price", "Enter a price from ₹1 to ₹50,000.");
  if (p.cover && !imageOk(p.cover) || p.previews.some(x => !imageOk(x))) bad("cover", "Pictures must be uploaded images or https:// links.");
  return p;
}

const WITH_SALES = "SELECT p.*, (SELECT COUNT(*) FROM orders o WHERE o.product_id = p.id AND o.mode = ?1 AND o.status = 'paid') AS sales FROM products p WHERE p.deleted = 0";
const one = async (env, id) => await env.DB.prepare(WITH_SALES + " AND p.id = ?2").bind(mode(env), id).first() || (() => { throw new Oops(404, "no_product", "This product was not found."); })();

export async function listProducts(env) { return { products: (await env.DB.prepare(WITH_SALES + " ORDER BY p.created_at DESC").bind(mode(env)).all()).results.map(adminProduct) }; }

export async function saveProduct(env, id, body) {
  const p = read(body), now = Date.now();
  if (id) {
    const cur = await one(env, id);
    if (p.published && !cur.file_id) throw new Oops(400, "file", "Upload the file before you publish this product.");
    await env.DB.prepare("UPDATE products SET title = ?, short = ?, description = ?, includes = ?, audience = ?, category = ?, price = ?, cover = ?, previews = ?, published = ?, updated_at = ? WHERE id = ?")
      .bind(p.title, p.short, p.description, JSON.stringify(p.includes), JSON.stringify(p.audience), p.category, p.price, p.cover, JSON.stringify(p.previews), p.published ? 1 : 0, now, id).run();
    return adminProduct(await one(env, id));
  }
  // A new product always starts hidden: it has no file yet.
  const base = p.title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "") || "product";
  for (let i = 1; i < 50; i++) {
    const slug = i === 1 ? base : base + "-" + i;
    const r = await env.DB.prepare("INSERT OR IGNORE INTO products (id, title, short, description, includes, audience, category, price, cover, previews, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(slug, p.title, p.short, p.description, JSON.stringify(p.includes), JSON.stringify(p.audience), p.category, p.price, p.cover, JSON.stringify(p.previews), now, now).run();
    if (r.meta.changes) return adminProduct(await one(env, slug));
  }
  throw new Oops(409, "title", "Too many products have this title. Please change it.");
}

export async function deleteProduct(env, id) {
  const p = await one(env, id);
  // Decided inside one statement, so an order made at this very moment is never left without its product.
  const gone = await env.DB.prepare("DELETE FROM products WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM orders WHERE product_id = ?1)").bind(id).run();
  if (gone.meta.changes) { await dropFile(env, p.file_id, p.file_parts); return { kept: false }; }
  await env.DB.prepare("UPDATE products SET deleted = 1, published = 0, updated_at = ? WHERE id = ?").bind(Date.now(), id).run();
  return { kept: true };
}

export async function listOrders(env, before) {
  const [, at, id] = /^(\d+)_(order_\w+)$/.exec(before || "") || [], from = Number(at) || 9e15;
  const { results } = await env.DB.prepare("SELECT * FROM orders WHERE mode = ?1 AND (created_at < ?2 OR (created_at = ?2 AND id < ?3)) ORDER BY created_at DESC, id DESC LIMIT 501").bind(mode(env), from, id || "").all();
  const page = results.slice(0, 500), last = page[page.length - 1];
  return { orders: page.map(adminOrder), next: results.length > 500 ? `${last.created_at}_${last.id}` : "" };
}
const adminOrder = o => ({ id: o.id, product: o.product_title, productId: o.product_id, amount: o.amount, refunded: o.refunded, name: o.name, email: o.email, status: o.status, paymentId: o.payment_id, method: o.method, error: o.error, downloads: o.downloads, emailStatus: o.email_status, createdAt: o.created_at, paidAt: o.paid_at, phone: o.phone, invoiceNo: invoiceNo(o) });

export async function overview(env) {
  const m = mode(env), month = new Date(Date.now() + 19800000); month.setUTCDate(1); month.setUTCHours(0, 0, 0, 0);
  const s = await env.DB.prepare(`SELECT COALESCE(SUM(CASE WHEN paid_at > 0 THEN amount - refunded END), 0) AS revenue, COALESCE(SUM(CASE WHEN paid_at >= ?2 THEN amount - refunded END), 0) AS month,
      COALESCE(SUM(status = 'paid'), 0) AS paid, COALESCE(SUM(status = 'failed'), 0) AS failed, COALESCE(SUM(status IN ('created', 'cancelled')), 0) AS unfinished, COALESCE(SUM(status = 'refunded'), 0) AS refunded FROM orders WHERE mode = ?1`).bind(m, month.getTime() - 19800000).first();
  const hook = await env.DB.prepare("SELECT MAX(at) AS at FROM webhook_events").first(), space = await env.DB.prepare("SELECT COALESCE(SUM(file_size), 0) AS b FROM products").first();
  return { mode: m, ready: ready(env), webhookReady: !!env.RAZORPAY_WEBHOOK_SECRET, emailReady: !!(env.SMTP_USER && env.SMTP_PASSWORD), lastWebhook: hook.at || 0, usedBytes: space.b, ...s };
}

const order = async (env, id) => await env.DB.prepare("SELECT * FROM orders WHERE id = ? AND mode = ?").bind(id, mode(env)).first() || (() => { throw new Oops(404, "no_order", "This purchase was not found."); })();
export async function checkOrder(env, id, ctx) { const o = await refresh(env, await order(env, id)); ctx.waitUntil(confirmByEmail(env, o)); return adminOrder(o); }
/* The buyer's own link, for sending on WhatsApp. It works like the one in the email. */
export async function buyerLink(env, id) {
  const o = await order(env, id);
  if (o.status !== "paid") throw new Oops(400, "not_paid", "Only paid purchases have a download link.");
  return { link: `${env.SITE_URL}/store/purchases/#order=${await sign(env, "order", { o: o.id }, LINK_DAYS * 86400)}` };
}
export async function resendEmail(env, id) {
  const o = await order(env, id);
  if (o.status !== "paid") throw new Oops(400, "not_paid", "Only paid purchases have a download email.");
  if (!await confirmByEmail(env, o, true)) throw new Oops(502, "email", "The email could not be sent. Check the email settings, or try again in 2 minutes.");
  return adminOrder(await order(env, id));
}
