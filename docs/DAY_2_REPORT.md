# Day 2 verification
Target clothing-store-prod, chnfvvtfvcccleyqvhap, eu-west-1, PostgreSQL 17.12. Before deployment the target had no business tables, migrations, users, buckets or objects. The Supabase integration applied three migrations. CLI initialization worked, CLI link requires login. Hosted inspection found 25 RLS tables, 57 application policies, 131 validated constraints, 83 valid indexes, 25 enabled application triggers and two Storage policies. The private membership table intentionally denies direct access. The security advisor reported only this informational entry after restricting the platform trigger.

Both project clients returned 200 on categories. Public orders and staff RPC requests were denied. A hosted rollback test used simulated role claims for denied access to payments, memberships and Storage. Local PGlite tests used simulated identities, foreign keys, invalid balances, guest isolation, publication, MFA and revocation. The browser tests intercept Auth requests and use synthetic responses. Run python tests/auth.py from each project with Python Playwright and Chromium installed. Tests cover redirects, credential errors, session persistence and logout, plus customer registration/reset requests or non-staff denial.

## Hosted follow-up
Email confirmation is required. Guest signup succeeded, admin_access returned false, order queries were empty and local sign-out succeeded. Public and guest Storage lists were empty. Both PNG upload requests received HTTP 403 under RLS. These empty-state queries do not prove cross-user isolation for populated orders. TOTP is enabled and three local redirects are saved.

## Open dependencies
- The administrator remains `[ADMIN_EMAIL_PLACEHOLDER]`. No membership was created. Staff enrollment, positive MFA access and authorized image operations await the verified administrator.
- Zero permanent Auth users were available. Live signup, confirmation, login and password recovery require a separate real customer inbox with permission to send the test emails. Use the same browser for PKCE callbacks. Verify the new password and rejection of the previous password.
- No projects matched either GitHub repository URL in the connected Vercel team. Confirm production domains before adding exact customer login and reset URLs. No deployments were created.
- CLI link returned AccessTokenRequiredError. Authenticate the CLI securely in the execution environment before linking. The dashboard session is separate.
