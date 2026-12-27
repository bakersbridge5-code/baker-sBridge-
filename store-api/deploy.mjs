/* Puts the store server on Cloudflare. Run by .github/workflows/deploy-store.yml. Safe to run again and again.
   Creates the database and the private file store the first time, then updates the code and the keys. Keys are never printed. */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { randomBytes } from "node:crypto";

const E = process.env, CONFIG = "wrangler.deploy.json", NAME = "bakers-bridge-store";
const run = (args, opt = {}) => execFileSync("npx", ["wrangler", ...args], { encoding: "utf8", stdio: [opt.input === undefined ? "ignore" : "pipe", "pipe", "inherit"], input: opt.input });
/* Reads the list out of an answer, skipping any notices printed around it. */
const list = args => { const t = run(args); return JSON.parse(t.slice(t.search(/^\[/m), t.lastIndexOf("]") + 1)); };
const stop = m => { console.log("::error::" + m); process.exit(1); };
if (!E.CLOUDFLARE_API_TOKEN) stop("CLOUDFLARE_API_TOKEN is missing. See store-api/SETUP.md.");
if (E.RAZORPAY_KEY_ID && !/^rzp_(test|live)_\w+$/.test(E.RAZORPAY_KEY_ID.trim())) stop("RAZORPAY_KEY_ID does not look right. It starts with rzp_test_ or rzp_live_.");

const config = JSON.parse(readFileSync("wrangler.jsonc", "utf8").replace(/^\s*\/\/.*$/gm, ""));
const db = () => list(["d1", "list", "--json"]).find(x => x.name === NAME);
const kv = () => list(["kv", "namespace", "list"]).find(x => x.title === NAME + "-files");
if (!db()) run(["d1", "create", NAME, "--location", "apac"]);
if (!kv()) run(["kv", "namespace", "create", NAME + "-files"]);
// With a Resend key, emails come from store@bakersbridge.in. Without one they come from the Gmail address.
if ((E.RESEND_API_KEY || "").trim()) {
  Object.assign(config.vars, { SMTP_HOST: "smtp.resend.com", MAIL_FROM: "store@bakersbridge.in", MAIL_REPLY_TO: E.SMTP_USER });
  Object.assign(E, { SMTP_USER: "resend", SMTP_PASSWORD: E.RESEND_API_KEY });
}
console.log("Emails are sent from: " + (config.vars.MAIL_FROM || E.SMTP_USER));
config.d1_databases[0].database_id = db().uuid; config.kv_namespaces[0].id = kv().id;
writeFileSync(CONFIG, JSON.stringify(config, null, 2));

run(["d1", "migrations", "apply", "DB", "--remote", "--config", CONFIG]);
const out = run(["deploy", "--config", CONFIG]);

const secrets = {};
for (const k of ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET", "SMTP_USER", "SMTP_PASSWORD"]) if ((E[k] || "").trim()) secrets[k] = E[k].trim(); else console.log(`::warning::${k} is not set yet.`);
// Signs download links. Made once and never shown; changing it would break the links already sent to buyers.
const have = list(["secret", "list", "--config", CONFIG, "--format", "json"]).map(s => s.name);
if (!have.includes("TOKEN_SECRET")) secrets.TOKEN_SECRET = randomBytes(32).toString("hex");
run(["secret", "bulk", "--config", CONFIG], { input: JSON.stringify(secrets) });
rmSync(CONFIG);

const url = (/https:\/\/[\w.-]+\.workers\.dev/.exec(out) || [])[0];
if (!url) stop("Deployed, but no workers.dev address came back. Open Workers & Pages in Cloudflare once to create it, then run this again.");
const line = `Store server: ${url}\nRazorpay webhook address: ${url}/webhook`;
console.log(line); if (E.GITHUB_STEP_SUMMARY) writeFileSync(E.GITHUB_STEP_SUMMARY, line.replace("\n", "\n\n") + "\n");
