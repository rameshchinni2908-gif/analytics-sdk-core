# Analytics SDK

A framework-agnostic browser SDK for forwarding events to centrally configured analytics providers.

```ts
import { AnalyticsSDK } from '@analytics-demo/sdk';

const sdk = AnalyticsSDK.getInstance();
await sdk.init('http://localhost:4000/api/config/analytics-demo/sdk');
sdk.track('add_to_cart', {
  item_id: '101',
  item_name: 'Sample Product',
  price: 499,
  quantity: 1,
  currency: 'INR',
  source: 'remote-1',
});
```

The named `analytics` export returns the same instance. Initialize the SDK in the host before mounting federated remotes. Each standalone remote can initialize its own browser page. Concurrent initialization calls share a promise, and all applications declare the SDK as a versioned Module Federation singleton.

## Remote configuration

The SDK reads the application-specific `GET /api/config/:appId/sdk` endpoint. It supports a master `enabled` switch, optional event routing, and provider records with a provider identifier, enablement, and browser configuration. GA4 uses `google-analytics` with `config.measurementId`. Mixpanel uses `mixpanel` with `config.token` and optional `config.region` of `us`, `eu`, or `in`. Both providers can use the SDK’s default script URL.

The SDK fetches the latest configuration at startup. A transient failure can fall back to a valid per-URL cache up to 24 hours old. Supply `fallbackConfig` to `init` if the application has a browser-safe fallback. Without a valid configuration, tracking is disabled and the SDK reports `degraded`. Call `refresh()` to apply an updated configuration during a session, or reload the page.

Enabled rules match whole event names. Each `*` matches any number of characters. Matching rules combine their selected providers and deliver to each ready, enabled provider once. When no rules match or one matching rule sets `includeDefaults`, all ready, enabled providers receive the event. Enabled providers that fail initialization are skipped independently. The SDK buffers up to 100 early `track` events and applies the loaded rules when replaying them.

Use `track('page_view', properties)` when routing rules should control page views. Existing `page(name, properties)` and `identify(userId, traits)` calls still target all active providers. Supply opaque user IDs to `identify`.

## Custom providers

Register a `ProviderInterface` implementation with `registerProvider()` before you initialize. Each provider has a unique `name`, an `init({ config, scriptUrl, integrity })` method, and a `track(event)` method. Optional `identify`, `page`, `preload`, and `isReady` methods cover provider-specific behavior. Remote script URLs for custom providers require a trusted HTTPS hostname in `init`’s `allowedScriptHosts`.

For GA4 verification, use a demo stream and turn off automatic history-change page views under the stream’s enhanced measurement settings so SDK-generated views are easy to distinguish. Enable DebugView with the provider’s `debug` option when needed. For Mixpanel, use a separate demo project and verify events under Events. Provider requests go straight from the browser to Google Analytics or Mixpanel.
