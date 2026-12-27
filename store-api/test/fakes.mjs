/* Stand-ins for the outside world (Razorpay, Firebase, a mail server), and a local copy of the real server code. Used only by the tests and for trying the store on a computer. */
import http from "node:http";
import { spawn, execFileSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SMTPServer } from "smtp-server";

export const KEYS = { id: "rzp_test_abc123", secret: "rzp-secret", hook: "hook-secret", token: "token-secret-for-tests" };
const dir = join(dirname(fileURLToPath(import.meta.url)), ".."), wrangler = join(dir, "node_modules/.bin/wrangler");
const listen = (s, port = 0) => new Promise(r => s.listen(port, "127.0.0.1", () => r((s.address() || s.server.address()).port)));
const rid = p => p + "_" + randomBytes(8).toString("hex").slice(0, 14);
export const hmac = (key, msg) => createHmac("sha256", key).update(msg).digest("hex");

/* A sign-in that looks like a Firebase one. The fake Firestore below knows which are genuine. */
export const idToken = uid => ["x", Buffer.from(JSON.stringify({ sub: uid })).toString("base64url"), "good"].join(".");

export async function world({ port = 8799, origins = "https://www.bakersbridge.in", site = "https://www.bakersbridge.in", vars = {} } = {}) {
  const rz = { orders: new Map(), payments: new Map(), calls: [], down: false, manual: false };
  const admins = { ownerownerowner: { role: "owner", active: true }, editoreditored: { role: "editor", active: true }, offoffoffoff: { role: "owner", active: false } };
  const fake = http.createServer(async (q, s) => {
    let b = ""; for await (const c of q) b += c;
    const send = (code, j) => { s.writeHead(code, { "Content-Type": "application/json" }); s.end(JSON.stringify(j)); };
    const doc = /\/documents\/admin_users\/(\w+)$/.exec(q.url);
    if (doc) {
      if (q.headers.authorization !== "Bearer " + idToken(doc[1])) return send(401, {});
      const a = admins[doc[1]]; return a ? send(200, { fields: { role: { stringValue: a.role }, active: { booleanValue: a.active } } }) : send(404, {});
    }
    rz.calls.push(q.method + " " + q.url);
    if (rz.down) return send(500, { error: { code: "SERVER_ERROR" } });
    if (q.headers.authorization !== "Basic " + Buffer.from(KEYS.id + ":" + KEYS.secret).toString("base64")) return send(401, { error: { description: "Authentication failed" } });
    let m;
    if (q.method === "POST" && q.url === "/v1/orders") { const o = { id: rid("order"), status: "created", ...JSON.parse(b) }; rz.orders.set(o.id, o); return send(200, o); }
    if ((m = /^\/v1\/orders\/(\w+)\/payments$/.exec(q.url))) return send(200, { items: [...rz.payments.values()].filter(p => p.order_id === m[1]) });
    if ((m = /^\/v1\/payments\/(\w+)(\/capture)?$/.exec(q.url)) && rz.payments.has(m[1])) { const p = rz.payments.get(m[1]); if (m[2]) p.status = "captured"; return send(200, p); }
    send(400, { error: { description: "The id provided does not exist" } });
  });
  const fakePort = await listen(fake);
  const mails = [];
  const smtp = new SMTPServer({
    authOptional: false, disabledCommands: ["STARTTLS"], allowInsecureAuth: true, authMethods: ["PLAIN"],
    onAuth: (a, _, cb) => a.password === "mailpass" ? cb(null, { user: a.username }) : cb(new Error("bad login")),
    onData: (st, ses, cb) => { let r = ""; st.on("data", c => r += c); st.on("end", () => { mails.push(readMail(r, ses.envelope)); cb(); }); }
  });
  const smtpPort = await new Promise(r => { const s = smtp.listen(0, "127.0.0.1", () => r(s.address().port)); });

  const state = mkdtempSync(join(tmpdir(), "bb-store-")), env = { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" };
  execFileSync(wrangler, ["d1", "migrations", "apply", "DB", "--local", "--persist-to", state], { cwd: dir, env, stdio: "pipe" });
  const v = { SITE_URL: site, ALLOWED_ORIGINS: origins, RAZORPAY_API: `http://127.0.0.1:${fakePort}`, FIRESTORE_API: `http://127.0.0.1:${fakePort}`, SMTP_HOST: "127.0.0.1", SMTP_PORT: String(smtpPort), SMTP_TLS: "off",
    SMTP_USER: "login", MAIL_FROM: "store@example.com", MAIL_REPLY_TO: "help@example.com", SMTP_PASSWORD: "mailpass", RAZORPAY_KEY_ID: KEYS.id, RAZORPAY_KEY_SECRET: KEYS.secret, RAZORPAY_WEBHOOK_SECRET: KEYS.hook, TOKEN_SECRET: KEYS.token, ...vars };
  const child = spawn(wrangler, ["dev", "--port", String(port), "--ip", "127.0.0.1", "--inspector-port", "0", "--test-scheduled", "--persist-to", state, "--show-interactive-dev-session=false", ...Object.entries(v).flatMap(([k, x]) => ["--var", `${k}:${x}`])], { cwd: dir, env, stdio: ["ignore", "pipe", "pipe"], detached: true });
  let log = ""; child.stdout.on("data", d => log += d); child.stderr.on("data", d => log += d);
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) { try { if ((await fetch(url + "/products")).ok) break; } catch (e) { /* starting */ } if (i > 120) { process.kill(-child.pid, "SIGTERM"); fake.close(); smtp.close(() => {}); throw new Error("The server did not start:\n" + log); } await new Promise(r => setTimeout(r, 250)); }

  const call = async (method, path, body, { token, headers = {} } = {}) => {
    const raw = body instanceof Uint8Array || typeof body === "string";
    const r = await fetch(url + path, { method, headers: { ...(token ? { Authorization: "Bearer " + token } : {}), ...headers }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
    return { status: r.status, headers: r.headers, body: /json/.test(r.headers.get("content-type") || "") ? await r.json() : await r.text() };
  };
  return {
    url, call, rz, mails, sql: q => execFileSync(wrangler, ["d1", "execute", "DB", "--local", "--persist-to", state, "--command", q], { cwd: dir, env, stdio: "pipe" }), log: () => log,
    /* What happens inside the Razorpay window: a payment appears on the order, and the browser gets a signature if it worked. */
    pay(orderId, over = {}) {
      const o = rz.orders.get(orderId), p = { id: rid("pay"), order_id: orderId, amount: o.amount, currency: "INR", status: "captured", method: "upi", amount_refunded: 0, ...over };
      rz.payments.set(p.id, p); return { paymentId: p.id, signature: hmac(KEYS.secret, orderId + "|" + p.id), payment: p };
    },
    hook(event, payment, { id = rid("evt"), secret = KEYS.hook } = {}) {
      const b = JSON.stringify({ event, payload: { payment: { entity: payment } } });
      return call("POST", "/webhook", b, { headers: { "X-Razorpay-Signature": hmac(secret, b), "x-razorpay-event-id": id } });
    },
    async mailsFor(to, n, ms = 6000) { const t = Date.now(); for (;;) { const m = mails.filter(x => x.to === to); if (m.length >= n || Date.now() - t > ms) return m; await new Promise(r => setTimeout(r, 60)); } },
    async stop() { try { process.kill(-child.pid, "SIGTERM"); } catch (e) { /* gone */ } fake.close(); smtp.close(() => {}); await new Promise(r => setTimeout(r, 500)); rmSync(state, { recursive: true, force: true }); }
  };
}

function readMail(raw, envelope) {
  const parts = [...raw.matchAll(/Content-Type: text\/(plain|html)[^]*?\r\n\r\n([^]*?)\r\n--/g)].map(m => [m[1], Buffer.from(m[2], "base64").toString()]);
  const subject = [...(/^Subject: ([^]*?)\r\n(?! )/m.exec(raw) || [, ""])[1].matchAll(/=\?UTF-8\?B\?(.*?)\?=/g)].map(m => Buffer.from(m[1], "base64").toString()).join("");
  return { from: envelope.mailFrom.address, to: envelope.rcptTo[0].address, subject, raw, ...Object.fromEntries(parts) };
}

export async function addProduct(w, { file, name = "guide.pdf", publish = true, token = idToken("ownerownerowner"), ...over } = {}) {
  const p = { title: "Home Bakery Business Starter Guide", short: "A practical guide to starting a home bakery.", description: "Long text.\n\nMore.", includes: ["40-page guide", "Checklist"], audience: ["New home bakers"], category: "PDF Guides", price: 15000, cover: "/images/og-cover.jpg", previews: [], ...over };
  const made = (await w.call("POST", "/admin/products", p, { token })).body, bytes = file || Buffer.concat([Buffer.from("%PDF-1.7\n"), randomBytes(5000)]);
  const up = (await w.call("POST", `/admin/products/${made.id}/upload`, { name, size: bytes.length }, { token })).body;
  for (let n = 0; n < up.parts; n++) { const r = await w.call("PUT", `/admin/uploads/${up.uploadId}/${n}`, new Uint8Array(bytes.subarray(n * up.partSize, (n + 1) * up.partSize)), { token }); if (r.status !== 200) throw new Error(JSON.stringify(r.body)); }
  const f = await w.call("POST", `/admin/uploads/${up.uploadId}/finish`, {}, { token }); if (f.status !== 200) throw new Error(JSON.stringify(f.body));
  if (publish) await w.call("PUT", "/admin/products/" + made.id, { ...p, published: true }, { token });
  return { id: made.id, bytes, product: p };
}
