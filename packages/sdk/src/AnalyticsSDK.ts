import type { Configuration, Initialization, InitOptions, RoutingRule, SDKStatus } from './Configuration.js';
import { ConfigManager } from './ConfigManager.js';
import { formatDebugProperties, type AnalyticsDebugEvent, type AnalyticsDebugLifecycle, type AnalyticsDebugProvider, type AnalyticsDebugUpdate } from './Debug.js';
import { EventRouter, normalizeProviderName } from './EventRouter.js';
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

type DebugEventSnapshot = Pick<AnalyticsDebugEvent, 'id' | 'name' | 'timestamp' | 'properties'>;
type DebugRouting = Pick<AnalyticsDebugEvent, 'stage'> & Partial<Pick<AnalyticsDebugEvent, 'rules' | 'providers' | 'reason'>>;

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
  private readonly debugListeners = new Set<(update: AnalyticsDebugUpdate) => void>();
  private readonly debugEvents = new WeakMap<AnalyticsEvent, DebugEventSnapshot>();
  private debugEventId = 0;
  private configSource?: AnalyticsDebugLifecycle['configSource'];
  private refreshStatus: AnalyticsDebugLifecycle['refresh'] = 'idle';
  private lastRefreshAt?: string;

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
      const queued = this.queuedEvents.splice(0);
      for (const [index, { event, queuedAt }] of queued.entries()) {
        if (index >= maxQueueSize) this.reportDebugEvent(event, { stage: 'skipped', reason: 'Configured queue limit reached' });
        else if (now - queuedAt > queueTimeout) this.reportDebugEvent(event, { stage: 'skipped', reason: 'Queue entry expired' });
        else this.dispatch(event);
      }

      if (this.options?.enablePolling) {
        this.pollTimer = setInterval(() => {
          void this.refresh().catch(() => this.report('warn', 'Could not refresh analytics configuration'));
        }, this.options.pollingInterval ?? 300_000);
      }
      this.report('info', 'Analytics initialization completed', { status: this.status });
      this.reportDebugLifecycle();
    }).catch(error => {
      this.state = 'error';
      this.initialization = undefined;
      this.report('error', 'Analytics initialization failed');
      this.reportDebugLifecycle();
      throw error;
    });
    this.reportDebugLifecycle();
    return this.initialization;
  }

  refresh(): Promise<void> {
    if (!this.options || !this.isInitialized()) return this.initialization ?? Promise.resolve();
    if (!this.reloading) {
      this.refreshStatus = 'refreshing';
      this.reloading = this.loadConfiguration(this.options).then(() => {
        this.refreshStatus = 'complete';
        this.lastRefreshAt = new Date().toISOString();
      }, (error: unknown) => {
        this.refreshStatus = 'failed';
        throw error;
      }).finally(() => {
        this.reloading = undefined;
        this.reportDebugLifecycle();
      });
      this.reportDebugLifecycle();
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

  subscribeDebug(listener: (update: AnalyticsDebugUpdate) => void): () => void {
    const notify = (update: AnalyticsDebugUpdate): void => {
      try {
        listener(update);
      } catch {
        // Debug listeners must not interrupt tracking or configuration changes.
      }
    };
    this.debugListeners.add(notify);
    notify(this.debugLifecycle());
    return () => this.debugListeners.delete(notify);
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
      this.reportDebugEvent(event, { stage: 'queued' });
    } else {
      this.reportDebugEvent(event, { stage: 'skipped', reason: 'SDK queue is full' });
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
    this.configSource = source;
    if (source !== 'remote') this.report('warn', 'Using analytics configuration fallback', { source });
  }

  private dispatch(input: AnalyticsEvent): void {
    const event = this.enrich(input);
    const available = this.providerRegistry.getEnabled();
    let matchedRules: RoutingRule[] | undefined;
    const providers = this.eventRouter.select(event.name, available, this.debugListeners.size
      ? (rules) => { matchedRules = rules; } : undefined);
    const debug = matchedRules && this.describeDispatch(input, matchedRules, available, providers);
    for (const provider of providers) {
      this.deliver(provider, () => provider.track(event), debug && (() => debug.failed(provider.name)));
    }
    debug?.publish();
  }

  private describeDispatch(event: AnalyticsEvent, matches: RoutingRule[], available: ProviderInterface[], selected: ProviderInterface[]) {
    const eligibleNames = new Set(available.map(provider => normalizeProviderName(provider.name)));
    const selectedNames = new Set(selected.map(provider => normalizeProviderName(provider.name)));
    const configured = new Map<string, boolean>(this.config?.providers.map(provider => [
      normalizeProviderName(provider.provider), provider.enabled,
    ]));
    const rules = Object.freeze(matches.map(rule => Object.freeze({
      id: rule.id,
      pattern: rule.eventPattern,
      providers: Object.freeze(rule.providers.map(normalizeProviderName)),
      includeDefaults: rule.includeDefaults === true,
    })));
    const names = new Set([...configured.keys(), ...eligibleNames, ...rules.flatMap(rule => rule.providers)]);
    let providers = Array.from(names, (name): AnalyticsDebugProvider => {
      if (selectedNames.has(name)) return { name, selected: true, status: 'Dispatched' };
      const reason = eligibleNames.has(name) ? 'Excluded by routing'
        : configured.get(name) && this.config?.enabled ? 'Unavailable' : 'Disabled or unconfigured';
      return { name, selected: false, status: 'Skipped', reason };
    });
    let published = false;
    const publish = () => {
      published = true;
      this.reportDebugEvent(event, { stage: 'routed', rules, providers });
    };
    return {
      publish,
      failed(name: string) {
        const normalizedName = normalizeProviderName(name);
        providers = providers.map(provider => provider.name === normalizedName
          ? { ...provider, status: 'Failed' } : provider);
        if (published) publish();
      },
    };
  }

  private reportDebugEvent(event: AnalyticsEvent, routing: DebugRouting): void {
    if (!this.debugListeners.size) return;
    let snapshot = this.debugEvents.get(event);
    if (!snapshot) {
      snapshot = {
        id: ++this.debugEventId,
        name: event.name,
        timestamp: event.timestamp ?? new Date().toISOString(),
        properties: formatDebugProperties(event.properties),
      };
      this.debugEvents.set(event, snapshot);
    }
    const update: AnalyticsDebugEvent = Object.freeze({
      ...snapshot,
      kind: 'event',
      stage: routing.stage,
      reason: routing.reason,
      rules: routing.rules ?? Object.freeze([]),
      providers: Object.freeze((routing.providers ?? []).map(provider => Object.freeze({ ...provider }))),
    });
    for (const listener of this.debugListeners) listener(update);
  }

  private debugLifecycle(): AnalyticsDebugLifecycle {
    return Object.freeze({
      kind: 'lifecycle', status: this.status, configSource: this.configSource,
      refresh: this.refreshStatus, lastRefreshAt: this.lastRefreshAt,
    });
  }

  private reportDebugLifecycle(): void {
    if (!this.debugListeners.size) return;
    const update = this.debugLifecycle();
    for (const listener of this.debugListeners) listener(update);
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

  private deliver(provider: ProviderInterface, send: () => void | Promise<void>, onDebugFailure?: () => void): void {
    const onFailure = () => {
      this.report('warn', 'Analytics provider could not deliver an event', { provider: provider.name });
      onDebugFailure?.();
    };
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
