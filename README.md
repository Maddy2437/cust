# cust
Customer storefront for a single clothing merchant. React, strict TypeScript, Vite, Tailwind, React Router, Lucide and Supabase. The cust repository owns the shared database. Day 6 adds saved addresses, guest delivery, backend-reviewed checkout, transactional pending orders, inventory holds/expiry and customer order history to the existing storefront and shopping state. Checkout remains disabled until the owner approves pricing and reservation configuration. Day 7 adds the payment-aware checkout foundation (online and COD remain disabled); see the Day 7 report for verified deployment state. Production acceptance depends on a real catalog, approved business configuration, authorized customer/staff tests and real sandbox verification.

## Development
Use Node 24. Run `npm ci` then `npm run dev -- --port 5173`. Run `npm run lint`, `npm run typecheck` and `npm run build` before release. Format source with `npm run format`.

## Documentation
- [Project Context](docs/PROJECT_CONTEXT.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Customer Features](docs/CUSTOMER_FEATURES.md)
- [Database Schema](docs/DATABASE_SCHEMA.md)
- [Security](docs/SECURITY.md)
- [Environment Setup](docs/ENVIRONMENT_SETUP.md)
- [Day 1 Report](docs/DAY_1_REPORT.md)
- [Supabase](supabase/README.md)
- [Day 2 report](docs/DAY_2_REPORT.md)
- [Day 3 report](docs/DAY_3_REPORT.md)
- [Day 4 report](docs/DAY_4_REPORT.md)

- [Day 5 report](docs/DAY_5_REPORT.md)

- [Day 6 report](docs/DAY_6_REPORT.md)

- [Day 7 report](docs/DAY_7_REPORT.md)

- [Day 8 report — order fulfillment and tracking](docs/DAY_8_REPORT.md) (source implemented, locally verified and exact hosted migration applied; live staff/customer and Vercel acceptance pending).
