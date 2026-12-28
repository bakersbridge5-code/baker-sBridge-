/* The path from link click to purchase. The website reports a step only for visitors who allowed cookies (store/track.js).
   Typed details, payments and downloads come from the orders themselves, so those are complete for everyone. */
import { Oops, limit, mode } from "./util.js";

const KEEP_DAYS = 180, MOST = 5000;
export const visitId = v => /^[a-z0-9]{20,40}$/.test(String(v || "")) ? String(v) : "";

export async function step(env, b, ip) {
  const id = visitId(b.visit), source = String(b.from || "");
  if (!id || !["open", "buy"].includes(b.step) || !/^[a-z0-9-]{0,20}$/.test(source)) throw new Oops(400, "bad_request", "The request was not understood.");
  await limit(env, "visit:" + ip, 300, 600);   // high, because many phones share one address on mobile networks
  const buy = b.step === "buy" ? 1 : 0;
  await env.DB.prepare(`INSERT INTO visits (id, product_id, source, opens, opened_at, buy_at, last_at) SELECT ?1, id, ?3, 1 - ?4, ?5, ?4 * ?5, ?5 FROM products WHERE id = ?2 AND published = 1 AND deleted = 0
      ON CONFLICT (id, product_id) DO UPDATE SET opens = opens + 1 - ?4, buy_at = CASE WHEN buy_at = 0 THEN ?4 * ?5 ELSE buy_at END, last_at = ?5`)
    .bind(id, String(b.productId || ""), source, buy, Date.now()).run();
  return { ok: true };
}

/* For the admin: visits and orders of the last days. The admin page puts them together. */
export async function path(env, days) {
  const n = Math.min(Math.max(parseInt(days, 10) || 30, 1), KEEP_DAYS), since = Date.now() - n * 86400000, m = mode(env);
  const [v, o] = await env.DB.batch([
    env.DB.prepare(`SELECT * FROM visits WHERE last_at >= ?1 OR id IN (SELECT visit FROM orders WHERE mode = ?2 AND created_at >= ?1 AND visit <> '') ORDER BY last_at DESC LIMIT ${MOST}`).bind(since, m),
    env.DB.prepare(`SELECT * FROM orders WHERE mode = ?2 AND created_at >= ?1 ORDER BY created_at DESC LIMIT ${MOST}`).bind(since, m)
  ]);
  return {
    more: v.results.length === MOST || o.results.length === MOST,
    visits: v.results.map(x => ({ id: x.id, productId: x.product_id, source: x.source, opens: x.opens, openedAt: x.opened_at, buyAt: x.buy_at, lastAt: x.last_at })),
    orders: o.results.map(x => ({ visit: x.visit, productId: x.product_id, product: x.product_title, name: x.name, email: x.email, phone: x.phone, status: x.status, amount: x.amount, createdAt: x.created_at, paidAt: x.paid_at, downloads: x.downloads, downloadedAt: x.last_download_at }))
  };
}

export const forgetOld = env => env.DB.prepare("DELETE FROM visits WHERE last_at < ?").bind(Date.now() - KEEP_DAYS * 86400000).run();
