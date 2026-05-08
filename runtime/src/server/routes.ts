import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { OperationDescriptor } from '../descriptors/operation';
import type { RuntimeContext } from '../middleware/types';
import { checkAuth } from '../middleware/auth';
import { parseBind } from '../middleware/parseBind';
import { validate } from '../middleware/validate';
import { synthesize } from '../middleware/synthesize';
import { applyLatency } from '../middleware/latency';
import { resolveOverride, type ResolvedOverride } from '../overrides/resolve';
import { handleCreate, handleRead, handleUpdate, handleDelete, handleList, handlePut } from '../state/lifecycle';
import { validationException, notFound, conflict, resolveModeledError } from '../errors/synthesized';
import { formatModeledError, formatSynthesizedError, type ErrorEnvelope } from '../errors/envelope';
import { Rng } from '../generator/rng';
import { canonicalJson } from '../util/canonicalJson';

export function registerOperationRoute(server: FastifyInstance, op: OperationDescriptor, ctx: RuntimeContext): void {
  const path = smithyUriToFastifyPath(op.http.uri);

  server.route({
    method: op.http.method.toUpperCase() as any,
    url: path,
    handler: async (req: FastifyRequest, reply: FastifyReply) => handleRequest(op, ctx, req, reply),
  });
}

function smithyUriToFastifyPath(uri: string): string {
  return uri.replace(/\{([^}+]+)\+?\}/g, ':$1');
}

async function handleRequest(op: OperationDescriptor, ctx: RuntimeContext, req: FastifyRequest, reply: FastifyReply): Promise<void> {
  const headers = req.headers as Record<string, string | string[] | undefined>;

  const authResult = checkAuth(op.auth, ctx.config.auth, headers);
  if (!authResult.ok) return send(reply, authResult.envelope);

  const parsed = parseBind(op, ctx.shapes, {
    pathParams: req.params as Record<string, string>,
    query: req.query as Record<string, string | string[] | undefined>,
    headers,
    body: req.body,
  });
  if (!parsed.ok) return send(reply, validationException(parsed.errors));

  if (ctx.config.validation === 'strict') {
    const errs = validate(op.input, parsed.input, ctx.shapes);
    if (errs.length) return send(reply, validationException(errs));
  } else if (ctx.config.validation === 'warn') {
    const errs = validate(op.input, parsed.input, ctx.shapes);
    if (errs.length) req.log.warn({ op: op.id, errs }, 'validation failed (warn mode)');
  }

  const scenarioHeader = pickHeader(headers, 'x-mock-scenario');
  const scenario = ctx.scenarios.resolveRequestScenario(scenarioHeader);

  const override = resolveOverride(ctx.overrides, ctx.config, op.id, scenario);

  if (override.failureRate > 0) {
    const requestKey = `${op.id}|${canonicalJson(parsed.input)}`;
    if (new Rng((ctx.config.state.randomSeed ^ hash(requestKey)) >>> 0).next() < override.failureRate) {
      const envelope = buildOverrideError(op, override, ctx);
      await applyLatency(override.latencyMs);
      return send(reply, envelope);
    }
  }

  if (override.error || override.body !== undefined || override.status !== undefined) {
    if (override.error || (override.status !== undefined && override.status >= 400 && override.body === undefined)) {
      const envelope = buildOverrideError(op, override, ctx);
      await applyLatency(override.latencyMs);
      return send(reply, envelope);
    }
    await applyLatency(override.latencyMs);
    reply.status(override.status ?? op.http.code);
    return reply.send(override.body ?? {});
  }

  const lifecycleResult = await runLifecycle(op, ctx, parsed.input);
  let body: unknown;
  let status = op.http.code;
  if (lifecycleResult.kind === 'envelope') return send(reply, lifecycleResult.envelope);
  if (lifecycleResult.kind === 'ok') {
    body = lifecycleResult.body;
    if (lifecycleResult.status !== undefined) status = lifecycleResult.status;
  } else {
    body = synthesize(op, ctx.shapes, {
      seed: ctx.config.state.randomSeed,
      requestKey: `${op.id}|${canonicalJson(parsed.input)}`,
    });
  }

  await applyLatency(override.latencyMs);
  reply.status(status);
  reply.send(body);
}

type LifecycleResolution =
  | { kind: 'ok'; body: unknown; status?: number }
  | { kind: 'envelope'; envelope: ErrorEnvelope }
  | { kind: 'fallback' };

async function runLifecycle(op: OperationDescriptor, ctx: RuntimeContext, input: Record<string, unknown>): Promise<LifecycleResolution> {
  if (!op.lifecycle) return { kind: 'fallback' };
  const ls = op.lifecycle;
  const r = ls === 'create' ? handleCreate(op, ctx.shapes, ctx.state, input, ctx.idempotency)
        : ls === 'read'   ? handleRead(op, ctx.shapes, ctx.state, input)
        : ls === 'update' ? handleUpdate(op, ctx.shapes, ctx.state, input)
        : ls === 'delete' ? handleDelete(op, ctx.shapes, ctx.state, input)
        : ls === 'list'   ? handleList(op, ctx.shapes, ctx.state, input)
        : ls === 'put'    ? handlePut(op, ctx.shapes, ctx.state, input)
        : null;
  if (!r) return { kind: 'fallback' };
  if (r.kind === 'ok') {
    return { kind: 'ok', body: r.body, ...(r.status !== undefined ? { status: r.status } : {}) };
  }
  if (r.kind === 'notFound') {
    const modeledId = resolveModeledError(op.errors, 'notFound', ctx.shapes);
    if (modeledId) {
      const shape = ctx.shapes[modeledId];
      const code = shape?.kind === 'structure' ? shape.errorTrait?.httpCode ?? 404 : 404;
      return { kind: 'envelope', envelope: formatModeledError({ shapeId: modeledId, httpCode: code, body: { message: `${op.resource} not found` } }) };
    }
    return { kind: 'envelope', envelope: notFound(op.resource ?? '', undefined) };
  }
  if (r.kind === 'conflict') {
    const modeledId = resolveModeledError(op.errors, 'conflict', ctx.shapes);
    if (modeledId) {
      const shape = ctx.shapes[modeledId];
      const code = shape?.kind === 'structure' ? shape.errorTrait?.httpCode ?? 409 : 409;
      return { kind: 'envelope', envelope: formatModeledError({ shapeId: modeledId, httpCode: code, body: { message: `${op.resource} already exists` } }) };
    }
    return { kind: 'envelope', envelope: conflict(op.resource ?? '', undefined) };
  }
  return { kind: 'fallback' };
}

function buildOverrideError(op: OperationDescriptor, override: ResolvedOverride, ctx: RuntimeContext): ErrorEnvelope {
  const e = override.error ? { error: override.error, status: override.status, body: override.body } : (override.onFailure ?? { status: 500 });
  if (e.error) {
    const shape = ctx.shapes[e.error];
    const httpCode = (shape?.kind === 'structure' && shape.errorTrait?.httpCode) || e.status || 500;
    return formatModeledError({ shapeId: e.error, httpCode, body: e.body ?? { message: 'configured error' } });
  }
  return formatSynthesizedError({
    code: 'ConfiguredError',
    message: 'configured error',
    status: e.status ?? 500,
    ...(typeof e.body === 'object' && e.body !== null ? { extra: e.body as Record<string, unknown> } : {}),
  });
}

function send(reply: FastifyReply, env: ErrorEnvelope): void {
  reply.status(env.statusCode);
  for (const [k, v] of Object.entries(env.headers)) reply.header(k, v);
  reply.send(env.body);
}

function pickHeader(headers: Record<string, string | string[] | undefined>, name: string): string | undefined {
  const v = headers[name];
  return Array.isArray(v) ? v[0] : v;
}

function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
