# Angular analytics demo

| Workspace | Local URL | Hosted routes |
| --- | --- | --- |
| `apps/host` | `http://localhost:4200` | `/`, `/products`, `/checkout` |
| `apps/products` | `http://localhost:4201` | `/`, `/remoteEntry.js` |
| `apps/checkout` | `http://localhost:4202` | `/`, `/remoteEntry.js` |

Build `packages/sdk` and then `packages/angular-demo` before starting an individual Angular workspace. The root development command builds both and starts the three apps together. Localhost defaults to the configuration API at `http://localhost:4000/api/config/analytics-demo/sdk`.

To deploy the demo on Vercel, import the repository once per app using the roots above. Each root has its own build, output, and routing settings. Allow each project to include source files outside its root, then set the following production environment variables.

- `ANALYTICS_CONFIG_URL` on all three projects. Set this to the API's full public SDK URL, including the application identifier and `/sdk`.
- `PRODUCTS_REMOTE_URL` and `CHECKOUT_REMOTE_URL` on the host. Set these to the remotes' full production `/remoteEntry.js` URLs.

The host loads each remote script on its route, attaches the container to the host's Webpack share scope, and creates the exposed Angular page. The host also compares the exposed SDK instance and class with its own before mounting the page. Keep Angular and SDK versions aligned across all three builds. The package config treats them as strict singletons.

Angular's license extraction plugin cannot parse the synthetic modules emitted by this Webpack version. Legal notices stay inline in the bundles.

Visiting a remote's public root runs its standalone bootstrap. The host imports the exposed page only, so embedded remotes use the already-initialized SDK. Products added through the host also appear in its checkout. The checkout remote offers a sample order when its origin has an empty cart.

Refresh the browser after changing a remote in local development. Their dev servers rebuild on save without injecting a live-reload client into the host's page.
