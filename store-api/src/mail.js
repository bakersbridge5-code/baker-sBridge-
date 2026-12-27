/* Sends one email over SMTP: from store@bakersbridge.in through Resend, or from the Gmail address if Resend is not connected (see deploy.mjs). */
import { connect } from "cloudflare:sockets";
import { esc, invoiceNo, rupees, sign } from "./util.js";

const b64utf8 = s => { let bin = ""; for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b); return btoa(bin); };
const wrap = s => s.replace(/.{76}/g, "$&\r\n");
/* Mail headers allow at most 75 characters per encoded piece, so long subjects are split. */
const header = s => (s.match(/[^]{1,14}/gu) || [""]).map(x => `=?UTF-8?B?${b64utf8(x)}?=`).join("\r\n ");

export async function sendMail(env, { to, subject, text, html }) {
  if (!env.SMTP_USER || !env.SMTP_PASSWORD) throw new Error("Email is not set up (SMTP_USER, SMTP_PASSWORD).");
  const from = env.MAIL_FROM || env.SMTP_USER;
  const socket = connect({ hostname: env.SMTP_HOST, port: Number(env.SMTP_PORT) }, { secureTransport: env.SMTP_TLS === "off" ? "off" : "on", allowHalfOpen: false });
  const writer = socket.writable.getWriter(), reader = socket.readable.getReader(), dec = new TextDecoder();
  let buf = "", timer;
  const reply = async want => {
    for (;;) {
      const m = /^(?:\d{3}-.*\r\n)*(\d{3}) .*\r\n/.exec(buf);
      if (m) { const all = m[0]; buf = buf.slice(all.length); if (m[1] !== want) throw new Error("Mail server said: " + all.trim().slice(0, 200)); return; }
      const { value, done } = await reader.read();
      if (done) throw new Error("The mail server closed the connection.");
      buf += dec.decode(value, { stream: true });
    }
  };
  const say = async (line, want) => { await writer.write(new TextEncoder().encode(line + "\r\n")); await reply(want); };
  const boundary = "bb" + crypto.randomUUID().replace(/-/g, "");
  const part = (type, body) => `--${boundary}\r\nContent-Type: ${type}; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap(b64utf8(body))}\r\n`;
  const message = [`From: ${header("Baker’s Bridge")} <${from}>`, `To: <${to}>`, `Subject: ${header(subject)}`, `Date: ${new Date().toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: <${crypto.randomUUID()}@${from.split("@")[1]}>`, `Reply-To: <${env.MAIL_REPLY_TO || from}>`, "MIME-Version: 1.0", `Content-Type: multipart/alternative; boundary="${boundary}"`, "", ""].join("\r\n")
    + part("text/plain", text) + part("text/html", html) + `--${boundary}--`;
  const talk = async () => {
    await reply("220");
    await say("EHLO bakersbridge.in", "250");
    await say("AUTH PLAIN " + b64utf8(`\0${env.SMTP_USER}\0${env.SMTP_PASSWORD.replace(/\s/g, "")}`), "235");
    await say(`MAIL FROM:<${from}>`, "250");
    await say(`RCPT TO:<${to}>`, "250");
    await say("DATA", "354");
    await say(message + "\r\n.", "250");
  };
  try {
    await Promise.race([talk(), new Promise((_, no) => { timer = setTimeout(() => no(new Error("The mail server did not answer in time.")), 20000); })]);
  } finally {
    clearTimeout(timer);
    try { await socket.close(); } catch (e) { /* already closed */ }
  }
}

const page = (title, body) => `<!doctype html><html><body style="margin:0;background:#F3EBDD;font-family:Arial,Helvetica,sans-serif;color:#1F1B13">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FBEFDE;border:1px solid #D0C5B5;border-radius:8px">
<tr><td style="background:#0B0B0A;color:#F3EBDD;padding:18px 26px;border-radius:8px 8px 0 0;font-size:18px;font-weight:bold">Baker’s Bridge</td></tr>
<tr><td style="padding:26px;font-size:15px;line-height:1.6"><h1 style="font-family:Georgia,serif;font-weight:normal;font-size:26px;line-height:1.25;margin:0 0 14px">${title}</h1>${body}</td></tr></table>
</td></tr></table></body></html>`;
const button = (url, label) => `<p style="margin:22px 0"><a href="${esc(url)}" style="background:#C7A96B;color:#0B0B0A;text-decoration:none;font-weight:bold;padding:13px 22px;border-radius:4px;display:inline-block">${esc(label)}</a></p>`;

export const LINK_DAYS = 30;

export async function purchaseMail(env, o) {
  const link = `${env.SITE_URL}/store/purchases/#order=${await sign(env, "order", { o: o.id }, LINK_DAYS * 86400)}`;
  const when = new Date(o.paid_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  const rows = [["Product", o.product_title], ["Amount paid", rupees(o.amount)], ["Invoice", invoiceNo(o)], ["Transaction ID", o.payment_id], ["Date", when]];
  return {
    to: o.email, subject: `Your Baker’s Bridge order: ${o.product_title}`,
    text: `Hi ${o.name},\n\nThank you for your purchase. Your payment is confirmed.\n\n${rows.map(r => r.join(": ")).join("\n")}\n\nDownload your file and invoice:\n${link}\n\nThis link works for ${LINK_DAYS} days and is only for you, so please don't forward it. After that, open ${env.SITE_URL}/store/purchases/ and enter this email address to get a new one.\n\nNeed help? Reply to this email.\n\nBaker’s Bridge`,
    html: page("Your payment is confirmed", `<p style="margin:0 0 16px">Hi ${esc(o.name)}, thank you for your purchase.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px">${rows.map(([k, v]) => `<tr><td style="padding:8px 0;border-bottom:1px solid #D0C5B5;color:#655D50">${k}</td><td style="padding:8px 0;border-bottom:1px solid #D0C5B5;text-align:right;font-weight:bold">${esc(v)}</td></tr>`).join("")}</table>
${button(link, "Download your file and invoice")}<p style="margin:0;color:#655D50;font-size:13px">This link works for ${LINK_DAYS} days and is only for you, so please don’t forward it. After that, open My Purchases on our website and enter this email address to get a new one.</p>
<p style="margin:14px 0 0;color:#655D50;font-size:13px">You received this email because you bought this on www.bakersbridge.in. Need help? Reply to this email.</p>`)
  };
}

export async function loginMail(env, email, token) {
  const link = `${env.SITE_URL}/store/purchases/#login=${token}`;
  return {
    to: email, subject: "Open your Baker’s Bridge purchases",
    text: `Open your purchases:\n${link}\n\nThis link works once, for 15 minutes. If you did not ask for it, you can ignore this email.\n\nBaker’s Bridge`,
    html: page("Open your purchases", `<p style="margin:0">Press the button to see everything you bought with this email address.</p>${button(link, "Open My Purchases")}<p style="margin:0;color:#655D50;font-size:13px">This link works once, for 15 minutes. If you did not ask for it, you can ignore this email.</p>`)
  };
}
