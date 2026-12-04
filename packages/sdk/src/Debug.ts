import type { ConfigurationResult } from './ConfigManager.js';
import type { SDKStatus } from './Configuration.js';
import type { EventProperties } from './Provider.js';

export interface AnalyticsDebugProvider {
  readonly name: string;
  readonly selected: boolean;
  readonly status: 'Dispatched' | 'Skipped' | 'Failed';
  readonly reason?: string;
}

export interface AnalyticsDebugRule {
  readonly id?: string;
  readonly pattern: string;
  readonly providers: readonly string[];
  readonly includeDefaults: boolean;
}

export interface AnalyticsDebugEvent {
  readonly kind: 'event';
  readonly id: number;
  readonly name: string;
  readonly timestamp: string;
  readonly properties: string;
  readonly stage: 'queued' | 'routed' | 'skipped';
  readonly reason?: string;
  readonly rules: readonly AnalyticsDebugRule[];
  readonly providers: readonly AnalyticsDebugProvider[];
}

export interface AnalyticsDebugLifecycle {
  readonly kind: 'lifecycle';
  readonly status: SDKStatus;
  readonly configSource?: ConfigurationResult['source'];
  readonly refresh: 'idle' | 'refreshing' | 'complete' | 'failed';
  readonly lastRefreshAt?: string;
}

export type AnalyticsDebugUpdate = AnalyticsDebugEvent | AnalyticsDebugLifecycle;

// Allow only public demo fields. Unknown fields and identity data stay masked.
const publicFields = new Set([
  'source', 'destination', 'page_path', 'view_name', 'item_id', 'item_name', 'item_category',
  'price', 'quantity', 'currency', 'value', 'items', 'items_count', 'depth_percent', 'duration_ms',
]);

function mask(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return value.slice(0, 200);
  if (value == null || typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value !== 'object' || depth >= 5) return '[redacted]';
  // Reading data descriptors avoids invoking getters or custom serializers.
  if (Array.isArray(value)) {
    return Array.from({ length: Math.min(value.length, 20) }, (_, index) =>
      mask(Object.getOwnPropertyDescriptor(value, String(index))?.value, depth + 1));
  }
  return Object.fromEntries(Object.entries(Object.getOwnPropertyDescriptors(value)).slice(0, 50)
    .filter(([, descriptor]) => descriptor.enumerable)
    .map(([key, descriptor]) => [key, publicFields.has(key) && 'value' in descriptor
      ? mask(descriptor.value, depth + 1) : '[redacted]']));
}

export function formatDebugProperties(properties?: EventProperties): string {
  try {
    return JSON.stringify(mask(properties ?? {}), null, 2) ?? '[properties unavailable]';
  } catch {
    return '[properties unavailable]';
  }
}
