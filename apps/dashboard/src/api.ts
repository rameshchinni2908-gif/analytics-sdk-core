export const apiBase = (import.meta.env.VITE_API_BASE_URL || (import.meta.env.DEV ? 'http://localhost:4000' : '')).replace(/\/$/, '');

export type ProviderType = 'google-analytics' | 'mixpanel';
export const providerNames: Record<ProviderType, string> = {
  'google-analytics': 'Google Analytics 4',
  mixpanel: 'Mixpanel',
};

export interface AppFields { name: string; type: string; env: string; description: string }
export interface Application extends AppFields { id: string; guid: string }
export interface ProviderFields {
  name: string;
  type: ProviderType;
  enabled: boolean;
  priority: number;
  config: { measurementId?: string; token?: string; region?: string };
}
export interface Provider extends ProviderFields { id: string }
export interface RuleFields { eventPattern: string; providers: ProviderType[]; enabled: boolean; includeDefaults: boolean }
export interface Rule extends RuleFields { id: string }
export interface SavedConfig { application: Application; providers: Provider[]; routing: Rule[] }
export interface Session { token: string; user: { email: string } }

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function request<T>(path: string, token?: string, method = 'GET', body?: object, signal?: AbortSignal): Promise<T> {
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (body) headers.set('Content-Type', 'application/json');

  let response: Response;
  try {
    response = await fetch(`${apiBase}/api${path}`, { method, headers, body: body && JSON.stringify(body), signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(0, 'Could not reach the configuration API. Check that it is running and accessible.');
  }
  if (response.status === 204) return undefined as T;
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.success) {
    throw new ApiError(response.status, result?.error || result?.message || 'The configuration API returned an unexpected response.');
  }
  return result.data as T;
}
