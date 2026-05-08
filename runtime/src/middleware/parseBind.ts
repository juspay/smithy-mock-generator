import type { OperationDescriptor } from '../descriptors/operation';
import type { MemberDescriptor, ShapeTable, StructureDescriptor } from '../descriptors/shape';

export interface RawRequest {
  pathParams: Record<string, string>;
  query: Record<string, string | string[] | undefined>;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
}

export type ParseBindResult =
  | { ok: true; input: Record<string, unknown> }
  | { ok: false; errors: Array<{ path: string; message: string }> };

export function parseBind(op: OperationDescriptor, shapes: ShapeTable, req: RawRequest): ParseBindResult {
  const inputShape = shapes[op.input];
  if (!inputShape || inputShape.kind !== 'structure') {
    return { ok: false, errors: [{ path: '', message: `input shape ${op.input} is not a structure` }] };
  }
  const errors: Array<{ path: string; message: string }> = [];
  const out: Record<string, unknown> = {};

  const members = (inputShape as StructureDescriptor).members;
  const bodyMembers: Array<[string, MemberDescriptor]> = [];

  for (const [name, m] of Object.entries(members)) {
    const t = m.traits;
    if (t.httpLabel) {
      const v = req.pathParams[name];
      if (v !== undefined) out[name] = coerce(m, v, errors, name);
    } else if (t.httpQuery) {
      const v = req.query[t.httpQuery];
      if (v !== undefined) out[name] = coerce(m, Array.isArray(v) ? v[0] : v, errors, name);
    } else if (t.httpHeader) {
      const v = req.headers[t.httpHeader.toLowerCase()];
      if (v !== undefined) out[name] = coerce(m, Array.isArray(v) ? v[0] : v, errors, name);
    } else if (t.httpPayload) {
      out[name] = req.body;
    } else {
      bodyMembers.push([name, m]);
    }
  }

  if (bodyMembers.length > 0) {
    if (req.body === undefined || req.body === null) {
      // No body, leave members unset; required validation runs later.
    } else if (typeof req.body !== 'object' || Array.isArray(req.body)) {
      errors.push({ path: '', message: 'body must be a JSON object' });
    } else {
      const body = req.body as Record<string, unknown>;
      for (const [name] of bodyMembers) {
        if (name in body) out[name] = body[name];
      }
    }
  }

  return errors.length ? { ok: false, errors } : { ok: true, input: out };
}

function coerce(member: MemberDescriptor, raw: string | undefined, errors: Array<{ path: string; message: string }>, path: string): unknown {
  if (raw === undefined) return undefined;
  switch (member.target) {
    case 'smithy.api#Integer':
    case 'smithy.api#Long': {
      const n = Number(raw);
      if (!Number.isFinite(n) || !Number.isInteger(n)) errors.push({ path, message: 'type: expected integer' });
      return n;
    }
    case 'smithy.api#Float':
    case 'smithy.api#Double': {
      const n = Number(raw);
      if (!Number.isFinite(n)) errors.push({ path, message: 'type: expected number' });
      return n;
    }
    case 'smithy.api#Boolean':
      if (raw === 'true') return true;
      if (raw === 'false') return false;
      errors.push({ path, message: 'type: expected boolean' });
      return raw;
    default:
      return raw;
  }
}
