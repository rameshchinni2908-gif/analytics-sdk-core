import type { Type } from '@angular/core';
import { isLocalhost } from '@analytics-demo/angular-demo/analytics';
import { analytics, AnalyticsSDK } from '@analytics-demo/sdk';

declare const __PRODUCTS_REMOTE_URL__: string;
declare const __CHECKOUT_REMOTE_URL__: string;
declare const __webpack_init_sharing__: (name: string) => Promise<void>;
declare const __webpack_share_scopes__: { default: object };

type RemoteExports = {
  Page: Type<unknown>;
  sdk: typeof analytics;
  sdkClass: typeof AnalyticsSDK;
};

type Container = {
  init(scope: object): void | Promise<void>;
  get(module: './Page'): Promise<() => RemoteExports>;
};

const remotes = {
  products: { container: 'fieldshopProducts', url: __PRODUCTS_REMOTE_URL__, port: 4201 },
  checkout: { container: 'fieldshopCheckout', url: __CHECKOUT_REMOTE_URL__, port: 4202 }
} as const;

export type RemoteName = keyof typeof remotes;
const containers = new Map<RemoteName, Promise<Container>>();

async function registerContainer(name: RemoteName): Promise<Container> {
  const remote = remotes[name];
  const entry = remote.url || (isLocalhost()
    ? `${location.protocol}//${location.hostname}:${remote.port}/remoteEntry.js`
    : '');
  if (!entry) throw new Error(`No remote entry configured for ${name}.`);

  const url = new URL(entry, location.href);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error(`Invalid remote entry for ${name}.`);

  await __webpack_init_sharing__('default');
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.async = true;
    script.type = 'module';
    script.src = url.href;
    script.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => finish(new Error(`Timed out loading ${name}.`)), 12000);

    function finish(error?: Error): void {
      window.clearTimeout(timer);
      script.onload = null;
      script.onerror = null;
      script.remove();
      if (error) reject(error);
      else resolve();
    }

    script.onload = () => finish();
    script.onerror = () => finish(new Error(`Unable to load ${name} from its remote URL.`));
    document.head.append(script);
  });

  const container = (window as unknown as Record<string, Container | undefined>)[remote.container];
  if (!container?.init || !container.get) throw new Error(`No Webpack container found for ${name}.`);
  await container.init(__webpack_share_scopes__.default);
  return container;
}

export async function loadRemotePage(name: RemoteName): Promise<Type<unknown>> {
  let container = containers.get(name);
  if (!container) {
    container = registerContainer(name).catch((error: unknown) => {
      containers.delete(name);
      throw error;
    });
    containers.set(name, container);
  }

  const factory = await (await container).get('./Page');
  const remote = factory();
  if (remote.sdkClass !== AnalyticsSDK || remote.sdk !== analytics) {
    throw new Error(`The ${name} remote is using a different Analytics SDK module.`);
  }
  return remote.Page;
}
