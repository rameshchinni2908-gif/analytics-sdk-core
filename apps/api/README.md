# Analytics Config API

Run `npm run dev --workspace=@analytics-demo/config-api` from the repository root. The API listens on `http://localhost:4000`. With the default local settings, sign in as `demo@example.test` with `analytics-demo-local`. The demo application is seeded at `/api/config/analytics-demo/sdk`.

Local development defaults to persistent PostgreSQL through PGlite under `apps/api/.data/pg`. Copy `.env.example` to `.env` for overrides. Set `ANALYTICS_DEMO_DATABASE_URL` to use a dedicated external PostgreSQL database, such as a separate Neon project. The first database request applies additive SQL in the `analytics_demo` schema and seeds the demo once per `DEMO_APP_GUID`. Subsequent dashboard changes persist across restarts. Supply provider identifiers when seeding a fresh database or set them in the dashboard afterward.

## Endpoints

| Method | Path | Access |
| --- | --- | --- |
| GET | `/api/health` | Public database check |
| POST | `/api/auth/login` | Email and password |
| POST | `/api/auth/refresh`, `/api/auth/logout` | Session token |
| GET, POST | `/api/applications` | Session token |
| GET, PUT, DELETE | `/api/applications/:id` | Application owner |
| GET | `/api/applications/:id/config` | Application owner |
| GET, POST | `/api/applications/:id/providers` | Application owner |
| GET, PUT, DELETE | `/api/providers/:id` | Application owner |
| POST, PATCH | `/api/providers/:id/toggle` | Application owner |
| GET, POST | `/api/applications/:id/routing` | Application owner |
| GET, PUT, DELETE | `/api/applications/:id/routing/:ruleId` | Application owner |
| GET | `/api/config/:guid`, `/api/config/:guid/sdk` | Public browser configuration |

The API exposes public browser identifiers such as the GA4 measurement ID and Mixpanel project token. It keeps admin passwords, session secrets, and database credentials on the server. The API has no analytics event ingestion route. The browser sends events directly to providers.

## Vercel

Import the GitHub repository with `apps/api` as the project root and the Express framework preset. Vercel detects `src/app.js`. Set `ANALYTICS_DEMO_DATABASE_URL`, `JWT_SECRET`, `DEMO_ADMIN_EMAIL`, `DEMO_ADMIN_PASSWORD`, and `FRONTEND_URL` in the Vercel project. Use an isolated demo database, a unique password of at least 12 characters, a random signing secret of at least 32 characters, and the dashboard's exact origin without a trailing slash. Set separate environment values and a dedicated database for any hosted preview that needs to run.
