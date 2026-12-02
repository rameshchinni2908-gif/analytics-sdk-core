import cors from 'cors';
import express from 'express';
import { createAuth } from './auth.js';
import { loadConfig } from './config.js';
import { createDatabase } from './db.js';
import { createRepository } from './repository.js';
import { RequestError, toggleInput } from './validation.js';

function sendSuccess(response, data, status = 200) {
  response.status(status).json({ success: true, data });
}

function sendMessage(response, message) {
  response.json({ success: true, message });
}

export function createApp(config = loadConfig(), database = createDatabase(config)) {
  const app = express();
  const auth = createAuth(database, config);
  const repository = createRepository(database);

  app.disable('x-powered-by');
  app.locals.database = database;
  app.use((_request, response, next) => {
    response.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    next();
  });

  // The SDK uses these unauthenticated configuration URLs from any permitted client application.
  app.use('/api/config', cors({ methods: ['GET', 'HEAD', 'OPTIONS'] }));
  app.get('/api/config/:appId', async (request, response) => {
    sendSuccess(response, await repository.getPublicConfig(request.params.appId));
  });
  app.get('/api/config/:appId/sdk', async (request, response) => {
    const { providers, routing } = await repository.getPublicConfig(request.params.appId);
    response.json({
      enabled: true,
      providers: providers.map(({ type, enabled, scriptUrl, config: settings }) => ({ provider: type, enabled, scriptUrl, config: settings })),
      routing: routing.map(({ id, eventPattern, providers: destinations, enabled, includeDefaults }) => ({
        id, eventPattern, providers: destinations, enabled, includeDefaults,
      })),
    });
  });

  app.use('/api', cors({ origin: config.allowedOrigins, allowedHeaders: ['Authorization', 'Content-Type'] }));
  app.use(express.json({ limit: '32kb' }));

  app.get('/', (_request, response) => sendSuccess(response, { service: 'Analytics Config API' }));
  app.get('/api/health', async (_request, response) => {
    try {
      await database.query('SELECT 1');
      sendSuccess(response, { status: 'ok', database: 'postgresql' });
    } catch (error) {
      console.error('PostgreSQL health check failed', error.code || error.name);
      throw new RequestError(503, 'Database unavailable');
    }
  });
  app.post('/api/auth/login', async (request, response) => sendSuccess(response, await auth.login(request.body)));

  const admin = express.Router();
  admin.use(auth.authenticateToken);

  admin.post('/auth/logout', (_request, response) => sendMessage(response, 'Signed out'));
  admin.post('/auth/refresh', (request, response) => sendSuccess(response, { token: auth.refreshToken(request.user) }));

  admin.get('/applications', async (request, response) => sendSuccess(response, await repository.listApplications(request.user.id)));
  admin.post('/applications', async (request, response) => sendSuccess(response, await repository.createApplication(request.user.id, request.body), 201));
  admin.get('/applications/:id', async (request, response) => sendSuccess(response, await repository.getApplication(request.params.id, request.user.id)));
  admin.put('/applications/:id', async (request, response) => sendSuccess(response, await repository.updateApplication(request.params.id, request.user.id, request.body)));
  admin.delete('/applications/:id', async (request, response) => {
    await repository.deleteApplication(request.params.id, request.user.id);
    sendMessage(response, 'Application deleted');
  });
  admin.get('/applications/:id/config', async (request, response) => sendSuccess(response, await repository.getSavedConfig(request.params.id, request.user.id)));

  admin.get('/applications/:appId/providers', async (request, response) => sendSuccess(response, await repository.listProviders(request.params.appId, request.user.id)));
  admin.post('/applications/:appId/providers', async (request, response) => sendSuccess(response, await repository.createProvider(request.params.appId, request.user.id, request.body), 201));
  admin.get('/providers/:id', async (request, response) => sendSuccess(response, await repository.getProvider(request.params.id, request.user.id)));
  admin.put('/providers/:id', async (request, response) => sendSuccess(response, await repository.updateProvider(request.params.id, request.user.id, request.body)));
  admin.delete('/providers/:id', async (request, response) => {
    await repository.deleteProvider(request.params.id, request.user.id);
    sendMessage(response, 'Provider deleted');
  });
  const toggle = async (request, response) => sendSuccess(response, await repository.updateProvider(request.params.id, request.user.id, toggleInput(request.body)));
  admin.post('/providers/:id/toggle', toggle);
  admin.patch('/providers/:id/toggle', toggle);

  const routing = '/applications/:appId/routing';
  admin.get(routing, async (request, response) => sendSuccess(response, await repository.listRules(request.params.appId, request.user.id)));
  admin.post(routing, async (request, response) => sendSuccess(response, await repository.createRule(request.params.appId, request.user.id, request.body), 201));
  admin.get(`${routing}/:ruleId`, async (request, response) => {
    const { appId, ruleId } = request.params;
    sendSuccess(response, await repository.getRule(appId, ruleId, request.user.id));
  });
  admin.put(`${routing}/:ruleId`, async (request, response) => {
    const { appId, ruleId } = request.params;
    sendSuccess(response, await repository.updateRule(appId, ruleId, request.user.id, request.body));
  });
  admin.delete(`${routing}/:ruleId`, async (request, response) => {
    const { appId, ruleId } = request.params;
    await repository.deleteRule(appId, ruleId, request.user.id);
    sendMessage(response, 'Routing rule deleted');
  });

  app.use('/api', admin);
  app.use((_request, _response, next) => next(new RequestError(404, 'Endpoint not found')));
  app.use((error, _request, response, next) => {
    if (response.headersSent) return next(error);

    let status = 500;
    let message = 'Internal server error';
    if (error instanceof RequestError) {
      status = error.status;
      message = error.message;
    } else if (error.code === '23505') {
      status = 409;
      message = 'This application already has a provider of that type';
    } else if (error.code === '23503') {
      status = 404;
      message = 'The requested resource no longer exists';
    } else if (error.type === 'entity.parse.failed' || error instanceof URIError) {
      status = 400;
      message = 'Malformed request';
    } else if (error.type === 'entity.too.large') {
      status = 413;
      message = 'Request body is too large';
    } else {
      console.error('Config API request failed', error.code || error.name);
    }
    response.status(status).json({ success: false, error: message, message });
  });

  return app;
}

export default createApp();
