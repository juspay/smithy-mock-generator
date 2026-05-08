import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const generated = join(__dirname, 'build', 'smithyprojections', 'superposition-mock-example', 'source', 'mock-server', 'dist', 'index.js');

const { createMockServer } = await import(generated);

const server = createMockServer({
  server: { port: 0, host: '127.0.0.1', hotReload: false },
  admin: { enabled: true, port: 0, host: '127.0.0.1' },
  validation: 'strict',
  defaults: { latencyMs: 0, failureRate: 0 },
  operations: {},
  scenarios: {},
  state: { randomSeed: 1 },
  auth: {
    // Superposition declares httpBearerAuth + httpBasicAuth at the service level.
    // Default to 'ignore' so the e2e doesn't need real credentials.
    'smithy.api#httpBearerAuth': { mode: 'ignore' },
    'smithy.api#httpBasicAuth': { mode: 'ignore' },
  },
});

const main = await server.listen(0, '127.0.0.1');
const admin = server.listenAdmin ? await server.listenAdmin(0, '127.0.0.1') : null;

const out = {
  baseUrl: `http://${main.host}:${main.port}`,
  adminUrl: admin ? `http://${admin.host}:${admin.port}` : null,
};
writeFileSync(join(__dirname, 'address.json'), JSON.stringify(out, null, 2));
console.log(`server: ${out.baseUrl}  admin: ${out.adminUrl ?? '(disabled)'}`);

process.on('SIGTERM', async () => { await server.close(); process.exit(0); });
process.on('SIGINT', async () => { await server.close(); process.exit(0); });
