import { randomBytes } from 'node:crypto';

const localhost = ['localhost', '127.0.0.1'].map((host) => `http://${host}:5173`);

export function loadConfig(env = process.env) {
  const hosted = env.VERCEL === '1' || env.NODE_ENV === 'production';
  const databaseUrl = env.ANALYTICS_DEMO_DATABASE_URL || undefined;
  const jwtSecret = env.JWT_SECRET || (hosted ? undefined : randomBytes(32).toString('hex'));
  const adminEmail = env.DEMO_ADMIN_EMAIL?.trim().toLowerCase() || (hosted ? undefined : 'demo@example.test');
  const adminPassword = env.DEMO_ADMIN_PASSWORD || (hosted ? undefined : 'analytics-demo-local');
  const allowedOrigins = env.FRONTEND_URL?.split(',').map((origin) => origin.trim()).filter(Boolean) ?? [];

  if (hosted && !databaseUrl) throw new Error('ANALYTICS_DEMO_DATABASE_URL must point to the dedicated demo database');
  if (hosted && (!jwtSecret || jwtSecret.length < 32)) throw new Error('JWT_SECRET must contain at least 32 characters');
  if (!adminEmail || !adminPassword || Buffer.byteLength(adminPassword) > 72) {
    throw new Error('Set DEMO_ADMIN_EMAIL and a DEMO_ADMIN_PASSWORD of at most 72 bytes');
  }
  if (hosted && (adminPassword.length < 12 || adminPassword === 'analytics-demo-local')) {
    throw new Error('Set a unique DEMO_ADMIN_PASSWORD of at least 12 characters');
  }

  return {
    port: Number(env.PORT || 4000),
    host: env.HOST || '127.0.0.1',
    databaseUrl,
    embeddedPath: env.DEMO_PG_PATH || '.data/pg',
    jwtSecret,
    adminEmail,
    adminPassword,
    appGuid: env.DEMO_APP_GUID || 'analytics-demo',
    measurementId: env.DEMO_GA4_MEASUREMENT_ID || '',
    mixpanelToken: env.DEMO_MIXPANEL_PROJECT_TOKEN || '',
    mixpanelRegion: env.DEMO_MIXPANEL_REGION || 'us',
    allowedOrigins: hosted ? allowedOrigins : [...localhost, ...allowedOrigins],
  };
}
