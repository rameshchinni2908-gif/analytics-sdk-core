# Analytics Platform

The configuration console controls which analytics providers receive events from a federated Angular storefront. The Express API stores settings in PostgreSQL and publishes a browser-readable SDK configuration for each application. The SDK sends events directly from the browser to Google Analytics 4 and Mixpanel.

```mermaid
flowchart LR
    Console[React configuration console] -->|Authenticated settings| API[Express configuration API]
    API <-->|Applications, providers, routing| DB[(PostgreSQL)]
    API -->|Public SDK configuration| SDK[Shared TypeScript SDK]
    Host[Angular host] --> SDK
    Host -.->|Loads at runtime| Products[Products remote]
    Host -.->|Loads at runtime| Checkout[Checkout remote]
    Products --> SDK
    Checkout --> SDK
    SDK --> Router[EventRouter]
    Router --> GA4[Google Analytics 4]
    Router --> Mixpanel[Mixpanel]
```

## Run locally

Use Node.js 24 and npm. From the repository root:

```sh
npm ci
npm run dev
```

The API starts with an embedded PostgreSQL database persisted under `apps/api/.data/pg`. To use a separate PostgreSQL server or Neon demo database, copy `apps/api/.env.example` to `apps/api/.env` and set `ANALYTICS_DEMO_DATABASE_URL`. Use a dedicated demo database. The API creates its own `analytics_demo` schema and initializes a demo application if it is absent.

| Component | Local URL |
| --- | --- |
| React configuration console | `http://localhost:5173` |
| API health | `http://localhost:4000/api/health` |
| Public SDK config | `http://localhost:4000/api/config/analytics-demo/sdk` |
| Angular host | `http://localhost:4200` |
| Products remote | `http://localhost:4201` |
| Checkout remote | `http://localhost:4202` |

Sign in locally with `demo@example.test` and `analytics-demo-local` unless you supplied overrides. The demo's providers start disabled until you supply their browser identifiers. The `dev:api`, `dev:dashboard`, `dev:host`, `dev:products` and `dev:checkout` scripts start each app individually. Run `npm run build:shared` before starting an Angular app by itself. Run `npm run build` for the production builds.

## Follow an event

1. Open **Analytics Demo Store** in the console. Edit the GA4 or Mixpanel provider and save its browser identifier and enabled state. Then use **Routing** to create or update a rule.
2. Open or reload the Angular host. It initializes the shared SDK using `/api/config/analytics-demo/sdk`, queues early host events and lazy-loads each independently served remote as you navigate.
3. In **Products**, select an item or change the cart. Open **Checkout** and click **Begin checkout**. The same SDK instance receives host events alongside `product_view`, `item_click`, `add_to_cart`, `remove_from_cart`, `view_start`, `view_end`, `begin_checkout` and `scroll_depth`. The remotes also initialize their own SDK when used as standalone apps.
4. The router unions all enabled matching rules. Exact names and `*` wildcards are supported. Unmatched events and matching rules with `includeDefaults` use all enabled providers. An enabled rule with no selected providers and no defaults suppresses matching events unless another matching rule adds a destination. Each selected, enabled provider receives at most one delivery per event.
5. Use **Saved configuration** to review the stored settings. Refresh the storefront to load changes. For example, route `product_view` to Mixpanel, `add_to_cart` to GA4 and `begin_checkout` to both.

## Deploy to Vercel

Import the same GitHub repository into five Vercel projects. Enable **Include source files outside the Root Directory** for the Angular projects so the builds can use the shared packages. Use Node.js 24, the committed npm lockfile, and the root directory that matches each project.

| Project | Root directory | Required production environment |
| --- | --- | --- |
| Config API | `apps/api` | `ANALYTICS_DEMO_DATABASE_URL`, `DEMO_ADMIN_EMAIL`, `DEMO_ADMIN_PASSWORD`, `JWT_SECRET`, `FRONTEND_URL` |
| Config console | `apps/dashboard` | `VITE_API_BASE_URL` |
| Products | `apps/products` | `ANALYTICS_CONFIG_URL` |
| Checkout | `apps/checkout` | `ANALYTICS_CONFIG_URL` |
| Host | `apps/host` | `ANALYTICS_CONFIG_URL`, `PRODUCTS_REMOTE_URL`, `CHECKOUT_REMOTE_URL` |

Set `FRONTEND_URL` to the exact deployed console origin. Use an independent Neon demo project's connection string and unique admin credentials. Create a random `JWT_SECRET` of at least 32 characters. Vercel's Express preset serves the API and the checked-in build configuration serves the static apps from `dist`. Use the API's public SDK endpoint for `ANALYTICS_CONFIG_URL` and the complete `https://…/remoteEntry.js` URLs for the host's remote variables. The remote projects include cross-origin headers for federated assets. Make their production domains publicly readable for the host.

After deploying, verify API health and the public config, use the React console to change a rule, and use the deployed host to open both remotes. Check the browser Network and Console panels to confirm that remote entry files and chunks load from the two remote domains. A route displays an error and a retry control if its remote cannot load or shares a different SDK instance.

For automatic production deployments, connect each Vercel project to this repository and set its production branch to `main`. Push or merge changes to `main`, then check the production deployment for that commit in Vercel. The projects build from the five root directories listed above. Production environment variables are managed in each Vercel project's settings.

### Verify separate provider projects

- In GA4, create a demo property and web stream for the storefront. Disable enhanced measurement on that stream so the demo's routing rules control the sample events. Copy the `G-…` measurement ID into the console, enable GA4, reload the host, and check Realtime or DebugView.
- In Mixpanel, create a demo project. Copy its project token from Project Settings and select the corresponding data region in the console. Enable Mixpanel, reload the host, and inspect the Events view. Use only the browser project token in the console. Service account credentials and API secrets belong on the server or in vendor settings.

The project token and GA4 measurement ID are included in public SDK configuration. Admin credentials, signing secrets and database credentials are supplied through server environment variables. Keep existing production deployments and analytics data on their current resources.

See [SDK usage](packages/sdk/README.md) and [federation setup](packages/angular-demo/README.md) for implementation details.
