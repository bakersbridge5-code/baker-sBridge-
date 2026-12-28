/* Payments. Razorpay is always asked directly what happened to a payment: nothing the browser says is trusted on its own. */
import { Oops, hmacHexOk, sign, open, limit, mode, newId, oneLine, tidyEmail, emailOk, tidyPhone, invoiceNo, rupees } from "./util.js";
import { visitId, forgetOld } from "./visits.js";
import { sendMail, purchaseMail, loginMail } from "./mail.js";

/* ---------- Razorpay ---------- */
async function razorpay(env, method, path, body) {
  let r;
  try {
    r = await fetch(env.RAZORPAY_API + "/v1" + path, {
      method, signal: AbortSignal.timeout(12000),
      headers: { Authorization: "Basic " + btoa(env.RAZORPAY_KEY_ID + ":" + env.RAZORPAY_KEY_SECRET), "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined
    });
  } catch (e) { throw new Oops(502, "gateway_down", "The payment service is not answering. Please try again in a minute."); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.error("razorpay", method, path, r.status, JSON.stringify(j.error || {}));
    throw new Oops(502, "gateway_error", "The payment service refused the request. Please try again, or contact us on WhatsApp.");
  }
  return j;
}
export const ready = env => !!(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET && env.TOKEN_SECRET);
const needReady = env => { if (!ready(env)) throw new Oops(503, "not_ready", "The store is not open yet."); };
const getOrder = (env, id) => env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(String(id)).first();

/* ---------- buying ---------- */
export async function createOrder(env, body, ip) {
  needReady(env);
  const name = oneLine(body.name, 80), email = tidyEmail(body.email), phone = tidyPhone(body.phone);
  if (name.length < 2) throw new Oops(400, "name", "Please enter your name.");
  if (!emailOk(email)) throw new Oops(400, "email", "Please check your email address.");
  if (phone === null) throw new Oops(400, "phone", "Please check your WhatsApp number, or leave it empty.");
  await limit(env, "order:" + ip, 60, 600);
  const p = await env.DB.prepare("SELECT * FROM products WHERE id = ? AND published = 1 AND deleted = 0").bind(String(body.productId || "")).first();
  if (!p || !p.file_id) throw new Oops(404, "no_product", "This product is not available any more.");
  if (body.price !== undefined && body.price !== p.price) throw new Oops(409, "price_changed", `The price is now ${rupees(p.price)}. Please reload the page to see it.`);
  const rz = await razorpay(env, "POST", "/orders", { amount: p.price, currency: "INR", receipt: "bb_" + newId(12), notes: { product_id: p.id, source: "digital-store" } });
  if (!/^order_\w+$/.test(rz.id || "") || rz.amount !== p.price) throw new Oops(502, "gateway_error", "The payment service gave an unexpected answer. Please try again.");
  // Saved only if the product still exists, so nobody can pay for something that was deleted a moment ago.
  const saved = await env.DB.prepare("INSERT INTO orders (id, mode, product_id, product_title, amount, name, email, phone, visit, status, created_at) SELECT ?, ?, id, title, ?, ?, ?, ?, ?, 'created', ? FROM products WHERE id = ? AND published = 1 AND deleted = 0")
    .bind(rz.id, mode(env), p.price, name, email, phone, visitId(body.visit), Date.now(), p.id).run();
  if (!saved.meta.changes) throw new Oops(404, "no_product", "This product is not available any more.");
  return { orderId: rz.id, amount: p.price, currency: "INR", keyId: env.RAZORPAY_KEY_ID, title: p.title, token: await sign(env, "order", { o: rz.id }, 30 * 86400) };
}

/* "26-27" for 1 April 2026 to 31 March 2027, Indian time. */
const financialYear = ms => { const d = new Date(ms + 19800000), y = d.getUTCFullYear() - (d.getUTCMonth() < 3 ? 1 : 0); return `${String(y).slice(2)}-${String(y + 1).slice(2)}`; };

/* Applies what Razorpay says about one payment to our order. Safe to run any number of times, in any order. */
async function apply(env, order, payment) {
  if (payment.order_id !== order.id) throw new Oops(400, "mismatch", "This payment belongs to another order.");
  if (payment.status === "authorized") {
    // Normally Razorpay captures by itself. If the account is set to manual capture, the money is collected here.
    try { payment = await razorpay(env, "POST", `/payments/${payment.id}/capture`, { amount: payment.amount, currency: payment.currency }); }
    catch (e) { payment = await razorpay(env, "GET", `/payments/${payment.id}`); }
  }
  const now = Date.now();
  if (payment.status === "captured" || payment.status === "refunded") {
    if (payment.amount !== order.amount || payment.currency !== "INR") {
      console.error("amount mismatch", order.id, payment.id, payment.amount, order.amount);
      throw new Oops(409, "mismatch", "The amount paid does not match this order. Please contact us.");
    }
    const refunded = Math.min(payment.amount_refunded || 0, order.amount), full = payment.status === "refunded" || refunded >= order.amount;
    const fy = financialYear(now);
    // Both steps are saved together, so nobody (another callback, or the email) can see a paid order that has no invoice number yet.
    // Each step is one statement, so two callbacks at the same moment cannot both count. A refunded order never goes back to paid.
    await env.DB.batch([env.DB.prepare(`UPDATE orders SET status = CASE WHEN status = 'refunded' OR ?2 = 1 THEN 'refunded' ELSE 'paid' END,
        payment_id = CASE WHEN payment_id = '' THEN ?3 ELSE payment_id END, method = ?4, error = '', refunded = MAX(refunded, ?5), paid_at = CASE WHEN paid_at = 0 THEN ?6 ELSE paid_at END
      WHERE id = ?1 AND (payment_id = '' OR payment_id = ?3)`)
      .bind(order.id, full ? 1 : 0, payment.id, String(payment.method || ""), full ? order.amount : refunded, now),
    // The next invoice number, taken once and in one statement, so two payments at the same moment never share one.
    env.DB.prepare("UPDATE orders SET invoice_fy = ?2, invoice_seq = (SELECT COALESCE(MAX(invoice_seq), 0) + 1 FROM orders WHERE mode = ?3 AND invoice_fy = ?2) WHERE id = ?1 AND paid_at > 0 AND invoice_seq = 0")
      .bind(order.id, fy, order.mode)]);
  } else if (payment.status === "failed") {
    await env.DB.prepare("UPDATE orders SET status = 'failed', method = ?2, error = ?3 WHERE id = ?1 AND status IN ('created', 'cancelled', 'failed')")
      .bind(order.id, String(payment.method || ""), oneLine(payment.error_description || "The payment failed.", 200)).run();
  }
  return getOrder(env, order.id);
}

/* Asks Razorpay for every payment made against an order (used when the browser closed too early or a webhook was missed). */
export async function refresh(env, order) {
  const { items = [] } = await razorpay(env, "GET", `/orders/${order.id}/payments`);
  const best = ["captured", "refunded", "authorized", "failed"].map(s => items.find(p => p.status === s && (s !== "captured" || !order.payment_id || p.id === order.payment_id))).find(Boolean);
  return best ? apply(env, order, best) : order;
}

/* Sends the confirmation email exactly once, however many callbacks arrive. A failed send is tried again later (at most 4 times). */
export async function confirmByEmail(env, order, force = false) {
  if (order.status !== "paid") return false;
  const now = Date.now();
  const got = await env.DB.prepare(`UPDATE orders SET email_status = 'sending', email_at = ?2, email_tries = email_tries + 1 WHERE id = ?1 AND status = 'paid'
      AND (email_status = '' OR (email_status = 'sending' AND email_at < ?3) OR (email_status = 'failed' AND email_tries < 4) OR (?4 = 1 AND email_status <> 'sending')) RETURNING id`)
    .bind(order.id, now, now - 120000, force ? 1 : 0).first();
  if (!got) return false;
  let ok = true;
  try { await sendMail(env, await purchaseMail(env, order)); } catch (e) { ok = false; console.error("email", order.id, String(e && e.message || e)); }
  await env.DB.prepare("UPDATE orders SET email_status = ? WHERE id = ?").bind(ok ? "sent" : "failed", order.id).run();
  return ok;
}

export const publicOrder = o => ({ orderId: o.id, productId: o.product_id, title: o.product_title, amount: o.amount, refunded: o.refunded, status: o.status, paymentId: o.payment_id, error: o.status === "failed" ? o.error : "", createdAt: o.created_at, paidAt: o.paid_at, invoiceNo: invoiceNo(o), method: o.method, name: o.name, email: o.email, phone: o.phone });

async function byToken(env, id, token) {
  const t = await open(env, "order", token);
  if (t.o !== id) throw new Oops(403, "not_yours", "This purchase belongs to someone else.");
  const o = await getOrder(env, id);
  if (!o) throw new Oops(404, "no_order", "This purchase was not found.");
  return o;
}

export async function verifyPayment(env, id, body, ctx) {
  needReady(env);
  let o = await byToken(env, id, body.token);
  const pid = String(body.paymentId || "");
  if (!/^pay_\w+$/.test(pid) || !await hmacHexOk(env.RAZORPAY_KEY_SECRET, o.id + "|" + pid, body.signature))
    throw new Oops(400, "bad_signature", "This payment could not be verified. If money left your account, contact us with your order number and we will check it.");
  if (o.status !== "paid" && o.status !== "refunded") o = await apply(env, o, await razorpay(env, "GET", "/payments/" + pid));
  ctx.waitUntil(confirmByEmail(env, o));
  return publicOrder(o);
}

export async function orderStatus(env, id, token, ctx) {
  let o = await byToken(env, id, token);
  if (["created", "cancelled", "failed"].includes(o.status) && ready(env) && o.mode === mode(env)) {
    await limit(env, "status:" + id, 40, 600);
    o = await refresh(env, o); ctx.waitUntil(confirmByEmail(env, o));
  }
  return publicOrder(o);
}

export async function cancelOrder(env, id, token) {
  const o = await byToken(env, id, token);
  await env.DB.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ? AND status = 'created'").bind(o.id).run();
  return publicOrder(await getOrder(env, id));
}

/* ---------- webhook ---------- */
export async function webhook(env, request, ctx) {
  const raw = new Uint8Array(await request.arrayBuffer());
  if (!env.RAZORPAY_WEBHOOK_SECRET || !await hmacHexOk(env.RAZORPAY_WEBHOOK_SECRET, raw, request.headers.get("X-Razorpay-Signature"))) throw new Oops(400, "bad_signature", "Bad signature.");
  const ev = JSON.parse(new TextDecoder().decode(raw)), eventId = String(request.headers.get("x-razorpay-event-id") || "").slice(0, 100);
  if (eventId && await env.DB.prepare("SELECT 1 FROM webhook_events WHERE id = ?").bind(eventId).first()) return { ok: true, duplicate: true };
  const pay = ev.payload?.payment?.entity, pid = pay?.id || ev.payload?.refund?.entity?.payment_id;
  if (/^pay_\w+$/.test(pid || "")) {
    let o = pay?.order_id ? await getOrder(env, pay.order_id) : await env.DB.prepare("SELECT * FROM orders WHERE payment_id = ?").bind(pid).first();
    // Payments made elsewhere on the same Razorpay account (payment links, invoices) are not ours to handle.
    if (o && o.mode === mode(env)) { o = await apply(env, o, await razorpay(env, "GET", "/payments/" + pid)); ctx.waitUntil(confirmByEmail(env, o)); }
  }
  // Written last: if anything above failed, Razorpay sends the same event again and it is handled then.
  await env.DB.prepare("INSERT OR IGNORE INTO webhook_events (id, event, at) VALUES (?, ?, ?)").bind(eventId || newId(), String(ev.event || ""), Date.now()).run();
  return { ok: true };
}

/* ---------- My Purchases ---------- */
export async function askLogin(env, body, ip, ctx) {
  needReady(env);
  const email = tidyEmail(body.email);
  if (!emailOk(email)) throw new Oops(400, "email", "Please check your email address.");
  await limit(env, "login-ip:" + ip, 10, 900);
  // The answer is always the same, so nobody can use this form to find out who bought something.
  ctx.waitUntil((async () => {
    try {
      await limit(env, "login:" + email, 3, 900);
      if (!await env.DB.prepare("SELECT 1 FROM orders WHERE email = ? AND mode = ? AND paid_at > 0").bind(email, mode(env)).first()) return;
      await sendMail(env, await loginMail(env, email, await sign(env, "login", { e: email, n: newId() }, 900)));
    } catch (e) { console.error("login email", String(e && e.message || e)); }
  })());
  return { ok: true };
}
export async function confirmLogin(env, body) {
  const t = await open(env, "login", body.token);
  const r = await env.DB.prepare("INSERT OR IGNORE INTO used_links (id, expires_at) VALUES (?, ?)").bind(t.n, t.x * 1000).run();
  if (!r.meta.changes) throw new Oops(410, "used", "This link was already used. Ask for a new one.");
  return { email: t.e, session: await sign(env, "session", { e: t.e }, 30 * 86400) };
}
export async function purchases(env, session) {
  const t = await open(env, "session", session);
  const { results } = await env.DB.prepare("SELECT * FROM orders WHERE email = ? AND mode = ? AND paid_at > 0 ORDER BY paid_at DESC LIMIT 200").bind(t.e, mode(env)).all();
  return { email: t.e, purchases: results.map(publicOrder) };
}
/* Who is asking: the holder of this order's own link, or someone signed in with the email that bought it. */
export async function buyerOrder(env, id, body) {
  if (body.token) return byToken(env, id, body.token);
  const t = await open(env, "session", body.session), o = await getOrder(env, id);
  if (!o || o.email !== t.e) throw new Oops(403, "not_yours", "This purchase belongs to someone else.");
  return o;
}

/* ---------- every 15 minutes ---------- */
export async function housekeeping(env) {
  const now = Date.now();
  if (ready(env)) {
    // Orders left open in the last day: check with Razorpay in case both the browser and the webhook missed the payment.
    const { results } = await env.DB.prepare("SELECT * FROM orders WHERE mode = ? AND status IN ('created', 'cancelled', 'failed') AND created_at BETWEEN ? AND ? ORDER BY RANDOM() LIMIT 12").bind(mode(env), now - 86400000, now - 600000).all();
    for (const o of results) { try { await confirmByEmail(env, await refresh(env, o)); } catch (e) { console.error("recheck", o.id, String(e)); } }
    const mails = await env.DB.prepare("SELECT * FROM orders WHERE mode = ? AND status = 'paid' AND email_status <> 'sent' AND email_tries < 4 AND paid_at BETWEEN ? AND ? LIMIT 5").bind(mode(env), now - 3 * 86400000, now - 60000).all();
    for (const o of mails.results) await confirmByEmail(env, o);
  }
  await forgetOld(env);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM limits WHERE reset_at < ?").bind(now), env.DB.prepare("DELETE FROM used_links WHERE expires_at < ?").bind(now),
    env.DB.prepare("DELETE FROM webhook_events WHERE at < ?").bind(now - 30 * 86400000)
  ]);
}
