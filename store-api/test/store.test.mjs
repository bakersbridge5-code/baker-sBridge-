/* The whole payment-to-download journey against the real server code, a local database and local file store. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { world, addProduct, idToken, hmac, KEYS } from "./fakes.mjs";

let w, guide; const OWNER = idToken("ownerownerowner");
before(async () => { w = await world({ port: 8801 }); guide = await addProduct(w); });
after(async () => { await w?.stop(); });

const forge = (data, key = KEYS.token) => { const b = Buffer.from(JSON.stringify(data)).toString("base64url"); return b + "." + createHmac("sha256", key).update(b).digest("base64url"); };
let n = 0;
const buy = async (email = `buyer${++n}@example.com`, productId = guide.id) => { const r = await w.call("POST", "/orders", { productId, name: "Asha", email }); assert.equal(r.status, 200, JSON.stringify(r.body)); return { ...r.body, email }; };
const verify = (o, p) => w.call("POST", `/orders/${o.orderId}/verify`, { token: o.token, paymentId: p.paymentId, signature: p.signature });
const link = (o, body = { token: o.token }) => w.call("POST", `/orders/${o.orderId}/download`, body);
const status = o => w.call("POST", `/orders/${o.orderId}/status`, { token: o.token });
const adminOrder = async o => (await w.call("GET", "/admin/orders", undefined, { token: OWNER })).body.orders.find(x => x.id === o.orderId);

test("successful payment: verified, emailed once, and the exact file downloads", async () => {
  const o = await buy(), p = w.pay(o.orderId), v = await verify(o, p);
  assert.equal(v.status, 200); assert.equal(v.body.status, "paid"); assert.equal(v.body.paymentId, p.paymentId);
  const l = await link(o); assert.equal(l.status, 200);
  const f = await fetch(l.body.url); assert.equal(f.status, 200);
  assert.match(f.headers.get("content-disposition"), /^attachment; filename="guide\.pdf"/); assert.equal(f.headers.get("content-type"), "application/pdf");
  assert.ok(Buffer.from(await f.arrayBuffer()).equals(guide.bytes));
  const [m] = await w.mailsFor(o.email, 1);
  assert.equal(m.subject, "Your Baker’s Bridge order: Home Bakery Business Starter Guide"); assert.ok(m.plain.includes(p.paymentId) && m.plain.includes("₹150"));
  assert.equal(m.from, "store@example.com"); assert.match(m.raw, /^From: .*<store@example\.com>\r$/m); assert.match(m.raw, /^Reply-To: <help@example\.com>\r$/m);
  const token = /#order=(\S+)/.exec(m.plain)[1];
  assert.equal((await link(o, { token })).status, 200, "the link in the email opens the download");
});

test("failed payment: nothing unlocks, and a second try on the same order can still succeed", async () => {
  const o = await buy(), bad = w.pay(o.orderId, { status: "failed", error_description: "Payment was declined by the bank" });
  await w.hook("payment.failed", bad.payment);
  const s = await status(o); assert.equal(s.body.status, "failed"); assert.match(s.body.error, /declined/);
  assert.equal((await link(o)).status, 403);
  // even a correct signature does not help when Razorpay says the payment failed
  assert.equal((await verify(o, bad)).body.status, "failed"); assert.equal((await link(o)).status, 403);
  assert.equal((await verify(o, w.pay(o.orderId))).body.status, "paid");
  await w.hook("payment.failed", bad.payment);   // the old failure arrives again, late
  assert.equal((await status(o)).body.status, "paid");
});

test("cancelled payment: recorded, locked, and a payment that still goes through later counts", async () => {
  const o = await buy();
  assert.equal((await w.call("POST", `/orders/${o.orderId}/cancel`, { token: o.token })).body.status, "cancelled");
  assert.equal((await link(o)).status, 403);
  await w.hook("payment.captured", w.pay(o.orderId).payment);
  assert.equal((await adminOrder(o)).status, "paid");
  assert.equal((await w.call("POST", `/orders/${o.orderId}/cancel`, { token: o.token })).body.status, "paid", "cancel never undoes a payment");
});

test("duplicate callbacks at the same moment: one purchase, one email", async () => {
  const o = await buy(), p = w.pay(o.orderId), before = (await w.call("GET", "/admin/overview", undefined, { token: OWNER })).body;
  const all = await Promise.all([verify(o, p), verify(o, p), w.hook("payment.captured", p.payment, { id: "evt_same" }), w.hook("payment.captured", p.payment, { id: "evt_same" }), w.hook("order.paid", p.payment)]);
  assert.ok(all.every(r => r.status === 200), JSON.stringify(all.map(r => r.body)));
  assert.equal((await w.hook("payment.captured", p.payment, { id: "evt_same" })).body.duplicate, true);
  await new Promise(r => setTimeout(r, 1500));
  assert.equal((await w.mailsFor(o.email, 1)).length, 1);
  const now = (await w.call("GET", "/admin/overview", undefined, { token: OWNER })).body;
  assert.equal(now.paid - before.paid, 1); assert.equal(now.revenue - before.revenue, 15000);
});

test("invalid signatures are refused (browser and webhook)", async () => {
  const o = await buy(), p = w.pay(o.orderId);
  for (const signature of [undefined, "", "0".repeat(64), hmac("wrong", o.orderId + "|" + p.paymentId)]) assert.equal((await verify(o, { ...p, signature })).status, 400);
  const other = await buy();   // a genuine payment and signature, replayed on a different order
  assert.equal((await verify(other, p)).status, 400); assert.equal((await link(other)).status, 403);
  assert.equal((await w.hook("payment.captured", p.payment, { secret: "wrong" })).status, 400);
  assert.equal((await adminOrder(o)).status, "created"); assert.equal((await adminOrder(o)).paymentId, "");
});

test("a payment of the wrong amount never unlocks the file", async () => {
  const o = await buy(), p = w.pay(o.orderId, { amount: 100 });
  assert.equal((await verify(o, p)).status, 409); assert.equal((await link(o)).status, 403);
});

test("unpaid visitors and other buyers cannot download", async () => {
  const o = await buy(), mine = await buy(); await verify(mine, w.pay(mine.orderId));
  assert.equal((await link(o)).status, 403);
  assert.equal((await link(mine, { token: o.token })).status, 403, "another buyer's token");
  assert.equal((await link(mine, {})).status, 401);
  assert.equal((await link(mine, { token: forge({ o: mine.orderId, t: "order", x: 9e9 }, "guess") })).status, 401, "forged token");
  assert.equal((await fetch(w.url + "/download?t=" + mine.token)).status, 401, "an order token is not a file link");
  assert.equal((await fetch(w.url + "/download?t=" + forge({ o: o.orderId, t: "file", x: 9e9 }))).status, 403, "payment is checked again at download time");
  for (const path of ["/file", `/file/${guide.id}/0`, "/files", "/download"]) assert.ok((await fetch(w.url + path)).status >= 400);
  const pub = JSON.stringify([(await w.call("GET", "/products")).body, (await w.call("GET", "/products/" + guide.id)).body]);
  assert.ok(!/file_|fileId|fileName|guide\.pdf|\/download/.test(pub), "nothing public points at the file");
});

test("expired download link is refused, a fresh one works", async () => {
  const o = await buy(); await verify(o, w.pay(o.orderId));
  const r = await fetch(w.url + "/download?t=" + forge({ o: o.orderId, t: "file", x: Math.floor(Date.now() / 1000) - 1 }));
  assert.equal(r.status, 410); assert.match(await r.text(), /expired/);
  const l = await link(o); assert.equal(l.body.seconds, 300);
  const t = JSON.parse(Buffer.from(new URL(l.body.url).searchParams.get("t").split(".")[0], "base64url")); assert.ok(Math.abs(t.x - Date.now() / 1000 - 300) < 5);
  assert.equal((await fetch(l.body.url)).status, 200);
});

test("refund: access stops at once, even for links already made, and revenue drops", async () => {
  const o = await buy(), p = w.pay(o.orderId); await verify(o, p); const l = await link(o);
  Object.assign(p.payment, { status: "refunded", amount_refunded: 15000 });
  await w.hook("refund.processed", p.payment);
  assert.equal((await status(o)).body.status, "refunded"); assert.equal((await fetch(l.body.url)).status, 403); assert.equal((await link(o)).status, 403);
  p.payment.status = "captured"; p.payment.amount_refunded = 0; await w.hook("payment.captured", p.payment);
  assert.equal((await status(o)).body.status, "refunded", "a late 'captured' message does not undo the refund");
});

test("missed webhook and closed browser: found by the status check and by the 15-minute job", async () => {
  const o = await buy(); w.pay(o.orderId, { status: "authorized" });
  assert.equal((await status(o)).body.status, "paid", "manual-capture payments are captured");
  const lost = await buy(); w.pay(lost.orderId);
  w.sql(`UPDATE orders SET created_at = created_at - 900000 WHERE id = '${lost.orderId}'`);
  await fetch(w.url + "/__scheduled?cron=*");
  assert.equal((await w.mailsFor(lost.email, 1)).length, 1); assert.equal((await adminOrder(lost)).status, "paid");
});

test("My Purchases: one-time email link, only that person's purchases", async () => {
  const o = await buy("Repeat@Example.com"); await verify(o, w.pay(o.orderId)); await w.mailsFor("repeat@example.com", 1);
  assert.deepEqual((await w.call("POST", "/login", { email: "nobody@example.com" })).body, { ok: true });
  assert.deepEqual((await w.call("POST", "/login", { email: "repeat@example.com" })).body, { ok: true });
  const m = (await w.mailsFor("repeat@example.com", 2))[1], token = /#login=(\S+)/.exec(m.plain)[1];
  const s = await w.call("POST", "/login/confirm", { token }); assert.equal(s.status, 200);
  assert.equal((await w.call("POST", "/login/confirm", { token })).status, 410, "the link works once");
  const list = (await w.call("POST", "/purchases", { session: s.body.session })).body.purchases;
  assert.deepEqual(list.map(x => x.orderId), [o.orderId]); assert.ok(list[0].paymentId && list[0].paidAt && list[0].amount === 15000);
  assert.equal((await link(o, { session: s.body.session })).status, 200);
  const other = await buy(); await verify(other, w.pay(other.orderId));
  assert.equal((await link(other, { session: s.body.session })).status, 403);
  assert.equal((await w.call("POST", "/purchases", { session: o.token })).status, 401);
  assert.equal((await w.mailsFor("nobody@example.com", 1, 300)).length, 0);
  for (let i = 0; i < 4; i++) await w.call("POST", "/login", { email: "repeat@example.com" });
  assert.equal((await w.mailsFor("repeat@example.com", 9, 1200)).length, 4, "at most 3 link emails in 15 minutes");
});

test("admin: a large file uploads in parts and downloads unchanged; bad files are refused", async () => {
  const file = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), randomBytes(23 * 1024 * 1024)]);
  const t = await addProduct(w, { title: "Costing Sheets", name: "Costing sheet ₹ “v2”.xlsx", file, price: 9900, category: "Excel Templates" });
  const pub = (await w.call("GET", "/products/" + t.id)).body.product; assert.equal(pub.format, "XLSX"); assert.equal(pub.price, 9900);
  const o = await buy(undefined, t.id); await verify(o, w.pay(o.orderId));
  const f = await fetch((await link(o)).body.url); assert.ok(Buffer.from(await f.arrayBuffer()).equals(file)); assert.match(f.headers.get("content-disposition"), /filename\*=UTF-8''Costing%20sheet%20%E2%82%B9/);
  const up = (name, size) => w.call("POST", `/admin/products/${t.id}/upload`, { name, size }, { token: OWNER });
  assert.equal((await up("virus.exe", 10)).status, 400); assert.equal((await up("a.pdf", 101 * 1024 * 1024)).status, 400); assert.equal((await up("a.pdf", 0)).status, 400);
  const fake = (await up("fake.pdf", 5)).body; assert.equal((await w.call("PUT", `/admin/uploads/${fake.uploadId}/0`, new Uint8Array(5), { token: OWNER })).status, 400);
  assert.equal((await w.call("POST", `/admin/uploads/${fake.uploadId}/finish`, {}, { token: OWNER })).status, 409);
});

test("admin: replacing the file, unpublishing and deleting never take a file away from its buyers", async () => {
  const t = await addProduct(w, { title: "Marketing Plan" }), o = await buy(undefined, t.id); await verify(o, w.pay(o.orderId));
  assert.equal((await w.call("DELETE", "/admin/products/" + t.id, undefined, { token: OWNER })).body.kept, true);
  assert.equal((await w.call("GET", "/products/" + t.id)).status, 404); assert.equal((await w.call("POST", "/orders", { productId: t.id, name: "Asha", email: "x@example.com" })).status, 404);
  assert.equal((await fetch((await link(o)).body.url)).status, 200);
  const u = await addProduct(w, { title: "Unsold", publish: false });
  assert.equal((await w.call("GET", "/products/" + u.id)).status, 404);
  assert.equal((await w.call("DELETE", "/admin/products/" + u.id, undefined, { token: OWNER })).body.kept, false);
});

test("invoice numbers: one per paid order, in sequence, never for unpaid ones", async () => {
  const no = async o => (await status(o)).body.invoiceNo, seq = x => Number(/^TEST\/\d\d-\d\d\/(\d{4})$/.exec(x)[1]);
  const a = await buy(), b = await buy(), c = await buy(); assert.equal(await no(c), "");
  await Promise.all([a, b].map(o => { const p = w.pay(o.orderId); return Promise.all([verify(o, p), verify(o, p)]); }));
  const got = [seq(await no(a)), seq(await no(b))].sort((x, y) => x - y); assert.equal(got[1], got[0] + 1);
  await status(a); assert.ok(got.includes(seq(await no(a)))); const [m] = await w.mailsFor(a.email, 1); assert.ok(m.plain.includes("Invoice: " + await no(a)));
});

test("a payment confirmed several times at once never sends an email without its invoice number", async () => {
  const orders = []; for (let i = 0; i < 12; i++) orders.push(await buy());
  await Promise.all(orders.flatMap(o => { const p = w.pay(o.orderId); return [verify(o, p), verify(o, p), status(o), w.hook("payment.captured", p.payment)]; }));
  const numbers = new Set();
  for (const o of orders) { const no = (await status(o)).body.invoiceNo, mails = await w.mailsFor(o.email, 1); assert.match(no, /^TEST/); numbers.add(no); assert.equal(mails.length, 1); assert.ok(mails[0].plain.includes("Invoice: " + no), o.orderId); }
  assert.equal(numbers.size, orders.length);
});

test("WhatsApp number: optional, tidied, checked, and only the owner gets the buyer's link", async () => {
  const send = phone => w.call("POST", "/orders", { productId: guide.id, name: "Asha", email: "wa@example.com", phone });
  for (const [typed, kept] of [["98765 43210", "919876543210"], ["+91 98765-43210", "919876543210"], ["09876543210", "919876543210"], ["+44 7911 123456", "447911123456"], ["", ""]]) { const r = await send(typed); assert.equal(r.status, 200, typed); assert.equal((await adminOrder(r.body)).phone, kept); }
  for (const x of ["12345", "9876543210&text=hi", "+91 12345 67890", "<b>9876543210</b>"]) assert.equal((await send(x)).body.error, "phone", x);
  const o = await buy(), path = `/admin/orders/${o.orderId}/link`; assert.equal((await w.call("POST", path, {}, { token: OWNER })).status, 400);
  await verify(o, w.pay(o.orderId)); assert.equal((await w.call("POST", path, {})).status, 401);
  const token = /#order=(.+)$/.exec((await w.call("POST", path, {}, { token: OWNER })).body.link)[1]; assert.equal((await link(o, { token })).status, 200);
});

const visit = (step, over = {}) => w.call("POST", "/visits", { visit: "a1b2c3d4e5f6a7b8c9d0e1f2", productId: guide.id, from: "dm", step, ...over });
const path = async token => w.call("GET", "/admin/path?days=30", undefined, { token });
test("click to purchase: steps are kept once, and join the order when the buyer types their details", async () => {
  for (const s of ["open", "open", "buy"]) assert.equal((await visit(s)).status, 200);
  const first = (await path(OWNER)).body.visits.find(v => v.id === "a1b2c3d4e5f6a7b8c9d0e1f2"); assert.equal(first.opens, 2); assert.ok(first.buyAt); assert.equal(first.source, "dm");
  await visit("buy", { from: "google" });
  const o = (await w.call("POST", "/orders", { productId: guide.id, name: "Asha", email: "path@example.com", visit: first.id })).body; await verify(o, w.pay(o.orderId));
  const p = (await path(OWNER)).body, mine = p.orders.find(x => x.email === "path@example.com"), v = p.visits.filter(x => x.id === first.id);
  assert.equal(v.length, 1); assert.equal(v[0].buyAt, first.buyAt); assert.equal(v[0].source, "dm", "the first place is kept"); assert.equal(mine.visit, first.id); assert.ok(mine.paidAt);
});
test("click to purchase: bad input is refused, unknown products are ignored, strangers see nothing", async () => {
  for (const o of [{ visit: "x" }, { from: "<b>" }, { step: "paid" }]) assert.equal((await visit("open", o)).status, 400);
  await visit("open", { visit: "b".repeat(24), productId: "nope" }); assert.ok(!(await path(OWNER)).body.visits.some(v => v.id === "b".repeat(24)));
  const o = (await w.call("POST", "/orders", { productId: guide.id, name: "Asha", email: "novisit@example.com", visit: "<b>" })).body; assert.ok(o.orderId);
  assert.equal((await path(OWNER)).body.orders.find(x => x.email === "novisit@example.com").visit, "");
  for (const t of [undefined, idToken("editoreditored")]) assert.ok([401, 403].includes((await path(t)).status));
});

test("admin is closed to everyone but an active owner", async () => {
  for (const [token, want] of [[undefined, 401], ["a.b.c", 401], [idToken("ownerownerowner").replace("good", "forged"), 401], [idToken("editoreditored"), 403], [idToken("offoffoffoff"), 403], [idToken("strangerstranger"), 403]])
    for (const [m, p] of [["GET", "/admin/orders"], ["GET", "/admin/overview"], ["POST", "/admin/products"], ["DELETE", "/admin/products/" + guide.id]]) assert.equal((await w.call(m, p, m === "POST" ? {} : undefined, { token })).status, want, `${m} ${p}`);
});

test("price comes from the server, and bad input is refused", async () => {
  const send = b => w.call("POST", "/orders", { productId: guide.id, name: "Asha", email: "p@example.com", ...b });
  const cheap = await send({ amount: 100 }); assert.equal(cheap.body.amount, 15000); assert.equal(w.rz.orders.get(cheap.body.orderId).amount, 15000);
  assert.equal((await send({ price: 100 })).status, 409); assert.equal((await send({ email: "a@b\r\nBcc: x@y.com" })).status, 400); assert.equal((await send({ name: "" })).status, 400);
  for (const b of [{ price: 0 }, { price: 150.5 }, { title: "" }, { cover: "javascript:alert(1)" }]) assert.equal((await w.call("PUT", "/admin/products/" + guide.id, { ...guide.product, published: true, ...b }, { token: OWNER })).status, 400);
});

test("Razorpay being down gives a clear message and no purchase", async () => {
  w.rz.down = true; try { const r = await w.call("POST", "/orders", { productId: guide.id, name: "Asha", email: "d@example.com" }); assert.equal(r.status, 502); assert.match(r.body.message, /try again/); } finally { w.rz.down = false; }
});

test("only the Baker's Bridge website may call the server from a browser", async () => {
  const cors = async origin => (await fetch(w.url + "/products", { headers: { Origin: origin } })).headers.get("access-control-allow-origin");
  assert.equal(await cors("https://www.bakersbridge.in"), "https://www.bakersbridge.in"); assert.equal(await cors("https://evil.example"), null);
});

test("too many orders from one place are slowed down", async () => {
  let last; for (let i = 0; i < 62; i++) last = await w.call("POST", "/orders", { productId: guide.id, name: "Asha", email: "many@example.com" });
  assert.equal(last.status, 429);
});

/* ---------- baker enquiries ---------- */
const lead = (ref, over = {}) => w.call("POST", "/leads", { ref, bakerId: "tira-club", kind: "whatsapp", name: "Asha", phone: "98765 43210", need: "1 kg cake", ...over });
const leads = async () => (await w.call("GET", "/admin/leads", undefined, { token: OWNER })).body.leads;
const askLink = async ref => /#t=(\S+)/.exec((await w.call("POST", `/admin/leads/${ref}/ask`, { baker: "Tira Club" }, { token: OWNER })).body.link)[1];

test("a baker enquiry is recorded once, and the customer's answer shows next to the baker's", async () => {
  assert.equal((await lead("BB-AAAAA2")).status, 200); assert.equal((await lead("BB-AAAAA2", { name: "Someone else" })).status, 200);
  const l = (await leads()).filter(x => x.ref === "BB-AAAAA2"); assert.equal(l.length, 1); assert.equal(l[0].name, "Asha"); assert.equal(l[0].phone, "919876543210");
  const token = await askLink("BB-AAAAA2"), seen = (await w.call("POST", "/lead-check", { token })).body;
  assert.equal(seen.baker, "Tira Club"); assert.ok(!JSON.stringify(seen).includes("9876543210"), "the page never shows the number");
  assert.equal((await w.call("POST", "/lead-check/answer", { token, answer: "ordered", amount: 850, note: "Lovely" })).status, 200);
  const r = (await w.call("PUT", "/admin/leads/BB-AAAAA2", { customerSays: "ordered", amount: 850, bakerSays: "no_order", note: "check" }, { token: OWNER })).body;
  assert.equal(r.customerVia, "link", "saving the baker's answer keeps the customer's own answer"); assert.equal(r.customerNote, "Lovely"); assert.equal(r.bakerSays, "no_order"); assert.equal(r.amount, 850);
  const r2 = (await w.call("PUT", "/admin/leads/BB-AAAAA2", { customerSays: "ordered", amount: 850, bakerSays: "ordered", bakerAmount: 500 }, { token: OWNER })).body; assert.equal(r2.bakerAmount, 500); assert.equal(r2.customerVia, "link");
});

test("an enquiry without details counts, but cannot be asked", async () => {
  assert.equal((await lead("BB-AAAAA3", { name: "", phone: "", need: "" })).status, 200);
  assert.equal((await w.call("POST", "/admin/leads/BB-AAAAA3/ask", { baker: "Tira Club" }, { token: OWNER })).status, 400);
  assert.equal((await w.call("DELETE", "/admin/leads/BB-AAAAA3", undefined, { token: OWNER })).status, 200);
  assert.ok(!(await leads()).some(x => x.ref === "BB-AAAAA3"));
});

test("baker enquiries: bad input, forged links and strangers are refused", async () => {
  for (const o of [{ phone: "123" }, { kind: "x" }, { bakerId: "<b>" }]) assert.equal((await lead("BB-AAAAA4", o)).status, 400);
  assert.equal((await lead("nope")).status, 400);
  const x = Math.floor(Date.now() / 1000) + 999;
  for (const token of ["", "a.b", forge({ t: "lead", r: "BB-AAAAA2", b: "Tira Club", x }, "wrong"), forge({ t: "order", r: "BB-AAAAA2", b: "Tira Club", x })]) assert.equal((await w.call("POST", "/lead-check/answer", { token, answer: "ordered" })).status, 401);
  const token = await askLink("BB-AAAAA2"); assert.equal((await w.call("POST", "/lead-check/answer", { token, answer: "ordered", amount: -5 })).status, 400);
  for (const t of [undefined, idToken("editoreditored"), idToken("offoffoffoff")]) assert.ok([401, 403].includes((await w.call("GET", "/admin/leads", undefined, { token: t })).status));
});

/* ---------- online class ---------- */
const signup = (over = {}) => w.call("POST", "/class", { name: "Priya", phone: "98400 11111", city: "Madurai", language: "tamil", learn: "Costing", ...over });
const people = async () => (await w.call("GET", "/admin/class", undefined, { token: OWNER })).body.people;

test("online class: a person is on the list once, and nobody can change their details from the website", async () => {
  const first = await signup(); assert.equal(first.status, 200);
  const again = await signup({ name: "Someone else", phone: "+91 98400-11111", city: "Salem" }); assert.deepEqual(again.body, first.body, "the form does not reveal who has registered");
  const p = (await people()).filter(x => x.phone === "919840011111"); assert.equal(p.length, 1); assert.equal(p[0].name, "Priya"); assert.equal(p[0].city, "Madurai"); assert.equal(p[0].status, ""); assert.ok(p[0].againAt > 0);
});

test("online class: follow-up is saved, and sending another message keeps the person's answer", async () => {
  const path = "/admin/class/919840011111", as = { token: OWNER };
  assert.equal((await w.call("POST", path + "/messaged", {}, as)).body.status, "messaged");
  const r = (await w.call("PUT", path, { status: "joining", note: "Evenings only" }, as)).body; assert.equal(r.status, "joining"); assert.equal(r.note, "Evenings only"); assert.ok(r.messagedAt > 0);
  assert.equal((await w.call("POST", path + "/messaged", {}, as)).body.status, "joining");
  assert.equal((await w.call("PUT", path, { status: "x" }, as)).status, 400);
  assert.equal((await w.call("DELETE", path, undefined, as)).status, 200); assert.equal((await w.call("DELETE", path, undefined, as)).status, 404);
});

test("online class: bad input and strangers are refused", async () => {
  for (const o of [{ name: "" }, { phone: "" }, { phone: "123" }, { language: "x" }]) assert.equal((await signup(o)).status, 400);
  for (const t of [undefined, idToken("editoreditored"), idToken("offoffoffoff")]) for (const [m, p] of [["GET", ""], ["PUT", "/919840011111"], ["DELETE", "/919840011111"], ["POST", "/919840011111/messaged"]])
    assert.ok([401, 403].includes((await w.call(m, "/admin/class" + p, m === "GET" || m === "DELETE" ? undefined : {}, { token: t })).status));
});

/* ---------- customer feedback for bakers ---------- */
const say = (over = {}) => w.call("POST", "/feedback", { bakerId: "tira-test", rating: 5, text: "Very good tiramisu", item: "Tiramisu", name: "Priya", phone: "98400 22222", agree: true, ...over });
const seen = async (id = "tira-test") => (await w.call("GET", "/feedback?baker=" + id)).body.feedback;
const allFeedback = async () => (await w.call("GET", "/admin/feedback", undefined, { token: OWNER })).body.feedback;

test("feedback: it shows only after approval, without the phone number, and can be hidden and deleted", async () => {
  const as = { token: OWNER }; assert.deepEqual((await say({ status: "shown", source: "admin" })).body, { ok: true }); assert.deepEqual(await seen(), []);
  const f = (await allFeedback()).find(x => x.bakerId === "tira-test"); assert.equal(f.status, ""); assert.equal(f.source, "site"); assert.equal(f.phone, "919840022222");
  const path = "/admin/feedback/" + f.id;
  assert.equal((await w.call("POST", path + "/status", { status: "shown" }, as)).body.status, "shown");
  assert.deepEqual(await seen(), [{ rating: 5, text: "Very good tiramisu", item: "Tiramisu", name: "Priya", month: f.givenOn.slice(0, 7) }]); assert.deepEqual(await seen("another-baker"), []);
  assert.equal((await w.call("PUT", path, { bakerId: "tira-test", rating: 5, text: "Best in Chennai", name: "Priya" }, as)).status, 409, "a customer's words cannot be changed");
  assert.equal((await w.call("POST", path + "/status", { status: "x" }, as)).status, 400);
  await w.call("POST", path + "/status", { status: "hidden" }, as); assert.deepEqual(await seen(), []);
  assert.equal((await w.call("DELETE", path, undefined, as)).status, 200); assert.equal((await w.call("DELETE", path, undefined, as)).status, 404);
});

test("feedback: the owner can add what a customer sent, without stars, and correct it", async () => {
  const as = { token: OWNER }, b = { bakerId: "own-test", rating: 0, text: "Semma taste", item: "", name: "Karthik", givenOn: "2026-11-05" };
  const f = (await w.call("POST", "/admin/feedback", b, as)).body; assert.equal(f.status, "shown"); assert.equal(f.source, "admin");
  assert.deepEqual(await seen("own-test"), [{ rating: 0, text: "Semma taste", item: "", name: "Karthik", month: "2026-11" }]);
  assert.equal((await w.call("PUT", "/admin/feedback/" + f.id, { ...b, item: "Brownie" }, as)).body.item, "Brownie");
  for (const o of [{ givenOn: "2026-02-31" }, { givenOn: "2999-01-01" }, { rating: 6 }, { bakerId: "" }]) assert.equal((await w.call("POST", "/admin/feedback", { ...b, ...o }, as)).status, 400);
});

test("feedback: bad input and strangers are refused", async () => {
  for (const o of [{ rating: 0 }, { rating: 6 }, { rating: "5" }, { text: " " }, { name: "" }, { phone: "" }, { phone: "123" }, { agree: false }, { bakerId: "../x" }]) assert.equal((await say(o)).status, 400, JSON.stringify(o));
  assert.equal((await w.call("GET", "/feedback")).status, 400);
  for (const t of [undefined, idToken("editoreditored"), idToken("offoffoffoff")]) for (const [m, p] of [["GET", ""], ["POST", ""], ["PUT", "/abc"], ["DELETE", "/abc"], ["POST", "/abc/status"]])
    assert.ok([401, 403].includes((await w.call(m, "/admin/feedback" + p, m === "GET" || m === "DELETE" ? undefined : {}, { token: t })).status));
});
