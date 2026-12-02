import { trackingProperties, type AnalyticsEvent, type EventProperties, type ProviderInterface, type ProviderOptions } from '../Provider.js';

interface MixpanelInstance {
  track(name: string, properties: EventProperties): void;
  identify(userId: string): void;
  people: { set(traits: EventProperties): void };
  set_config(options: EventProperties): void;
}

interface MixpanelLibrary {
  init?(token: string, options: EventProperties, instanceName: string): MixpanelInstance;
  _?: unknown;
  __SV?: number;
  _i?: unknown[];
}

interface MixpanelWindow extends Window {
  mixpanel?: MixpanelLibrary;
}

const defaultScript = 'https://cdn.mxpnl.com/libs/mixpanel-2-latest.min.js';
const dataHosts: Record<string, string> = {
  us: 'https://api.mixpanel.com',
  eu: 'https://api-eu.mixpanel.com',
  in: 'https://api-in.mixpanel.com',
};

function getLibrary(): MixpanelLibrary | undefined {
  return (window as MixpanelWindow).mixpanel;
}

export class MixpanelProvider implements ProviderInterface {
  readonly name = 'mixpanel';
  readonly version = '1.0.0';
  private readonly projects = new Map<string, MixpanelInstance>();
  private instance?: MixpanelInstance;

  getScriptUrl({ scriptUrl }: ProviderOptions): string | undefined {
    const url = new URL(scriptUrl ?? defaultScript);
    if (!['https://cdn.mxpnl.com', 'https://cdn.mixpanel.com'].includes(url.origin) ||
        !/^\/libs\/mixpanel-2-[a-z0-9.-]+\.js$/.test(url.pathname)) {
      throw new Error('Invalid Mixpanel library origin');
    }

    const library = getLibrary();
    if (library?.init && (!Array.isArray(library) || library._)) return undefined;
    return url.origin + url.pathname;
  }

  preload(): void {
    const browser = window as MixpanelWindow;
    // The CDN loader replaces the bootstrap queue with its runtime init method.
    browser.mixpanel ??= Object.assign([], { __SV: 1.2, _i: [] });
  }

  init({ config }: ProviderOptions): void {
    const library = getLibrary();
    const token = config.token ?? config.projectToken;
    if (!library?.init || typeof token !== 'string' || !token.trim()) {
      throw new Error('A Mixpanel project token and library are required');
    }

    const requestedHost = typeof config.api_host === 'string' ? config.api_host.replace(/\/$/, '') : '';
    const region = typeof config.region === 'string' ? config.region.toLowerCase() : 'us';
    const options = {
      api_host: Object.values(dataHosts).includes(requestedHost) ? requestedHost : dataHosts[region] ?? dataHosts.us,
      autocapture: false,
      track_pageview: false,
      record_sessions_percent: 0,
      batch_requests: false,
      debug: config.debug === true,
    };
    // Reuse each named project and keep the global default Mixpanel project untouched.
    const current = this.projects.get(token);
    if (current) {
      current.set_config(options);
      this.instance = current;
      return;
    }
    const instance = library.init(token, options, 'analyticsSdk' + (this.projects.size + 1));
    if (typeof instance?.track !== 'function') throw new Error('Mixpanel project could not be initialized');
    this.projects.set(token, instance);
    this.instance = instance;
  }

  track(event: AnalyticsEvent): void {
    this.instance?.track(event.name, trackingProperties(event));
  }

  page(name: string, properties?: EventProperties): void {
    this.instance?.track('Page View', {
      page_title: name || document.title,
      page_url: properties?.url ?? window.location.href,
      page_path: properties?.path ?? window.location.pathname,
      ...properties,
    });
  }

  identify(userId: string, traits?: EventProperties): void {
    this.instance?.identify(userId);
    if (traits) this.instance?.people.set(traits);
  }

  isReady(): boolean {
    return typeof this.instance?.track === 'function';
  }
}
