import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const generated = join(__dirname, '..', 'build', 'smithyprojections', 'user-mock-example', 'source', 'mock-server', 'dist', 'index.js');

const { createMockServer } = await import(generated);

const server = createMockServer({
  server: { port: 0, host: '127.0.0.1', hotReload: false },
  admin: { enabled: true, port: 0, host: '127.0.0.1' },
  validation: 'strict',
  defaults: { latencyMs: 0, failureRate: 0 },
  operations: {},
  scenarios: {
    // Pre-declare scenario names so the X-Mock-Scenario header is recognized.
    // The override values are installed via the admin API by the e2e test —
    // this lets us exercise the admin install path while still using the header
    // resolver, which only honors names present in config.scenarios.
    flaky: {},
    'user-not-found': {},
  },
  state: { randomSeed: 1 },
  auth: {},
});

// server.listen() wraps fastify.listen() and returns { host, port } directly.
const main = await server.listen(0, '127.0.0.1');
const admin = server.listenAdmin
  ? await server.listenAdmin(0, '127.0.0.1')
  : null;

const out = {
  baseUrl: `http://${main.host}:${main.port}`,
  adminUrl: admin ? `http://${admin.host}:${admin.port}` : null,
};
writeFileSync(join(__dirname, 'address.json'), JSON.stringify(out, null, 2));
console.log(`server: ${out.baseUrl}  admin: ${out.adminUrl ?? '(disabled)'}`);

process.on('SIGTERM', async () => { await server.close(); process.exit(0); });
process.on('SIGINT', async () => { await server.close(); process.exit(0); });
