import { randomUUID } from 'node:crypto';
import type { OperationDescriptor } from '../descriptors/operation';
import type { ShapeTable, StructureDescriptor } from '../descriptors/shape';
import { extractIdentifier, type Identifier, type StateStore } from './store';
import { encodeCursor, decodeCursor } from './paginate';
import { IdempotencyCache } from './idempotency';
import { generateValue } from '../generator/faker';
import { rngForKey } from '../generator/rng';
import { canonicalJson } from '../util/canonicalJson';

export type LifecycleResult =
  | { kind: 'ok'; body: unknown; record: unknown; status?: number }
  | { kind: 'notFound'; resource: string; id?: Identifier }
  | { kind: 'conflict'; resource: string; id?: Identifier };

function getOutputWrapperMember(op: OperationDescriptor, shapes: ShapeTable, resource: string): string | undefined {
  const out = shapes[op.output];
  if (!out || out.kind !== 'structure') return undefined;

  // Pre-compute the resource's identifier member names (for indirect-match path).
  const resourceShape = shapes[resource];
  const resourceIdentifiers: string[] =
    resourceShape && resourceShape.kind === 'structure'
      ? Object.entries((resourceShape as StructureDescriptor).members)
          .filter(([, m]) => m.traits.resourceIdentifier !== undefined)
          .map(([name]) => name)
      : [];

  for (const [name, m] of Object.entries((out as StructureDescriptor).members)) {
    // Direct match: output member targets the resource shape itself.
    if (m.target === resource) return name;

    // Indirect match: output member targets a structure that carries all of the
    // resource's identifier members (typical Smithy 2.0 separated-resource-and-data pattern).
    if (resourceIdentifiers.length > 0) {
      const target = shapes[m.target];
      if (target && target.kind === 'structure') {
        const targetMembers = Object.keys((target as StructureDescriptor).members);
        if (resourceIdentifiers.every(id => targetMembers.includes(id))) {
          return name;
        }
      }
    }
  }
  return undefined;
}

function wrap(op: OperationDescriptor, shapes: ShapeTable, record: unknown): unknown {
  if (!op.resource) return record;
  const wrapper = getOutputWrapperMember(op, shapes, op.resource);
  if (!wrapper) return record;
  return { [wrapper]: record };
}

/**
 * For create / put, decide what to persist as the resource record.
 *
 * Pattern A — output is a wrapper structure (e.g. `output := { user: UserData }`):
 *   wrap() finds the wrapper member, the body becomes `{ user: <record> }`. The
 *   record is the inflated input — same as before.
 *
 * Pattern B — output IS the resource representation (e.g. `output: ContextResponse`
 *   where ContextResponse has `id`, `created_at`, etc. directly): there is no
 *   wrapper member to find, so wrap() returns the record unwrapped. The record
 *   must therefore satisfy the output structure on its own. The inflated input
 *   alone won't (it's missing fields like `created_at`); synthesize them via the
 *   faker, then overlay the input fields so client-supplied values win.
 *
 * The synthesis is deterministic per (op.id, canonical input) so subsequent
 * Reads return a stable record.
 */
function buildResourceRecord(
  op: OperationDescriptor,
  shapes: ShapeTable,
  inflatedInput: Record<string, unknown>,
): Record<string, unknown> {
  if (!op.resource) return inflatedInput;
  const wrapperMember = getOutputWrapperMember(op, shapes, op.resource);
  if (wrapperMember !== undefined) {
    // Pattern A: wrap() handles structuring; the record is just the input.
    return inflatedInput;
  }
  const out = shapes[op.output];
  if (!out || out.kind !== 'structure') return inflatedInput;

  // Pattern B: synthesize the output structure, then overlay input fields.
  const rng = rngForKey(1, `${op.id}|${canonicalJson(inflatedInput)}`);
  const synthesized = generateValue(op.output, shapes, rng) as Record<string, unknown>;
  return { ...synthesized, ...inflatedInput };
}

function findIdempotencyToken(
  op: OperationDescriptor,
  shapes: ShapeTable,
  input: Record<string, unknown>,
): string | undefined {
  const inputShape = shapes[op.input];
  if (!inputShape || inputShape.kind !== 'structure') return undefined;
  for (const [name, m] of Object.entries((inputShape as StructureDescriptor).members)) {
    if (m.traits.idempotencyToken && typeof input[name] === 'string') return input[name] as string;
  }
  return undefined;
}

function ensureIdentifier(
  op: OperationDescriptor,
  shapes: ShapeTable,
  input: Record<string, unknown>,
): { id: Identifier; input: Record<string, unknown> } {
  const explicit = extractIdentifier(op, shapes, input);
  if (explicit) return { id: explicit, input };

  const resource = op.resource!;
  const r = shapes[resource];
  if (!r || r.kind !== 'structure') throw new Error(`resource ${resource} is not a structure`);

  // Identifier members are members of the resource shape that carry the @resourceIdentifier
  // trait (the plugin emits these on synthesized resource structures). Fall back to the
  // legacy '*Id' regex heuristic only when no member is tagged — preserves compatibility
  // with hand-rolled fixtures (e.g. runtime/test/fixtures/simpleService.ts) that predate
  // the plugin's resource-shape emission.
  const allMembers = Object.entries((r as StructureDescriptor).members);
  let idMembers = allMembers.filter(
    ([, m]) => m.traits.resourceIdentifier !== undefined,
  );
  if (idMembers.length === 0) {
    idMembers = allMembers.filter(
      ([name, m]) =>
        m.traits.required &&
        m.target === 'smithy.api#String' &&
        (name === 'userId' || /Id$/.test(name)),
    );
  }

  const id: Identifier = {};
  const newInput: Record<string, unknown> = { ...input };
  for (const [name, m] of idMembers) {
    const fromInput = input[name];
    if (fromInput !== undefined && fromInput !== null) {
      id[name] = String(fromInput);
    } else if (m.target === 'smithy.api#String') {
      const v = randomUUID();
      id[name] = v;
      newInput[name] = v;
    }
    // Non-string identifiers without an input value are left unset and will surface
    // as a store-miss on the next read — generally a model misconfiguration.
  }

  return { id, input: newInput };
}

export function handleCreate(
  op: OperationDescriptor,
  shapes: ShapeTable,
  store: StateStore,
  input: Record<string, unknown>,
  cache?: IdempotencyCache,
): LifecycleResult {
  if (!op.resource) throw new Error(`operation ${op.id} has no resource`);
  const token = findIdempotencyToken(op, shapes, input);
  if (token && cache) {
    const cached = cache.get(op.resource, token);
    if (cached !== undefined) return { kind: 'ok', body: wrap(op, shapes, cached), record: cached };
  }
  const { id, input: inflated } = ensureIdentifier(op, shapes, input);
  if (store.has(op.resource, id)) return { kind: 'conflict', resource: op.resource, id };
  const record = buildResourceRecord(op, shapes, inflated);
  store.put(op.resource, id, record);
  if (token && cache) cache.set(op.resource, token, record);
  return { kind: 'ok', body: wrap(op, shapes, record), record };
}

export function handleRead(
  op: OperationDescriptor,
  shapes: ShapeTable,
  store: StateStore,
  input: Record<string, unknown>,
): LifecycleResult {
  if (!op.resource) throw new Error(`operation ${op.id} has no resource`);
  const id = extractIdentifier(op, shapes, input);
  if (!id) return { kind: 'notFound', resource: op.resource };
  const rec = store.get(op.resource, id);
  if (rec === undefined) return { kind: 'notFound', resource: op.resource, id };
  return { kind: 'ok', body: wrap(op, shapes, rec), record: rec };
}

export function handleUpdate(
  op: OperationDescriptor,
  shapes: ShapeTable,
  store: StateStore,
  input: Record<string, unknown>,
): LifecycleResult {
  if (!op.resource) throw new Error(`operation ${op.id} has no resource`);
  const id = extractIdentifier(op, shapes, input);
  if (!id) return { kind: 'notFound', resource: op.resource };
  const existing = store.get(op.resource, id);
  if (existing === undefined) return { kind: 'notFound', resource: op.resource, id };
  const merged: Record<string, unknown> = { ...(existing as Record<string, unknown>) };
  for (const [k, v] of Object.entries(input)) {
    if (v !== undefined) merged[k] = v;
  }
  store.put(op.resource, id, merged);
  return { kind: 'ok', body: wrap(op, shapes, merged), record: merged };
}

export function handleDelete(
  op: OperationDescriptor,
  shapes: ShapeTable,
  store: StateStore,
  input: Record<string, unknown>,
): LifecycleResult {
  if (!op.resource) throw new Error(`operation ${op.id} has no resource`);
  const id = extractIdentifier(op, shapes, input);
  if (!id) return { kind: 'notFound', resource: op.resource };
  const removed = store.delete(op.resource, id);
  if (!removed) return { kind: 'notFound', resource: op.resource, id };
  return { kind: 'ok', body: {}, record: undefined, status: op.http.code };
}

export function handlePut(
  op: OperationDescriptor,
  shapes: ShapeTable,
  store: StateStore,
  input: Record<string, unknown>,
): LifecycleResult {
  if (!op.resource) throw new Error(`operation ${op.id} has no resource`);
  const { id, input: inflated } = ensureIdentifier(op, shapes, input);
  const record = buildResourceRecord(op, shapes, inflated);
  store.put(op.resource, id, record);
  return { kind: 'ok', body: wrap(op, shapes, record), record };
}

const DEFAULT_PAGE_SIZE = 20;

export function handleList(
  op: OperationDescriptor,
  shapes: ShapeTable,
  store: StateStore,
  input: Record<string, unknown>,
): LifecycleResult {
  if (!op.resource) throw new Error(`operation ${op.id} has no resource`);
  const p = op.paginated;
  const pageSize = (p?.pageSize ? (input[p.pageSize] as number | undefined) : undefined) ?? DEFAULT_PAGE_SIZE;
  const tokenField = p?.inputToken;
  const token = tokenField ? (input[tokenField] as string | undefined) : undefined;
  const { offset } = decodeCursor(token);

  const all = store.list(op.resource);
  const slice = all.slice(offset, offset + pageSize);
  const nextOffset = offset + slice.length;
  const hasMore = nextOffset < all.length;

  const itemsField = p?.items ?? 'items';
  const outputTokenField = p?.outputToken ?? 'nextToken';

  const body: Record<string, unknown> = { [itemsField]: slice };
  if (hasMore) body[outputTokenField] = encodeCursor({ offset: nextOffset });

  return { kind: 'ok', body, record: slice };
}

export { wrap as wrapForTest, ensureIdentifier as ensureIdentifierForTest };
