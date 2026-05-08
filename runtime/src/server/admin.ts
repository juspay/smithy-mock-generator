import Fastify, { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { RuntimeContext } from '../middleware/types';

const OverrideBody = z.object({
  latencyMs: z.number().int().nonnegative().optional(),
  failureRate: z.number().min(0).max(1).optional(),
  status: z.number().int().min(100).max(599).optional(),
  body: z.unknown().optional(),
  error: z.string().optional(),
  onFailure: z.object({
    error: z.string().optional(),
    status: z.number().int().min(100).max(599).optional(),
    body: z.unknown().optional(),
  }).strict().optional(),
}).strict();

export function buildAdminServer(ctx: RuntimeContext): FastifyInstance {
  const app = Fastify({ logger: false });

  app.get('/admin/scenarios', async (_req, reply) => {
    reply.send({ scenarios: ctx.scenarios.listScenarios(), active: ctx.scenarios.getActive() ?? null });
  });

  app.post('/admin/scenarios/active', async (req, reply) => {
    const body = z.object({ name: z.string().nullable() }).parse(req.body);
    try {
      ctx.scenarios.setActive(body.name === null ? undefined : body.name);
      reply.status(204).send();
    } catch (err) {
      reply.status(400).send({ message: (err as Error).message });
    }
  });

  app.post('/admin/operations/:opId/override', async (req, reply) => {
    const opId = decodeURIComponent((req.params as { opId: string }).opId);
    const scenario = (req.query as { scenario?: string }).scenario;
    const parsed = OverrideBody.safeParse(req.body);
    if (!parsed.success) {
      reply.status(400).send({ message: parsed.error.message });
      return;
    }
    if (!ctx.operationIndex.has(opId)) {
      reply.status(404).send({ message: `unknown operation: ${opId}` });
      return;
    }
    ctx.overrides.set(opId, scenario, parsed.data);
    reply.status(204).send();
  });

  app.delete('/admin/operations/:opId/override', async (req, reply) => {
    const opId = decodeURIComponent((req.params as { opId: string }).opId);
    const scenario = (req.query as { scenario?: string }).scenario;
    ctx.overrides.clear(opId, scenario);
    reply.status(204).send();
  });

  app.get('/admin/state/export', async (_req, reply) => {
    reply.send(ctx.state.export());
  });

  app.post('/admin/state/import', async (req, reply) => {
    const mode = ((req.query as { mode?: string }).mode === 'merge' ? 'merge' : 'replace') as 'merge' | 'replace';
    if (typeof req.body !== 'object' || req.body === null) {
      reply.status(400).send({ message: 'body must be a JSON object' });
      return;
    }
    ctx.state.import(req.body as Record<string, Record<string, unknown>>, mode);
    reply.status(204).send();
  });

  app.post('/admin/state/reset', async (_req, reply) => {
    ctx.state.reset();
    reply.status(204).send();
  });

  return app;
}
