import { randomUUID } from 'node:crypto';
import { generateId } from './db.js';
import { applicationInput, providerInput, RequestError, routingInput } from './validation.js';

const apps = 'analytics_demo.applications';
const providers = 'analytics_demo.providers';
const rules = 'analytics_demo.routing_rules';

// Keep the API's camelCase field names while allowing provider settings to retain their original keys.
function transform(row) {
  const { owner_id: _ownerId, ...fields } = row;
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [
    key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase()), value,
  ]));
}

async function requireRow(database, statement, values, resource) {
  const { rows: [row] } = await database.query(statement, values);
  if (!row) throw new RequestError(404, `${resource} not found`);
  return row;
}

// Column names come from the route input validators and are never taken directly from a request.
async function update(database, table, fields, condition, identifiers) {
  const entries = Object.entries(fields);
  if (entries.length === 0) return;

  const set = entries.map(([key], index) => `${key} = $${identifiers.length + index + 1}`).join(', ');
  await database.query(`UPDATE ${table} SET ${set}, updated_at = CURRENT_TIMESTAMP WHERE ${condition}`, [
    ...identifiers, ...entries.map(([, value]) => value),
  ]);
}

const selectApplication = `
  SELECT a.*, counts.provider_count, counts.active_providers, 0 AS events
  FROM ${apps} a
  CROSS JOIN LATERAL (
    SELECT COUNT(*)::int AS provider_count, COUNT(*) FILTER (WHERE p.enabled)::int AS active_providers
    FROM ${providers} p WHERE p.app_id = a.id
  ) counts`;

export function createRepository(database) {
  async function application(id, ownerId, client = database) {
    return requireRow(client, `${selectApplication} WHERE a.id = $1 AND a.owner_id = $2`, [id, ownerId], 'Application');
  }

  async function provider(id, ownerId, client = database, locking = '') {
    return requireRow(client, `
      SELECT p.* FROM ${providers} p JOIN ${apps} a ON a.id = p.app_id
      WHERE p.id = $1 AND a.owner_id = $2 ${locking}`, [id, ownerId], 'Provider');
  }

  async function rule(appId, id, client = database) {
    return requireRow(client, `SELECT * FROM ${rules} WHERE app_id = $1 AND id = $2`, [appId, id], 'Routing rule');
  }

  async function applicationConfig(app, publicOnly) {
    const [providerResult, ruleResult] = await Promise.all([
      database.query(`SELECT * FROM ${providers} WHERE app_id = $1 ${publicOnly ? 'AND enabled' : ''} ORDER BY priority, id`, [app.id]),
      database.query(`SELECT * FROM ${rules} WHERE app_id = $1 ORDER BY created_at, id`, [app.id]),
    ]);
    return { application: transform(app), providers: providerResult.rows.map(transform), routing: ruleResult.rows.map(transform) };
  }

  return {
    async listApplications(ownerId) {
      const { rows } = await database.query(`${selectApplication} WHERE a.owner_id = $1 ORDER BY a.created_at DESC`, [ownerId]);
      return rows.map(transform);
    },

    async getApplication(id, ownerId) {
      return transform(await application(id, ownerId));
    },

    async createApplication(ownerId, body) {
      const input = applicationInput(body);
      const id = generateId('app');
      await database.query(`INSERT INTO ${apps} (id, guid, owner_id, name, type, env, description) VALUES ($1, $2, $3, $4, $5, $6, $7)`, [
        id, randomUUID(), ownerId, input.name, input.type, input.env, input.description,
      ]);
      return transform(await application(id, ownerId));
    },

    async updateApplication(id, ownerId, body) {
      const input = applicationInput(body, true);
      return database.transaction(async (client) => {
        await update(client, apps, input, 'id = $1 AND owner_id = $2', [id, ownerId]);
        return transform(await application(id, ownerId, client));
      });
    },

    async deleteApplication(id, ownerId) {
      await requireRow(database, `DELETE FROM ${apps} WHERE id = $1 AND owner_id = $2 RETURNING id`, [id, ownerId], 'Application');
    },

    async getSavedConfig(id, ownerId) {
      return applicationConfig(await application(id, ownerId), false);
    },

    async getPublicConfig(guid) {
      const app = await requireRow(database, `${selectApplication} WHERE a.guid = $1`, [guid], 'Application');
      return applicationConfig(app, true);
    },

    async listProviders(appId, ownerId) {
      await application(appId, ownerId);
      const { rows } = await database.query(`SELECT * FROM ${providers} WHERE app_id = $1 ORDER BY priority, id`, [appId]);
      return rows.map(transform);
    },

    async getProvider(id, ownerId) {
      return transform(await provider(id, ownerId));
    },

    async createProvider(appId, ownerId, body) {
      await application(appId, ownerId);
      const input = providerInput(body);
      const { rows: [row] } = await database.query(`
        INSERT INTO ${providers} (id, app_id, name, type, enabled, script_url, priority, config)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`, [
        generateId('provider'), appId, input.name, input.type, input.enabled, input.scriptUrl, input.priority, input.config,
      ]);
      return transform(row);
    },

    async updateProvider(id, ownerId, body) {
      return database.transaction(async (client) => {
        const current = await provider(id, ownerId, client, 'FOR UPDATE OF p');
        const { scriptUrl, ...input } = providerInput(body, current);
        await update(client, providers, { ...input, script_url: scriptUrl }, 'id = $1', [id]);
        return transform(await provider(id, ownerId, client));
      });
    },

    async deleteProvider(id, ownerId) {
      await requireRow(database, `
        DELETE FROM ${providers} p USING ${apps} a
        WHERE p.id = $1 AND p.app_id = a.id AND a.owner_id = $2 RETURNING p.id`, [id, ownerId], 'Provider');
    },

    async listRules(appId, ownerId) {
      await application(appId, ownerId);
      const { rows } = await database.query(`SELECT * FROM ${rules} WHERE app_id = $1 ORDER BY created_at, id`, [appId]);
      return rows.map(transform);
    },

    async getRule(appId, id, ownerId) {
      await application(appId, ownerId);
      return transform(await rule(appId, id));
    },

    async createRule(appId, ownerId, body) {
      await application(appId, ownerId);
      const input = routingInput(body);
      const { rows: [row] } = await database.query(`
        INSERT INTO ${rules} (id, app_id, event_pattern, providers, enabled, include_defaults)
        VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`, [
        generateId('rule'), appId, input.event_pattern, input.providers, input.enabled, input.include_defaults,
      ]);
      return transform(row);
    },

    async updateRule(appId, id, ownerId, body) {
      await application(appId, ownerId);
      const input = routingInput(body, true);
      return database.transaction(async (client) => {
        await update(client, rules, input, 'app_id = $1 AND id = $2', [appId, id]);
        return transform(await rule(appId, id, client));
      });
    },

    async deleteRule(appId, id, ownerId) {
      await application(appId, ownerId);
      await requireRow(database, `DELETE FROM ${rules} WHERE app_id = $1 AND id = $2 RETURNING id`, [appId, id], 'Routing rule');
    },
  };
}
