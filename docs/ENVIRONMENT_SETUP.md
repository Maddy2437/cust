# Local setup and hosting
Use Node 24 and npm. Run npm ci, copy .env.example to ignored .env.local, then npm run dev -- --port 5173. Restart after changing env. Both apps require the same VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY from a dedicated store Supabase project. Use a modern publishable key. VITE_RAZORPAY_KEY_ID is reserved for future checkout and may stay blank. All VITE_ values reach browsers. Never commit real configuration. Keep privileged Supabase credentials and future Razorpay secrets in trusted function secrets.

Target clothing-store-prod (chnfvvtfvcccleyqvhap, eu-west-1). Set VITE_SUPABASE_URL=https://chnfvvtfvcccleyqvhap.supabase.co and get the publishable key from this project’s API Keys page. Use only ignored .env.local and scoped hosting variables. Both development apps were configured in the working environment. No keys are in Git. Never connect unrelated projects. Database migrations are already applied.

Hosted Auth requires verified email. Anonymous sign-in and TOTP are enabled. Review abuse protection before launch. The allowlist includes http://localhost:5173/login, http://localhost:5173/reset and http://localhost:5174. No production domain has been verified. Do not add broad wildcard redirects. Confirm the production site URL before sending email. PKCE links must be opened in the requesting browser. Local config.jsonc does not update hosted settings. Use separate browser profiles for customer and staff tests.

Import Maddy2437/cust separately through Vercel GitHub integration. Use repository root, main production branch, Vite, npm ci, npm run build and dist. Configure the two public variables separately in each project. Keep previews on test data. SPA fallback lives in vercel.json. Confirm direct route refresh before release. No deployment is required for local checks.

First administrator email marker: `[ADMIN_EMAIL_PLACEHOLDER]`. This is documentation only. See [provisioning](SECURITY.md). No browser environment variable controls membership.


## Day 4 storefront display configuration
All of these variables are optional PUBLIC text. Do not put secrets or private business information in them.
| Variable | Usage |
|---|---|
| VITE_STORE_NAME | Fallback replaceable brand name (Storefront by default) |
| VITE_STORE_SUPPORT_EMAIL | Contact fallback |
| VITE_STORE_SHIPPING_NOTICE | Shipping copy fallback |
| VITE_STORE_RETURNS_NOTICE | Owner-approved return/refund copy |
| VITE_STORE_ANNOUNCEMENT | Optional announcement bar, hidden when empty |
| VITE_STORE_PROMOTION_TITLE / VITE_STORE_PROMOTION_COPY | Optional promotional banner copy; default neutral browsing invitation |

The existing public string store_settings keys store_name/support_email/shipping_notice take precedence over corresponding environment fallback values. No fake offers or contact links. Configure policy content and confirm verified production Vercel domain before live Auth redirects. Current Vercel integration returned no matching connected projects. The Supabase project is Free; leaked password protection requires Pro or above. No subscription or auth setting changes were made.


## Day 5 shopping tests and deployment
No new browser environment variables are required. Both shopping migrations were applied to clothing-store-prod and the local filenames match actual hosted history. Keep `.env.local` ignored, never embed service-role credentials. The same-browser transfer capability needs browser localStorage and PKCE confirmation; test with an authorized existing guest and confirmed account only after a real catalog is available. No temporary real accounts or fixtures on hosted Supabase. Production Vercel redirect configuration, actual auth email lifecycle, CLI linking and staff Storage validation remain pending.

Local commands: use Node 24, npm ci, npm run typecheck, npm run lint, npm run build. For isolated database tests install @electric-sql/pglite@0.6.4 in a disposable directory and make it resolvable by the test scripts (or copy them to that directory); pass all migrations in timestamp order. For browser tests use Python Playwright and a local Chromium binary via CHROMIUM. Run `python tests/shopping.py` from cust; it intercepts only shopping.invalid and uses entirely simulated data. DAY5_SCREENSHOTS is optional output folder. Run `python tests/hosted_shopping_api.py` with verified ignored public configuration to check negative production REST access. Read-only hosted SQL checks are in supabase/tests/hosted_shopping.sql. Do not conflate local/mocked results with actual authenticated production tests.

## Day 6 checkout configuration and isolated tests
No new frontend environment variable, service-role credentials, or external scheduler secret. Never set pricing in VITE variables. The private store_settings key checkout_configuration is deliberately absent in production. After the owner approves policies and finishes the payment/acceptance gate, an authorized MFA administrator or trusted database operator can set its JSON object with ALL of: enabled (boolean true), shipping_paise (explicit nonnegative integer paise), tax_basis_points (explicit nonnegative integer up to 10000; uniform rate), tax_on_shipping (boolean), reservation_minutes (explicit integer 5–60). Missing/malformed/disabled config refuses order creation; no inferred free shipping or tax. Zero must be a conscious approved charge/rate. No example amount is business policy. Tax uses half-up per line and optional shipping tax. Confirm actual applicable tax/rounding and any per-product GST requirements before enablement; this is not a tax compliance implementation.

Verify pg_cron with cron.job and cron.job_run_details (trusted database operator only); clothing-checkout-expire runs every minute. Monitor failures and backlog. Local isolated test setup:
```sh
# From cust (migrations passed as absolute paths).
scratch=$(mktemp -d)
npm install --prefix "$scratch" embedded-postgres@17.12.0-beta.19 pg@8.23.1
cp supabase/tests/checkout_pg.mjs "$scratch/"
node "$scratch/checkout_pg.mjs" "$PWD"/supabase/migrations/*.sql
# Requires non-root local user, unused loopback TCP port 55436.
# Expected PASS 77 assertions and two observed lock waits.
CHROMIUM=/path/to/chromium python tests/checkout.py
python tests/hosted_checkout_api.py  # verified ignored .env.local, negative checks only
```
No hosted accounts, fixtures, or fake transactions. Run hosted_checkout.sql against the verified clothing-store-prod only; it performs rollback-only negative role tests. The actual Supabase CLI is available locally but remote CLI link remains pending. Keep first administrator [ADMIN_EMAIL_PLACEHOLDER]; provision only when owner supplies approved real identity.

## Day 7 — payment configuration (not activated)
Only an authorized business operator may approve payment-provider configuration. No actual credentials are present in Git, frontend variables or documentation, and none should be pasted into chat. Backend Edge runtime expects secret names RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET, RAZORPAY_MODE, RAZORPAY_LIVE_APPROVED (default not true), PAYMENT_ALLOWED_ORIGINS (exact allowed origins, localhost development default). Supabase injects SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY into the Edge runtime; never expose either privileged key to the frontend. The frontend receives only the public provider key ID from the authenticated create endpoint. Hosted callback endpoint, once deployed: https://chnfvvtfvcccleyqvhap.supabase.co/functions/v1/razorpay-webhook. Expected events: payment.authorized, payment.captured, payment.failed. Provider capture policy and exact approved origins remain acceptance gates. Test and live modes must be isolated and match order/DB mode; production live requires explicit authorized approval. No secret setup, provider account activation or payment collection is part of this work.

No payment_configuration row is seeded. Business approval is required for COD boolean, integer fee/min/max in paise, online boolean, mode, checkout shipping/tax and reservation duration. A configuration row alone cannot authorize a live charge; enabled DB mode, server-side credentials and live approval gates are independent. Uncertain provider-order creation is recovered by exact receipt; if recovery misses, do not blindly create a second provider order. Late captures need manual operator reconciliation; future refund processing must use independently verified, idempotent refund records and decide stock restoration separately. See the Day 7 report.
