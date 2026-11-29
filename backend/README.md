# Spendwise PostgreSQL setup

The backend uses PostgreSQL only. Users, sessions, categories, expenses, incomes, recurring items, and vendors are stored in relational tables with typed columns. The former JSON database has been removed; there is no file-based fallback.

## Local development

`backend/.env` contains the local PostgreSQL connection settings and is excluded from version control. Start both services from the project root with `npm run dev`.

## Production deployment

Create a managed PostgreSQL database with your hosting provider and configure these backend environment variables in the hosting dashboard:

- `DATABASE_URL`: the provider's PostgreSQL connection string
- `PGSSL=true` for Supabase
- `PGSSL_CA_CERT=certs/prod-ca-2021.crt` to verify Supabase's database certificate
- `CORS_ORIGINS`: optional comma-separated list of additional frontend origins; the production Cloudflare and spendwise.com origins are allowed by default
- `PORT`: set by most hosting providers automatically
- `TRUST_PROXY=1` only when the backend sits behind one trusted reverse proxy

The application creates or upgrades its tables on startup. Keep connection strings in the host's secret settings, never in committed files, and enable automated backups. The Supabase CA certificate is public and included at `certs/prod-ca-2021.crt`; the database password is secret and must only be set as a deployment secret.

For sign-in protection, use HTTPS in production and configure `CORS_ORIGINS`. User registration currently does not include email verification or password recovery; add a trusted mail provider and those flows before opening registration to the public.

## Security controls

- Database values are passed as query parameters; record reads, updates, and deletes are scoped to the authenticated user's ID. Database row-level security is enabled, and the application must connect with a trusted server-side database role.
- Passwords are hashed with bcrypt. Session tokens are random, stored as hashes in PostgreSQL, and sent to the browser in an `HttpOnly` cookie. Production cookies require HTTPS.
- Browser write requests must come from an origin listed in `CORS_ORIGINS`. Authentication routes have a tighter per-IP limit, and the API has a general per-IP request limit.
- Receipt uploads accept only UTF-8 plain text, up to 1 MiB. Image and PDF OCR is not configured.
- The app currently has no MFA flow or webhook receiver, so MFA enrollment and webhook signature verification are not applicable until those features are added. Rate limits are in-memory per server process; multi-instance deployments should use a shared limiter store.
