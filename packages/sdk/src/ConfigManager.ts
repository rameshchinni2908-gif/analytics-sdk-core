import { ConfigurationSchema, type Configuration, type InitOptions } from './Configuration.js';

const cacheAgeMs = 24 * 60 * 60 * 1000;
const defaultConfig: Configuration = { enabled: false, providers: [] };

export interface ConfigurationResult {
  config: Configuration;
  source: 'remote' | 'cache' | 'fallback';
}

export class ConfigManager {
  async fetchConfig(url: string, options: InitOptions): Promise<ConfigurationResult> {
    const configUrl = typeof window === 'undefined' ? url : new URL(url, window.location.href).href;
    const key = 'analytics_sdk_config:' + configUrl;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeout ?? 10_000);

    try {
      const response = await fetch(configUrl, { cache: 'no-store', signal: controller.signal });
      if (response.status === 401 || response.status === 403 || response.status === 404 || response.status === 410) {
        this.writeCache(key, defaultConfig);
        return { config: defaultConfig, source: 'remote' };
      }
      if (!response.ok) throw new Error('Configuration request failed');
      const config = ConfigurationSchema.parse(await response.json());
      this.writeCache(key, config);
      return { config, source: 'remote' };
    } catch {
      const cached = this.readCache(key);
      if (cached) return { config: cached, source: 'cache' };
      const fallback = ConfigurationSchema.safeParse(options.fallbackConfig);
      return { config: fallback.success ? fallback.data : defaultConfig, source: 'fallback' };
    } finally {
      clearTimeout(timer);
    }
  }

  private readCache(key: string): Configuration | undefined {
    try {
      const entry = JSON.parse(globalThis.localStorage.getItem(key) ?? 'null');
      if (entry && Number.isFinite(entry.timestamp) && Date.now() - entry.timestamp <= cacheAgeMs) {
        return ConfigurationSchema.parse(entry.config);
      }
    } catch {
      // Storage can be blocked or contain an obsolete configuration.
    }
    return undefined;
  }

  private writeCache(key: string, config: Configuration): void {
    try {
      globalThis.localStorage.setItem(key, JSON.stringify({ config, timestamp: Date.now() }));
    } catch {
      // Configuration still works when storage is unavailable.
    }
  }
}
