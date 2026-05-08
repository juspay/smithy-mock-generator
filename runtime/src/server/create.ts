import Fastify, { type FastifyInstance } from 'fastify';
import type { OperationDescriptor } from '../descriptors/operation';
import type { ShapeTable } from '../descriptors/shape';
import type { MockConfig } from '../config/schema';
import { OverrideRegistry } from '../overrides/registry';
import { ScenarioManager } from '../scenarios/manager';
import { StateStore } from '../state/store';
import { IdempotencyCache } from '../state/idempotency';
import { registerOperationRoute } from './routes';
import { buildAdminServer } from './admin';
import { loadSeed, writeSnapshot } from './persistence';
import type { RuntimeContext } from '../middleware/types';

export interface MockServerOptions {
  shapes: ShapeTable;
  operations: OperationDescriptor[];
  config: MockConfig;
}

export interface MockServer {
  fastify: FastifyInstance;
  context: RuntimeContext;
  listen(port?: number, host?: string): Promise<{ port: number; host: string }>;
  listenAdmin?: (port?: number, host?: string) => Promise<{ port: number; host: string }>;
  close(): Promise<void>;
}

export function createMockServer(opts: MockServerOptions): MockServer {
  const fastify = Fastify({ logger: false });
  const operationIndex = new Map<string, OperationDescriptor>();
  for (const op of opts.operations) operationIndex.set(op.id, op);

  const context: RuntimeContext = {
    shapes: opts.shapes,
    operations: opts.operations,
    operationIndex,
    config: opts.config,
    overrides: new OverrideRegistry(opts.config),
    scenarios: new ScenarioManager(opts.config),
    state: new StateStore(),
    idempotency: new IdempotencyCache(),
  };

  loadSeed(opts.config.state.seed, context.state);

  for (const op of opts.operations) registerOperationRoute(fastify, op, context);

  const adminApp = opts.config.admin.enabled ? buildAdminServer(context) : undefined;

  return {
    fastify,
    context,
    async listen(port?: number, host?: string) {
      const address = await fastify.listen({ port: port ?? opts.config.server.port, host: host ?? opts.config.server.host });
      const url = new URL(address);
      return { port: Number(url.port), host: url.hostname };
    },
    ...(adminApp ? {
      listenAdmin: async (port?: number, host?: string) => {
        const address = await adminApp.listen({ port: port ?? opts.config.admin.port, host: host ?? opts.config.admin.host });
        const url = new URL(address);
        return { port: Number(url.port), host: url.hostname };
      },
    } : {}),
    async close() {
      writeSnapshot(opts.config.state.snapshot, context.state);
      if (adminApp) await adminApp.close();
      await fastify.close();
    },
  };
}
