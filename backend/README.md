# SpendWise local setup

SpendWise runs locally with a React/Vite frontend, an Express API, and a local PostgreSQL database.

## Requirements

- Node.js and npm
- PostgreSQL running on `127.0.0.1:55432` (or update `DATABASE_URL` in `backend/.env`)
- A local PostgreSQL role named `postgres`

The backend creates or upgrades the application tables on startup. It also expects PostgreSQL roles named `anon` and `authenticated` for its table permission setup. Create them once in your local cluster if needed:

```sql
CREATE ROLE anon;
CREATE ROLE authenticated;
```

## Run the website

From the project root:

```sh
npm run dev
```

Open <http://127.0.0.1:5173/>. The Vite development server forwards `/api` requests to the backend on port `5001`.

The backend connection is configured in `backend/.env`. Keep this file local; it is ignored by Git. The template is `backend/.env.example`.
