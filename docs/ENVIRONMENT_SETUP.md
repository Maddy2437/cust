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
