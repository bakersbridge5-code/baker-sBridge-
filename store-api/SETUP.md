# Digital Store: setup

The website stays on GitHub Pages. Payments, purchases and the paid files run on a small server on Cloudflare's free plan. The domain does not move.

## 1. Accounts and keys

All keys go in one place: GitHub repository > Settings > Secrets and variables > Actions > New repository secret. Never put a key in a file or a chat.

| Secret name | Where it comes from |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | Cloudflare: sign up free, open **Workers & Pages** once (this creates your workers.dev address), then My Profile > API Tokens > Create Token > Custom token, with Account permissions **Workers Scripts: Edit**, **Workers KV Storage: Edit** and **D1: Edit** |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Razorpay Dashboard > Account & Settings > API Keys. Start in **Test Mode** |
| `RAZORPAY_WEBHOOK_SECRET` | Make up a long random password. The same one goes in step 3 |
| `SMTP_PASSWORD` | For bakersbridge5@gmail.com: Google Account > Security > 2-Step Verification (must be on) > App passwords. Not the normal Gmail password |
| `RESEND_API_KEY` | Optional. From resend.com (free: 100 emails a day), after bakersbridge.in is verified there. Emails then come from store@bakersbridge.in, which keeps them out of spam better. Delete it to go back to Gmail |

## 2. Deploy

GitHub > Actions > **Deploy store server** > Run workflow. The finished run shows the server address. Then connect the website to it:

- `store/config.js`: put the address in `api`
- `admin-new/index.html`: add the address to `connect-src` in the Content-Security-Policy line

## 3. Razorpay

- Account & Settings > Webhooks > Add: the address ending in `/webhook`, the secret from step 1, and the events `payment.captured`, `payment.failed`, `order.paid` and `refund.processed`. Test Mode and Live Mode each need their own webhook.
- Set payment capture to automatic.

## 4. Go live

Test a purchase in Test Mode first. Then replace the two Razorpay keys with the Live ones, add the Live webhook, run the workflow again, and buy one product with real money. Refund it from the Razorpay Dashboard: the download closes by itself. Test purchases never mix with live ones.

## Good to know

- Free limits: 1 GB of files in total (100 MB each) and 100,000 visits to the server a day. Gmail allows about 500 emails a day, Resend 100.
- Refunds are made in the Razorpay Dashboard. The store notices them by itself.
- Changing `TOKEN_SECRET` in Cloudflare breaks every download link already emailed. Buyers can still get a new one from My Purchases.
- `npm test` runs the payment tests. `node test/try-it.mjs` runs the whole store on your computer with pretend payments.
