import app from './app.js';

const port = Number(process.env.PORT || 4000);
const host = process.env.HOST || '127.0.0.1';
const server = app.listen(port, host, () => {
  console.log(`Analytics Config API listening on http://${host}:${port}`);
});

function shutdown() {
  server.close(async () => {
    await app.locals.database.close();
  });
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
