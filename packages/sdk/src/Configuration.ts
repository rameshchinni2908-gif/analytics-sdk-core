import { z } from 'zod';

const nonEmpty = z.string().trim().min(1);
const providerSchema = z.object({
  provider: nonEmpty,
  enabled: z.boolean(),
  scriptUrl: z.string().url().nullish(),
  config: z.record(z.string(), z.unknown()),
  integrity: z.string().optional(),
  priority: z.number().positive().optional(),
});

export const RoutingRuleSchema = z.object({
  id: nonEmpty.optional(),
  eventPattern: nonEmpty,
  providers: z.array(nonEmpty),
  enabled: z.boolean().optional(),
  includeDefaults: z.boolean().optional(),
});

export const ConfigurationSchema = z.object({
  enabled: z.boolean(),
  providers: z.array(providerSchema),
  routing: z.array(RoutingRuleSchema).optional(),
  debug: z.boolean().optional(),
  queueTimeout: z.number().positive().optional(),
  maxQueueSize: z.number().int().positive().max(1000).optional(),
  schemaVersion: z.string().optional(),
  enrichment: z.object({
    includeUrl: z.boolean().optional(),
    includeReferrer: z.boolean().optional(),
    includeUserAgent: z.boolean().optional(),
    includeScreenInfo: z.boolean().optional(),
    customFields: z.record(z.string(), z.unknown()).optional(),
  }).optional(),
});

export type RoutingRule = z.infer<typeof RoutingRuleSchema>;
export type Configuration = z.infer<typeof ConfigurationSchema>;
export type ProviderConfig = z.infer<typeof providerSchema>;

export interface InitOptions {
  timeout?: number;
  enablePolling?: boolean;
  pollingInterval?: number;
  fallbackConfig?: Configuration;
  allowedScriptHosts?: readonly string[];
}

export type Initialization = InitOptions & { configUrl: string };

export type SDKStatus = 'idle' | 'initializing' | 'ready' | 'degraded' | 'disabled' | 'error';
