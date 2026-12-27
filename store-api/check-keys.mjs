/* After a deploy: asks Razorpay and Gmail whether they accept the saved keys. It sends no email, takes no payment and never prints a key. */
import tls from "node:tls";
const { RAZORPAY_KEY_ID: id, RAZORPAY_KEY_SECRET: secret, SMTP_USER: user, SMTP_PASSWORD: pass } = process.env;
let bad = false;
const report = (ok, name, why) => { if (!ok) bad = true; console.log(ok ? `${name}: OK` : `::error::${name}: ${why}`); };

if (id && secret) {
  const r = await fetch("https://api.razorpay.com/v1/orders?count=1", { headers: { Authorization: "Basic " + Buffer.from(`${id}:${secret}`).toString("base64") }, signal: AbortSignal.timeout(20000) }).catch(e => ({ status: e.name }));
  report(r.status === 200, `Razorpay key (${id.startsWith("rzp_live_") ? "live" : "test"} mode)`, `not accepted (${r.status})`);
}

if (user && pass) {
  const answer = await new Promise(done => {
    const s = tls.connect({ host: "smtp.gmail.com", port: 465, servername: "smtp.gmail.com" });
    const send = ["EHLO www.bakersbridge.in", "AUTH PLAIN " + Buffer.from(`\0${user}\0${pass.replace(/\s/g, "")}`).toString("base64"), "QUIT"];
    let text = "", last = "";
    s.setTimeout(20000, () => { s.destroy(); done("no answer"); });
    s.on("error", e => done(e.code || "connection failed"));
    s.on("data", d => {
      text += d;
      if (!/^\d{3} .*\r\n$/m.test(text)) return;
      last = text.trim().split("\r\n").pop().slice(0, 3); text = "";
      if (last === "235" || last[0] === "5") { s.end("QUIT\r\n"); return done(last); }
      s.write(send.shift() + "\r\n");
    });
  });
  report(answer === "235", "Gmail app password", `not accepted (${answer})`);
}
process.exit(bad ? 1 : 0);
