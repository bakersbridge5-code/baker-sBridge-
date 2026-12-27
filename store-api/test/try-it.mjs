/* Try the whole store on your own computer, with a pretend Razorpay, pretend emails and a pretend admin sign-in. No real money or accounts.
   Needs Ruby with jekyll 3.10. Run:  node test/try-it.mjs   then open http://127.0.0.1:4100/store/ */
import http from "node:http";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { world, addProduct } from "./fakes.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../.."), MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".woff2": "font/woff2", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };

/* A pretend payment window with the same doors as Razorpay's: pay, fail, close. */
const checkout = `window.Razorpay=function(o){var f=[];this.on=function(e,h){if(e==="payment.failed")f.push(h)};this.open=function(){
var d=document.createElement("dialog");d.id="fakepay";d.innerHTML="<p>Practice payment: "+o.amount/100+" "+o.currency+"</p><button data-a=ok>Pay</button> <button data-a=fail>Fail</button> <button data-a=close>Close</button>";document.body.appendChild(d);d.showModal();
d.onclick=function(e){var a=e.target.dataset.a;if(!a)return;if(a==="close"){d.remove();o.modal.ondismiss();return}
fetch("/__pay?order="+o.order_id+"&how="+a).then(function(r){return r.json()}).then(function(p){if(a==="ok"){d.remove();o.handler({razorpay_payment_id:p.paymentId,razorpay_order_id:o.order_id,razorpay_signature:p.signature})}else f.forEach(function(h){h({error:{description:"Payment was declined by the bank"}})})})}}};`;

export async function start({ sitePort = 4100, port = 8799 } = {}) {
  const site = `http://127.0.0.1:${sitePort}`, out = mkdtempSync(join(tmpdir(), "bb-site-"));
  const w = await world({ port, origins: site, site });
  execFileSync("jekyll", ["build", "-q", "-s", root, "-d", out], { stdio: "inherit", env: { ...process.env, LANG: "C.UTF-8" } });
  writeFileSync(join(out, "store/config.js"), `window.BB_STORE={api:"${w.url}"};`);
  const edit = (f, fn) => writeFileSync(join(out, f), fn(readFileSync(join(out, f), "utf8")));
  edit("store/store.js", s => s.replace("https://checkout.razorpay.com/v1/checkout.js", "/__checkout.js"));
  edit("admin-new/index.html", s => s.replace("connect-src 'self'", "connect-src 'self' " + w.url));
  const server = http.createServer((q, s) => {
    const u = new URL(q.url, site); let f = join(out, normalize(decodeURIComponent(u.pathname)));
    if (u.pathname === "/__checkout.js") { s.writeHead(200, { "Content-Type": MIME[".js"] }); return s.end(checkout); }
    if (u.pathname === "/__pay") { const id = u.searchParams.get("order"), p = w.pay(id, u.searchParams.get("how") === "ok" ? {} : { status: "failed", error_description: "Payment was declined by the bank" }); s.writeHead(200, { "Content-Type": MIME[".json"] }); return s.end(JSON.stringify({ paymentId: p.paymentId, signature: p.signature })); }
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    if (!existsSync(f)) { s.writeHead(404); return s.end("not found"); }
    s.writeHead(200, { "Content-Type": MIME[extname(f)] || "application/octet-stream", "Cache-Control": "no-store" }); s.end(readFileSync(f));
  });
  await new Promise(r => server.listen(sitePort, "127.0.0.1", r));
  return { site, w, stop: async () => { server.closeAllConnections(); server.close(); await w.stop(); } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await start(); await addProduct(s.w); console.log("Open " + s.site + "/store/   (Ctrl+C to stop)");
  process.on("SIGINT", async () => { await s.stop(); process.exit(); });
}
