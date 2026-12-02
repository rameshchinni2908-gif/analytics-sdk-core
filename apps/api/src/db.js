import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import { providerInput } from './validation.js';

// The demo uses a separate namespace as an additional safeguard against touching existing tables.
const migration = `
CREATE SCHEMA IF NOT EXISTS analytics_demo;

CREATE TABLE IF NOT EXISTS analytics_demo.users (
  id text PRIMARY KEY,
  email text NOT NULL UNIQUE,
  name text NOT NULL,
  password_hash text NOT NULL
);

CREATE TABLE IF NOT EXISTS analytics_demo.applications (
  id text PRIMARY KEY,
  guid text NOT NULL UNIQUE,
  owner_id text NOT NULL REFERENCES analytics_demo.users(id),
  name text NOT NULL,
  type text NOT NULL,
  env text NOT NULL,
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS applications_owner_idx ON analytics_demo.applications(owner_id);

CREATE TABLE IF NOT EXISTS analytics_demo.providers (
  id text PRIMARY KEY,
  app_id text NOT NULL REFERENCES analytics_demo.applications(id) ON DELETE CASCADE,
  name text NOT NULL,
  type text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  script_url text NOT NULL,
  priority integer NOT NULL DEFAULT 1,
  config jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (app_id, type)
);

CREATE TABLE IF NOT EXISTS analytics_demo.routing_rules (
  id text PRIMARY KEY,
  app_id text NOT NULL REFERENCES analytics_demo.applications(id) ON DELETE CASCADE,
  event_pattern text NOT NULL,
  providers text[] NOT NULL DEFAULT '{}',
  enabled boolean NOT NULL DEFAULT true,
  include_defaults boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS routing_rules_app_idx ON analytics_demo.routing_rules(app_id);
`;

export function generateId(prefix) {
  return `${prefix}-${randomUUID()}`;
}

async function seedDemo(client, config) {
  const { rows: users } = await client.query('SELECT id FROM analytics_demo.users WHERE email = $1', [config.adminEmail]);
  let userId = users[0]?.id;
  if (!userId) {
    userId = generateId('user');
    await client.query('INSERT INTO analytics_demo.users (id, email, name, password_hash) VALUES ($1, $2, $3, $4)', [
      userId, config.adminEmail, 'Demo administrator', await bcrypt.hash(config.adminPassword, 12),
    ]);
  }

  const appId = generateId('app');
  const { rows: apps } = await client.query(
    `INSERT INTO analytics_demo.applications (id, guid, owner_id, name, type, env, description)
     VALUES ($1, $2, $3, 'Analytics Demo Store', 'web', 'development', 'The Angular host and two federated remotes.')
     ON CONFLICT (guid) DO NOTHING RETURNING id`,
    [appId, config.appGuid, userId],
  );
  if (!apps.length) return;

  const providers = [
    providerInput({
      name: 'Google Analytics 4', type: 'google-analytics', enabled: Boolean(config.measurementId),
      priority: 1, config: { measurementId: config.measurementId },
    }),
    providerInput({
      name: 'Mixpanel', type: 'mixpanel', enabled: Boolean(config.mixpanelToken),
      priority: 2, config: { token: config.mixpanelToken, region: config.mixpanelRegion },
    }),
  ];
  for (const provider of providers) {
    await client.query(
      `INSERT INTO analytics_demo.providers (id, app_id, name, type, enabled, script_url, priority, config)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [generateId('provider'), appId, provider.name, provider.type, provider.enabled, provider.scriptUrl, provider.priority, provider.config],
    );
  }

  const rules = [
    ['page_view', ['google-analytics', 'mixpanel']],
    ['product_view', ['mixpanel']],
    ['add_to_cart', ['google-analytics']],
    ['begin_checkout', ['google-analytics', 'mixpanel']],
  ];
  for (const [eventPattern, destinationProviders] of rules) {
    await client.query(
      'INSERT INTO analytics_demo.routing_rules (id, app_id, event_pattern, providers) VALUES ($1, $2, $3, $4)',
      [generateId('rule'), appId, eventPattern, destinationProviders],
    );
  }
}

export function createDatabase(config) {
  let connection;
  let ready;

  async function initialize() {
    if (config.databaseUrl) {
      connection ??= new pg.Pool({ connectionString: config.databaseUrl, max: 3, connectionTimeoutMillis: 5000 });
      const client = await connection.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(427518631)');
        await client.query(migration);
        await seedDemo(client, config);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
      return;
    }

    const { PGlite } = await import('@electric-sql/pglite');
    if (!connection) {
      const path = config.embeddedPath.replace(/^file:\/\//, '');
      if (path && !/^(memory|idb|opfs-ahp):\/\//.test(path)) {
        await mkdir(dirname(resolve(path)), { recursive: true });
      }
      connection = await PGlite.create(config.embeddedPath);
    }
    await connection.transaction(async (transaction) => {
      await transaction.exec(migration);
      await seedDemo(transaction, config);
    });
  }

  function ensureReady() {
    ready ??= initialize().catch((error) => {
      ready = undefined;
      throw error;
    });
    return ready;
  }

  return {
    async query(statement, values = []) {
      await ensureReady();
      return connection.query(statement, values);
    },
    async transaction(work) {
      await ensureReady();
      if (!config.databaseUrl) return connection.transaction(work);

      const client = await connection.connect();
      try {
        await client.query('BEGIN');
        const result = await work(client);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },
    async close() {
      if (connection) await (config.databaseUrl ? connection.end() : connection.close());
    },
  };
}
