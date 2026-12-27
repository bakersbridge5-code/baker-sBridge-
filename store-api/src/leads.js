/* Baker enquiries: who was sent to which baker, and whether it became an order.
   The website cannot see what happens inside WhatsApp or a call, so an order is confirmed by asking the customer. */
import { Oops, clean, limit, oneLine, open, sign, tidyPhone } from "./util.js";

const KIND = ["whatsapp", "call", "form"], CUSTOMER = ["ordered", "talking", "no_order", "no_reply"], BAKER = ["ordered", "no_order"], ASK_DAYS = 60;
const REF = /^BB-[A-HJ-NP-Z2-9]{6}$/, bad = (f, m) => new Oops(400, f, m);
const rupees = v => { if (v === undefined || v === null || v === "") return 0; if (!Number.isInteger(v) || v < 0 || v > 1000000) throw bad("amount", "Enter the amount in rupees, for example 850."); return v; };
const shape = l => ({ ref: l.ref, bakerId: l.baker_id, kind: l.kind, name: l.name, phone: l.phone, need: l.need, askedAt: l.asked_at, customerSays: l.customer_says, customerVia: l.customer_via, customerAt: l.customer_at, customerNote: l.customer_note, amount: l.amount, bakerSays: l.baker_says, bakerAmount: l.baker_amount, note: l.note, createdAt: l.created_at });
const one = async (env, ref) => await env.DB.prepare("SELECT * FROM leads WHERE ref = ?").bind(ref).first() || (() => { throw new Oops(404, "no_lead", "This enquiry was not found."); })();

/* From the website. The page makes the reference itself, because WhatsApp has to open in the same tap. */
export async function add(env, b, ip) {
  await limit(env, "lead:" + ip, 40, 600);
  const ref = String(b.ref || ""), bakerId = String(b.bakerId || ""), phone = tidyPhone(b.phone);
  if (!REF.test(ref) || !/^[A-Za-z0-9][\w-]{0,99}$/.test(bakerId) || !KIND.includes(b.kind)) throw bad("bad_request", "The request was not understood.");
  if (phone === null) throw bad("phone", "Please enter a valid WhatsApp number.");
  await env.DB.prepare("INSERT OR IGNORE INTO leads (ref, baker_id, kind, name, phone, need, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(ref, bakerId, b.kind, oneLine(b.name, 60), phone, oneLine(b.need, 200), Date.now()).run();
  return { ok: true };
}

/* The customer's own page: only the signed link opens it, and it never shows a phone number. */
export async function check(env, token) {
  const t = await open(env, "lead", token), l = await one(env, t.r);
  return { ref: l.ref, baker: t.b, name: l.name, createdAt: l.created_at, answer: l.customer_says, amount: l.amount };
}
export async function answer(env, b) {
  const t = await open(env, "lead", b.token);
  if (!CUSTOMER.includes(b.answer)) throw bad("answer", "Please choose one of the answers.");
  await limit(env, "lead-answer:" + t.r, 20, 3600);
  const r = await env.DB.prepare("UPDATE leads SET customer_says = ?, customer_via = 'link', customer_at = ?, customer_note = ?, amount = ? WHERE ref = ?")
    .bind(b.answer, Date.now(), clean(b.note, 500), b.answer === "ordered" ? rupees(b.amount) : 0, t.r).run();
  if (!r.meta.changes) await one(env, t.r);
  return { ok: true };
}

/* Admin side */
export async function list(env, before) {
  const [, at, ref] = /^(\d+)_(BB-\w+)$/.exec(before || "") || [];
  const { results } = await env.DB.prepare("SELECT * FROM leads WHERE created_at < ?1 OR (created_at = ?1 AND ref < ?2) ORDER BY created_at DESC, ref DESC LIMIT 1001").bind(Number(at) || 9e15, ref || "").all();
  const page = results.slice(0, 1000), last = page[page.length - 1];
  return { leads: page.map(shape), next: results.length > 1000 ? `${last.created_at}_${last.ref}` : "" };
}
export async function update(env, ref, b) {
  const l = await one(env, ref), says = String(b.customerSays || ""), baker = String(b.bakerSays || "");
  if (says && !CUSTOMER.includes(says) || baker && !BAKER.includes(baker)) throw bad("answer", "Please choose one of the answers.");
  const amount = says === "ordered" ? rupees(b.amount) : 0, bakerAmount = baker === "ordered" ? rupees(b.bakerAmount) : 0, changed = says !== l.customer_says || amount !== l.amount;
  await env.DB.prepare("UPDATE leads SET customer_says = ?, customer_via = ?, customer_at = ?, amount = ?, baker_says = ?, baker_amount = ?, note = ? WHERE ref = ?")
    .bind(says, !says ? "" : changed ? "admin" : l.customer_via, !says ? 0 : changed ? Date.now() : l.customer_at, amount, baker, bakerAmount, clean(b.note, 500), ref).run();
  return shape(await one(env, ref));
}
export async function ask(env, ref, b) {
  const l = await one(env, ref), baker = oneLine(b.baker, 80);
  if (!l.phone) throw bad("phone", "This customer did not leave a number.");
  if (!baker) throw bad("baker", "The baker’s name is missing.");
  await env.DB.prepare("UPDATE leads SET asked_at = ? WHERE ref = ?").bind(Date.now(), ref).run();
  return { link: `${env.SITE_URL}/order-check/#t=${await sign(env, "lead", { r: ref, b: baker }, ASK_DAYS * 86400)}`, lead: shape(await one(env, ref)) };
}
export async function remove(env, ref) { await one(env, ref); await env.DB.prepare("DELETE FROM leads WHERE ref = ?").bind(ref).run(); return { ok: true }; }
