/* Baker's Bridge Digital Store server (Cloudflare Worker): the address book. Every request comes in here. */
import { Oops, mode } from "./util.js";
import * as O from "./orders.js";
import * as V from "./visits.js";
import * as F from "./files.js";
import * as A from "./admin.js";
import * as L from "./leads.js";
import * as C from "./class.js";
import * as B from "./feedback.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
async function body(request) {
  if (Number(request.headers.get("Content-Length") || 0) > 60000) throw new Oops(413, "too_big", "Too much text.");
  try { const b = await request.json(); if (b && typeof b === "object" && !Array.isArray(b)) return b; } catch (e) { /* below */ }
  throw new Oops(400, "bad_request", "The request was not understood.");
}

async function route(request, env, ctx) {
  const url = new URL(request.url), m = request.method, path = url.pathname.replace(/\/+$/, ""), seg = path.slice(1).split("/").map(decodeURIComponent);
  const ip = request.headers.get("CF-Connecting-IP") || "local", at = m + " " + path;

  if (at === "GET /products") {
    const { results } = await env.DB.prepare("SELECT * FROM products WHERE published = 1 AND deleted = 0 AND file_id <> '' ORDER BY created_at DESC").all();
    return json({ open: O.ready(env), test: mode(env) === "test", products: results.map(p => { const { description, includes, audience, previews, ...card } = A.publicProduct(p); return { ...card, includes: includes.slice(0, 3) }; }) });
  }
  if (m === "GET" && seg[0] === "products" && seg.length === 2) {
    const p = await env.DB.prepare("SELECT * FROM products WHERE id = ? AND published = 1 AND deleted = 0 AND file_id <> ''").bind(seg[1]).first();
    if (!p) throw new Oops(404, "no_product", "This product is not available.");
    return json({ open: O.ready(env), test: mode(env) === "test", product: A.publicProduct(p) });
  }
  if (at === "POST /orders") return json(await O.createOrder(env, await body(request), ip));
  if (at === "POST /visits") return json(await V.step(env, await body(request), ip));
  if (m === "POST" && seg[0] === "orders" && seg.length === 3) {
    const b = await body(request);
    if (seg[2] === "verify") return json(await O.verifyPayment(env, seg[1], b, ctx));
    if (seg[2] === "status") return json(await O.orderStatus(env, seg[1], b.token, ctx));
    if (seg[2] === "cancel") return json(await O.cancelOrder(env, seg[1], b.token));
    if (seg[2] === "download") return json(await F.downloadLink(env, seg[1], b, url.origin));
  }
  if (at === "GET /download") return F.download(env, url.searchParams.get("t"), ctx);
  if (at === "POST /login") return json(await O.askLogin(env, await body(request), ip, ctx));
  if (at === "POST /login/confirm") return json(await O.confirmLogin(env, await body(request)));
  if (at === "POST /purchases") return json(await O.purchases(env, (await body(request)).session));
  if (at === "POST /webhook") return json(await O.webhook(env, request, ctx));

  if (at === "POST /leads") return json(await L.add(env, await body(request), ip));
  if (at === "POST /lead-check") return json(await L.check(env, (await body(request)).token));
  if (at === "POST /lead-check/answer") return json(await L.answer(env, await body(request)));

  if (at === "POST /class") return json(await C.register(env, await body(request), ip));

  if (at === "GET /feedback") return json(await B.shown(env, url.searchParams.get("baker")));
  if (at === "POST /feedback") return json(await B.add(env, await body(request), ip));

  if (seg[0] === "admin") {
    await A.needOwner(env, request);
    if (at === "GET /admin/overview") return json(await A.overview(env));
    if (at === "GET /admin/products") return json(await A.listProducts(env));
    if (at === "POST /admin/products") return json(await A.saveProduct(env, "", await body(request)));
    if (at === "GET /admin/orders") return json(await A.listOrders(env, url.searchParams.get("before")));
    if (at === "GET /admin/path") return json(await V.path(env, url.searchParams.get("days")));
    if (seg[1] === "products" && seg.length === 3 && m === "PUT") return json(await A.saveProduct(env, seg[2], await body(request)));
    if (seg[1] === "products" && seg.length === 3 && m === "DELETE") return json(await A.deleteProduct(env, seg[2]));
    if (seg[1] === "products" && seg[3] === "upload" && m === "POST") return json(await F.startUpload(env, seg[2], await body(request)));
    if (seg[1] === "uploads" && seg[3] === "finish" && m === "POST") return json(await F.finishUpload(env, seg[2]));
    if (seg[1] === "uploads" && /^\d{1,2}$/.test(seg[3] || "") && m === "PUT") return json(await F.putPart(env, seg[2], Number(seg[3]), request));
    if (at === "GET /admin/leads") return json(await L.list(env, url.searchParams.get("before")));
    if (seg[1] === "leads" && seg.length === 3 && m === "PUT") return json(await L.update(env, seg[2], await body(request)));
    if (seg[1] === "leads" && seg.length === 3 && m === "DELETE") return json(await L.remove(env, seg[2]));
    if (seg[1] === "leads" && seg[3] === "ask" && m === "POST") return json(await L.ask(env, seg[2], await body(request)));
    if (at === "GET /admin/class") return json(await C.list(env, url.searchParams.get("before")));
    if (seg[1] === "class" && seg.length === 3 && m === "PUT") return json(await C.update(env, seg[2], await body(request)));
    if (seg[1] === "class" && seg.length === 3 && m === "DELETE") return json(await C.remove(env, seg[2]));
    if (seg[1] === "class" && seg[3] === "messaged" && m === "POST") return json(await C.messaged(env, seg[2]));
    if (at === "GET /admin/feedback") return json(await B.list(env, url.searchParams.get("before")));
    if (at === "POST /admin/feedback") return json(await B.addOwn(env, await body(request)));
    if (seg[1] === "feedback" && seg.length === 3 && m === "PUT") return json(await B.edit(env, seg[2], await body(request)));
    if (seg[1] === "feedback" && seg.length === 3 && m === "DELETE") return json(await B.remove(env, seg[2]));
    if (seg[1] === "feedback" && seg[3] === "status" && m === "POST") return json(await B.decide(env, seg[2], await body(request)));
    if (seg[1] === "orders" && seg[3] === "check" && m === "POST") return json(await A.checkOrder(env, seg[2], ctx));
    if (seg[1] === "orders" && seg[3] === "link" && m === "POST") return json(await A.buyerLink(env, seg[2]));
    if (seg[1] === "orders" && seg[3] === "email" && m === "POST") return json(await A.resendEmail(env, seg[2]));
  }
  throw new Oops(404, "not_found", "Not found.");
}

/* A person who opens an old download link in the browser gets a page, not computer text. */
const sorry = (env, e) => new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Download</title><body style="margin:0;background:#F3EBDD;color:#1F1B13;font:16px/1.6 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh"><main style="max-width:440px;padding:24px;text-align:center"><h1 style="font:400 30px Georgia,serif">${e.message}</h1><p>Download links work for 5 minutes. Open My Purchases to get a fresh one.</p><p><a href="${env.SITE_URL}/store/purchases/" style="display:inline-block;background:#0B0B0A;color:#F3EBDD;padding:12px 20px;border-radius:4px;text-decoration:none;font-weight:700">Open My Purchases</a></p></main>`,
  { status: e.status, headers: { "Content-Type": "text/html; charset=utf-8" } });

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get("Origin"), known = origin && env.ALLOWED_ORIGINS.split(",").includes(origin);
    let res;
    if (request.method === "OPTIONS") res = new Response(null, { status: 204 });
    else {
      try { res = await route(request, env, ctx); }
      catch (e) {
        const oops = e instanceof Oops ? e : new Oops(500, "server", "Something went wrong on our side. Please try again.");
        if (oops !== e) console.error(e && e.stack || e);
        res = new URL(request.url).pathname === "/download" ? sorry(env, oops) : json({ error: oops.code, message: oops.message }, oops.status);
      }
    }
    res = new Response(res.body, res);
    const h = res.headers;
    h.set("Cache-Control", "no-store"); h.set("X-Content-Type-Options", "nosniff"); h.set("Referrer-Policy", "no-referrer"); h.set("X-Robots-Tag", "noindex"); h.append("Vary", "Origin");
    if (known) {
      h.set("Access-Control-Allow-Origin", origin);
      h.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE"); h.set("Access-Control-Allow-Headers", "Authorization, Content-Type"); h.set("Access-Control-Max-Age", "86400");
    }
    return res;
  },
  async scheduled(event, env, ctx) { ctx.waitUntil(O.housekeeping(env)); }
};
