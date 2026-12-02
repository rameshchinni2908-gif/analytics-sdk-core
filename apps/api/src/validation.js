export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const providerTypes = ['google-analytics', 'mixpanel'];

function object(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RequestError(400, 'A JSON object is required');
  return value;
}

function text(value, field, maxLength, allowEmpty = false) {
  if (typeof value !== 'string' || value.trim().length > maxLength || (!allowEmpty && !value.trim())) {
    throw new RequestError(400, `${field} must be ${allowEmpty ? 'text' : 'non-empty text'} up to ${maxLength} characters`);
  }
  return value.trim();
}

function boolean(value, field) {
  if (typeof value !== 'boolean') throw new RequestError(400, `${field} must be true or false`);
  return value;
}

export function credentials(body) {
  const input = object(body);
  const email = text(input.email, 'Email', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof input.password !== 'string' || !input.password || Buffer.byteLength(input.password) > 72) {
    throw new RequestError(400, 'Enter a valid email address and password');
  }
  return { email, password: input.password };
}

export function applicationInput(body, partial = false) {
  const input = object(body);
  const result = {};
  for (const [key, length] of Object.entries({ name: 100, type: 40, env: 40 })) {
    if (!partial || key in input) result[key] = text(input[key], key, length);
  }
  if ('description' in input) result.description = text(input.description, 'Description', 500, true);
  if (!partial) result.description ??= '';
  return result;
}

function validateScriptUrl(value, expected) {
  if (value === undefined || value === '') return expected;

  let supplied;
  try {
    supplied = new URL(value);
  } catch {
    throw new RequestError(400, 'Select an official HTTPS provider script URL');
  }
  const canonical = new URL(expected);
  if (supplied.origin !== canonical.origin || supplied.pathname !== canonical.pathname || supplied.username || supplied.password) {
    throw new RequestError(400, 'Select an official HTTPS provider script URL');
  }
  return expected;
}

export function providerInput(body, current) {
  const input = object(body);
  const type = input.type ?? current?.type;
  if (!providerTypes.includes(type)) throw new RequestError(400, 'Provider type must be google-analytics or mixpanel');

  const name = text(input.name ?? current?.name, 'Name', 100);
  const enabled = boolean(input.enabled ?? current?.enabled ?? true, 'Enabled');
  const priority = input.priority ?? current?.priority ?? 1;
  if (!Number.isInteger(priority) || priority < 0 || priority > 1000) throw new RequestError(400, 'Priority must be an integer from 0 to 1000');

  const previousConfig = current?.type === type ? current.config : {};
  const settings = { ...previousConfig, ...(input.config === undefined ? {} : object(input.config)) };
  if (type === 'google-analytics') {
    const measurementId = text(settings.measurementId ?? '', 'GA4 measurement ID', 40, !enabled);
    if (measurementId && !/^G-[A-Z0-9]{4,30}$/.test(measurementId)) throw new RequestError(400, 'Enter a GA4 measurement ID beginning with G-');
    const scriptUrl = validateScriptUrl(input.scriptUrl, `https://www.googletagmanager.com/gtag/js${measurementId ? `?id=${measurementId}` : ''}`);
    return { name, type, enabled, priority, scriptUrl, config: { measurementId } };
  }

  const token = text(settings.token ?? '', 'Mixpanel project token', 128, !enabled);
  if (token && !/^[a-zA-Z0-9_-]{8,128}$/.test(token)) throw new RequestError(400, 'Enter a valid Mixpanel project token');
  const region = settings.region ?? 'us';
  if (!['us', 'eu', 'in'].includes(region)) throw new RequestError(400, 'Mixpanel region must be us, eu or in');
  const scriptUrl = validateScriptUrl(input.scriptUrl, 'https://cdn.mxpnl.com/libs/mixpanel-2-latest.min.js');
  return { name, type, enabled, priority, scriptUrl, config: { token, region } };
}

export function toggleInput(body) {
  return { enabled: boolean(object(body).enabled, 'Enabled') };
}

export function routingInput(body, partial = false) {
  const input = object(body);
  const result = {};

  if (!partial || 'eventPattern' in input) {
    result.event_pattern = text(input.eventPattern, 'Event pattern', 100);
    if (!/^[\w.*:-]+$/.test(result.event_pattern)) throw new RequestError(400, 'Event patterns may use letters, numbers, underscores, dots, colons, hyphens and *');
  }
  if (!partial || 'providers' in input) {
    if (!Array.isArray(input.providers) || input.providers.length > 10 || input.providers.some((type) => !providerTypes.includes(type))) {
      throw new RequestError(400, 'Select supported providers for the rule');
    }
    result.providers = [...new Set(input.providers)];
  }
  if (!partial || 'enabled' in input) result.enabled = boolean('enabled' in input ? input.enabled : true, 'Enabled');
  if (!partial || 'includeDefaults' in input) result.include_defaults = boolean('includeDefaults' in input ? input.includeDefaults : false, 'Include defaults');
  return result;
}
