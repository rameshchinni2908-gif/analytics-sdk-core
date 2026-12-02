import type { ProviderConfig } from './Configuration.js';
import { normalizeProviderName } from './EventRouter.js';
import type { ProviderInterface, ProviderOptions } from './Provider.js';
import { ScriptLoader } from './ScriptLoader.js';
import { GoogleAnalyticsProvider } from './providers/GoogleAnalyticsProvider.js';
import { MixpanelProvider } from './providers/MixpanelProvider.js';

type Provider = ProviderInterface & { getScriptUrl?(options: ProviderOptions): string | undefined };

function sortOptions(_key: string, value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const object = value as Record<string, unknown>;
  return Object.fromEntries(Object.keys(object).sort().map(key => [key, object[key]]));
}

export class ProviderRegistry {
  private readonly providers = new Map<string, Provider>();
  private readonly enabled = new Set<string>();
  private readonly initialized = new Map<string, string>();
  private readonly scriptLoader = new ScriptLoader();

  constructor(private readonly onFailure: (name: string) => void) {
    this.register(new GoogleAnalyticsProvider());
    this.register(new MixpanelProvider());
  }

  register(provider: ProviderInterface): boolean {
    const name = normalizeProviderName(provider.name);
    if (this.providers.has(name)) return false;
    this.providers.set(name, provider);
    return true;
  }

  getAll(): string[] {
    return Array.from(this.providers.keys());
  }

  getEnabled(): ProviderInterface[] {
    const available: ProviderInterface[] = [];
    for (const name of this.enabled) {
      const provider = this.providers.get(name);
      try {
        if (provider && provider.isReady?.() !== false) available.push(provider);
      } catch {
        this.onFailure(name);
      }
    }
    return available;
  }

  async apply(configured: ProviderConfig[], allowedScriptHosts: readonly string[]): Promise<boolean> {
    this.enabled.clear();
    const configurations = new Map(configured.map(config => [normalizeProviderName(config.provider), config]));
    const results = await Promise.all(Array.from(configurations, async ([name, config]) => {
      if (!config.enabled) return true;
      const provider = this.providers.get(name);
      if (!provider) {
        this.onFailure(name);
        return false;
      }

      const options = { config: config.config, scriptUrl: config.scriptUrl, integrity: config.integrity };
      const fingerprint = JSON.stringify(options, sortOptions);
      try {
        if (this.initialized.get(name) !== fingerprint || provider.isReady?.() === false) {
          const scriptUrl = provider.getScriptUrl
            ? provider.getScriptUrl(options)
            : this.validateCustomScript(config.scriptUrl, allowedScriptHosts);
          await provider.preload?.(options);
          if (scriptUrl) await this.scriptLoader.load(scriptUrl, options.integrity);
          await provider.init(options);
          if (provider.isReady?.() === false) throw new Error('Provider is unavailable');
          this.initialized.set(name, fingerprint);
        }
        this.enabled.add(name);
        return true;
      } catch {
        this.initialized.delete(name);
        this.onFailure(name);
        return false;
      }
    }));
    return results.every(Boolean);
  }

  private validateCustomScript(scriptUrl: ProviderOptions['scriptUrl'], allowedHosts: readonly string[]): string | undefined {
    if (!scriptUrl) return undefined;
    const url = new URL(scriptUrl);
    if (url.protocol !== 'https:' || url.username || url.password || !allowedHosts.includes(url.hostname)) {
      throw new Error('Analytics script host is not allowed');
    }
    return url.href;
  }
}
