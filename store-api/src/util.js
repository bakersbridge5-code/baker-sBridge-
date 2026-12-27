/* Small shared pieces: errors, signing, signed tokens, rate limits. */
export class Oops extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

const enc = new TextEncoder();
const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const hmacKey = (secret, use) => crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [use]);

export const newId = (n = 16) => b64(crypto.getRandomValues(new Uint8Array(n))).replace(/[-_]/g, "x");

/* Checks a hex HMAC-SHA256 signature (this is how Razorpay signs). crypto.subtle.verify compares in constant time. */
export async function hmacHexOk(secret, message, hex) {
  if (!secret || !/^[0-9a-f]{64}$/i.test(String(hex || ""))) return false;
  const sig = Uint8Array.from(hex.match(/../g), h => parseInt(h, 16));
  return crypto.subtle.verify("HMAC", await hmacKey(secret, "verify"), sig, typeof message === "string" ? enc.encode(message) : message);
}

/* Signed tokens: base64url(JSON).signature. "t" says what the token is for, so one kind can never be used as another. */
export async function sign(env, t, data, seconds) {
  const body = b64(enc.encode(JSON.stringify({ ...data, t, x: Math.floor(Date.now() / 1000) + seconds })));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(env.TOKEN_SECRET, "sign"), enc.encode(body)));
  return body + "." + b64(sig);
}
export async function open(env, t, token) {
  const bad = new Oops(401, "bad_link", "This link is not valid.");
  const [body, sig, more] = String(token || "").split(".");
  if (!body || !sig || more !== undefined) throw bad;
  let data;
  try {
    if (!await crypto.subtle.verify("HMAC", await hmacKey(env.TOKEN_SECRET, "verify"), unb64(sig), enc.encode(body))) throw bad;
    data = JSON.parse(new TextDecoder().decode(unb64(body)));
  } catch (e) { throw bad; }
  if (data.t !== t) throw bad;
  if (data.x < Date.now() / 1000) throw new Oops(410, "expired", "This link has expired.");
  return data;
}

/* At most `max` tries per `seconds` for one key. */
export async function limit(env, key, max, seconds) {
  const now = Date.now();
  const r = await env.DB.prepare(`INSERT INTO limits (key, n, reset_at) VALUES (?1, 1, ?2)
    ON CONFLICT (key) DO UPDATE SET n = CASE WHEN reset_at < ?3 THEN 1 ELSE n + 1 END, reset_at = CASE WHEN reset_at < ?3 THEN ?2 ELSE reset_at END RETURNING n`)
    .bind(key, now + seconds * 1000, now).first();
  if (r.n > max) throw new Oops(429, "slow_down", "Too many tries. Please wait a few minutes and try again.");
}

export const mode = env => /^rzp_live_/.test(env.RAZORPAY_KEY_ID || "") ? "live" : "test";
export const clean = (s, max) => String(s ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, max);
export const oneLine = (s, max) => clean(s, max).replace(/\s+/g, " ");
export const tidyEmail = s => String(s ?? "").trim().toLowerCase();
export const emailOk = s => s.length <= 120 && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(s);
/* A phone number as WhatsApp wants it: digits with the country code. "" when none was given, null when it cannot be right. */
export function tidyPhone(s) {
  const t = String(s ?? "").trim(), d = t.replace(/[\s().-]/g, "");
  if (!d) return "";
  const m = /^(?:\+?91|0)?([6-9]\d{9})$/.exec(d); if (m) return "91" + m[1];
  return /^\+[1-9]\d{7,14}$/.test(d) && !d.startsWith("+91") ? d.slice(1) : null;
}
export const invoiceNo = o => o.invoice_seq ? `${o.mode === "live" ? "BB" : "TEST"}/${o.invoice_fy}/${String(o.invoice_seq).padStart(4, "0")}` : "";
export const rupees = paise => "₹" + (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
