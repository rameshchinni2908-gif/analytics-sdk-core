import type { Configuration, Initialization, InitOptions, SDKStatus } from './Configuration.js';
import { ConfigManager } from './ConfigManager.js';
import { EventRouter } from './EventRouter.js';
import type { AnalyticsEvent, EventProperties, ProviderInterface } from './Provider.js';
import { ProviderRegistry } from './ProviderRegistry.js';

type LogLevel = 'debug' | 'info' | 'warn' | 'error';
type LogHandler = (message: string, data?: EventProperties) => void;

export interface LoggerHooks {
  onDebug?: LogHandler;
  onInfo?: LogHandler;
  onWarn?: LogHandler;
  onError?: LogHandler;
  onLog?: (entry: { level: LogLevel; message: string; data?: EventProperties; timestamp: string }) => void;
}

interface AnalyticsWindow extends Window {
  __ANALYTICS_SDK__?: AnalyticsSDK;
}

const statusHooks = { debug: 'onDebug', info: 'onInfo', warn: 'onWarn', error: 'onError' } as const;

export class AnalyticsSDK {
  private static instance?: AnalyticsSDK;
  private state: SDKStatus = 'idle';
  private initialization?: Promise<void>;
  private reloading?: Promise<void>;
  private pollTimer?: ReturnType<typeof setInterval>;
  private options?: Initialization;
  private config?: Configuration;
  private hooks: LoggerHooks = {};
  private readonly configManager = new ConfigManager();
  private readonly eventRouter = new EventRouter();
  private readonly providerRegistry = new ProviderRegistry(provider => {
    this.report('warn', 'Analytics provider unavailable', { provider });
  });
  private readonly queuedEvents: { event: AnalyticsEvent; queuedAt: number }[] = [];

  private constructor() {}

  static getInstance(): AnalyticsSDK {
    if (typeof window === 'undefined') return this.instance ??= new AnalyticsSDK();
    const browser = window as AnalyticsWindow;
    return browser.__ANALYTICS_SDK__ ??= new AnalyticsSDK();
  }

  get status(): SDKStatus {
    return this.state;
  }

  init(configUrl: string, options?: InitOptions): Promise<void>;
  init(options: Initialization): Promise<void>;
  init(urlOrOptions: string | Initialization, options: InitOptions = {}): Promise<void> {
    if (this.initialization) return this.initialization;
    this.options = typeof urlOrOptions === 'string' ? { ...options, configUrl: urlOrOptions } : { ...urlOrOptions };
    this.state = 'initializing';
    this.initialization = this.loadConfiguration(this.options).then(() => {
      const maxQueueSize = this.config?.maxQueueSize ?? 100;
      const queueTimeout = this.config?.queueTimeout ?? Number.POSITIVE_INFINITY;
      const now = Date.now();
      const queued = this.queuedEvents.splice(0, Math.min(this.queuedEvents.length, maxQueueSize));
      this.queuedEvents.length = 0;
      for (const { event, queuedAt } of queued) {
        if (now - queuedAt <= queueTimeout) this.dispatch(event);
      }

      if (this.options?.enablePolling) {
        this.pollTimer = setInterval(() => {
          void this.refresh().catch(() => this.report('warn', 'Could not refresh analytics configuration'));
        }, this.options.pollingInterval ?? 300_000);
      }
      this.report('info', 'Analytics initialization completed', { status: this.status });
    }).catch(error => {
      this.state = 'error';
      this.initialization = undefined;
      this.report('error', 'Analytics initialization failed');
      throw error;
    });
    return this.initialization;
  }

  refresh(): Promise<void> {
    if (!this.options || !this.isInitialized()) return this.initialization ?? Promise.resolve();
    if (!this.reloading) {
      this.reloading = this.loadConfiguration(this.options).finally(() => {
        this.reloading = undefined;
      });
    }
    return this.reloading;
  }

  stopPolling(): void {
    clearInterval(this.pollTimer);
    this.pollTimer = undefined;
  }

  isInitialized(): boolean {
    return this.state === 'ready' || this.state === 'degraded' || this.state === 'disabled';
  }

  getProviders(): string[] {
    return this.providerRegistry.getAll();
  }

  registerProvider(provider: ProviderInterface): void {
    if (!this.providerRegistry.register(provider)) {
      this.report('warn', 'Analytics provider is already registered', { provider: provider.name });
    }
  }

  setLoggerHooks(hooks: LoggerHooks): void {
    this.hooks = { ...hooks };
  }

  track(name: string, properties?: EventProperties): void;
  track(event: AnalyticsEvent): void;
  track(eventOrName: string | AnalyticsEvent, properties?: EventProperties): void {
    const input = typeof eventOrName === 'string' ? { name: eventOrName, properties } : eventOrName;
    if (typeof input?.name !== 'string' || !input.name.trim()) return;
    const event = { ...input, timestamp: input.timestamp ?? new Date().toISOString() };
    if (this.isInitialized()) {
      this.dispatch(event);
    } else if (this.queuedEvents.length < 100) {
      this.queuedEvents.push({ event, queuedAt: Date.now() });
    } else {
      this.report('debug', 'Analytics event queue is full');
    }
  }

  page(name: string, properties?: EventProperties): void {
    for (const provider of this.providerRegistry.getEnabled()) {
      this.deliver(provider, () => provider.page?.(name, properties));
    }
  }

  identify(userId: string, traits?: EventProperties): void {
    if (typeof userId !== 'string' || !userId.trim()) return;
    for (const provider of this.providerRegistry.getEnabled()) {
      this.deliver(provider, () => provider.identify?.(userId, traits));
    }
  }

  private async loadConfiguration(options: Initialization): Promise<void> {
    const { config, source } = await this.configManager.fetchConfig(options.configUrl, options);
    this.config = config;
    this.eventRouter.setRules(config.routing ?? []);
    const providersReady = await this.providerRegistry.apply(
      config.enabled ? config.providers : [],
      options.allowedScriptHosts ?? [],
    );
    if (source !== 'remote' || !providersReady) this.state = 'degraded';
    else this.state = config.enabled ? 'ready' : 'disabled';
    if (source !== 'remote') this.report('warn', 'Using analytics configuration fallback', { source });
  }

  private dispatch(input: AnalyticsEvent): void {
    const event = this.enrich(input);
    const providers = this.eventRouter.select(event.name, this.providerRegistry.getEnabled());
    for (const provider of providers) this.deliver(provider, () => provider.track(event));
  }

  private enrich(event: AnalyticsEvent): AnalyticsEvent {
    const settings = this.config?.enrichment;
    const metadata: EventProperties = { timestamp: event.timestamp, sdkVersion: '1.0.0' };
    if (typeof window !== 'undefined') {
      if (settings?.includeUrl !== false) metadata.url = window.location.href;
      if (settings?.includeScreenInfo !== false && window.screen) {
        metadata.screenResolution = `${window.screen.width}x${window.screen.height}`;
        metadata.viewportSize = `${window.innerWidth}x${window.innerHeight}`;
      }
    }
    if (typeof document !== 'undefined' && settings?.includeReferrer !== false) metadata.referrer = document.referrer;
    if (typeof navigator !== 'undefined' && settings?.includeUserAgent !== false) metadata.userAgent = navigator.userAgent;
    return { ...event, metadata: { ...metadata, ...event.metadata, ...settings?.customFields } };
  }

  private deliver(provider: ProviderInterface, send: () => void | Promise<void>): void {
    const onFailure = () => this.report('warn', 'Analytics provider could not deliver an event', { provider: provider.name });
    try {
      void Promise.resolve(send()).catch(onFailure);
    } catch {
      onFailure();
    }
  }

  private report(level: LogLevel, message: string, data?: EventProperties): void {
    if (level === 'debug' && !this.config?.debug) return;
    try {
      this.hooks[statusHooks[level]]?.(message, data);
      this.hooks.onLog?.({ level, message, data, timestamp: new Date().toISOString() });
    } catch {
      // Diagnostics must not interfere with initialization or delivery.
    }
    if (level === 'warn' || level === 'error' || this.config?.debug) {
      console[level]('[Analytics SDK] ' + message, data ?? {});
    }
  }
}
