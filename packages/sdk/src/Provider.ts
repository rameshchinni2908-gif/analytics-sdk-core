import type { ProviderConfig } from './Configuration.js';

export type EventProperties = Record<string, unknown>;

export interface AnalyticsEvent {
  name: string;
  properties?: EventProperties;
  category?: string;
  timestamp?: string;
  metadata?: EventProperties;
}

export type ProviderOptions = Pick<ProviderConfig, 'config' | 'scriptUrl' | 'integrity'>;
type ProviderOperation = void | Promise<void>;

export interface ProviderInterface {
  name: string;
  version?: string;
  preload?(options: ProviderOptions): ProviderOperation;
  init(options: ProviderOptions): ProviderOperation;
  track(event: AnalyticsEvent): ProviderOperation;
  page?(name: string, properties?: EventProperties): ProviderOperation;
  identify?(userId: string, traits?: EventProperties): ProviderOperation;
  isReady?(): boolean;
}

export function trackingProperties(event: AnalyticsEvent): EventProperties {
  return {
    ...event.properties,
    ...(event.category ? { event_category: event.category } : {}),
    ...(event.timestamp ? { timestamp: event.timestamp } : {}),
  };
}
