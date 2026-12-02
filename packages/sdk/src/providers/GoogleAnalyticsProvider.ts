import { trackingProperties, type AnalyticsEvent, type EventProperties, type ProviderInterface, type ProviderOptions } from '../Provider.js';

interface GoogleTagWindow extends Window {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
}

export class GoogleAnalyticsProvider implements ProviderInterface {
  readonly name = 'google-analytics';
  readonly version = '1.0.0';
  private readonly configuredIds = new Set<string>();
  private measurementId = '';
  private debug = false;

  getScriptUrl({ config, scriptUrl }: ProviderOptions): string {
    const id = config.measurementId;
    if (typeof id !== 'string' || !/^G-[A-Z0-9]+$/.test(id)) throw new Error('Invalid GA4 measurement ID');
    const url = new URL(scriptUrl ?? 'https://www.googletagmanager.com/gtag/js');
    if (url.origin !== 'https://www.googletagmanager.com' || url.pathname !== '/gtag/js') {
      throw new Error('Invalid Google tag origin');
    }
    url.search = '';
    url.searchParams.set('id', id);
    return url.href;
  }

  preload(): void {
    const browser = window as GoogleTagWindow;
    if (browser.gtag) return;
    const dataLayer = browser.dataLayer ??= [];
    browser.gtag = function () {
      dataLayer.push(arguments);
    };
    browser.gtag('js', new Date());
  }

  init({ config }: ProviderOptions): void {
    this.measurementId = String(config.measurementId);
    this.debug = config.debug === true || config.debug_mode === true;
    if (this.configuredIds.has(this.measurementId)) return;

    (window as GoogleTagWindow).gtag?.('config', this.measurementId, {
      send_page_view: false,
      allow_google_signals: false,
    });
    this.configuredIds.add(this.measurementId);
  }

  track(event: AnalyticsEvent): void {
    (window as GoogleTagWindow).gtag?.('event', event.name, {
      ...trackingProperties(event),
      ...(this.debug ? { debug_mode: true } : {}),
      send_to: this.measurementId,
    });
  }

  page(name: string, properties?: EventProperties): void {
    this.track({
      name: 'page_view',
      properties: {
        page_title: name || document.title,
        page_location: properties?.url ?? window.location.href,
        page_path: properties?.path ?? window.location.pathname,
        ...properties,
      },
    });
  }

  identify(userId: string, traits?: EventProperties): void {
    (window as GoogleTagWindow).gtag?.('config', this.measurementId, {
      update: true,
      send_page_view: false,
      user_id: userId,
      ...(traits ? { user_properties: traits } : {}),
    });
  }

  isReady(): boolean {
    return Boolean(this.measurementId) && typeof window !== 'undefined' &&
      typeof (window as GoogleTagWindow).gtag === 'function';
  }
}
