import { analytics } from '@analytics-demo/sdk';

declare const __ANALYTICS_CONFIG_URL__: string;

export function isLocalhost(): boolean {
  return ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
}

export async function startDemoAnalytics() {
  const configUrl = __ANALYTICS_CONFIG_URL__ || (isLocalhost()
    ? `${location.protocol}//${location.hostname}:4000/api/config/analytics-demo/sdk`
    : '');

  if (!configUrl) return 'Configuration missing';

  try {
    await analytics.init({ configUrl });
    switch (analytics.status) {
      case 'ready': return 'Ready';
      case 'disabled': return 'Disabled';
      case 'degraded': return 'Using fallback';
      default: return 'Unavailable';
    }
  } catch (error) {
    console.warn('Analytics initialization failed.', error);
    return 'Unavailable';
  }
}
