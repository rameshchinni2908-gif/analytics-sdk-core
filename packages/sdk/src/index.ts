import { AnalyticsSDK } from './AnalyticsSDK.js';

export const analytics = AnalyticsSDK.getInstance();
export { AnalyticsSDK };
export type { LoggerHooks } from './AnalyticsSDK.js';
export type { AnalyticsDebugEvent, AnalyticsDebugLifecycle, AnalyticsDebugUpdate } from './Debug.js';
export { ConfigurationSchema, RoutingRuleSchema } from './Configuration.js';
export type {
  Configuration,
  Configuration as AnalyticsConfig,
  Initialization,
  InitOptions,
  ProviderConfig,
  RoutingRule,
  SDKStatus,
} from './Configuration.js';
export type {
  AnalyticsEvent,
  EventProperties,
  ProviderInterface,
  ProviderInterface as AnalyticsProvider,
  ProviderOptions,
} from './Provider.js';
export { GoogleAnalyticsProvider } from './providers/GoogleAnalyticsProvider.js';
export { MixpanelProvider } from './providers/MixpanelProvider.js';
