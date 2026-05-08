import { randomUUID } from 'node:crypto';
import type { OperationDescriptor } from '../descriptors/operation';
import type { ShapeTable, StructureDescriptor } from '../descriptors/shape';
import { extractIdentifier, type Identifier, type StateStore } from './store';
import { encodeCursor, decodeCursor } from './paginate';
import { IdempotencyCache } from './idempotency';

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

  // Check if input contains explicit ID values (even if not in input shape)
  const explicitFromInput: Identifier = {};
  for (const [name, m] of Object.entries((r as StructureDescriptor).members)) {
    if (m.traits.required && m.target === 'smithy.api#String' && (name === 'userId' || /Id$/.test(name))) {
      const v = input[name];
      if (v !== undefined && v !== null) {
        explicitFromInput[name] = String(v);
      }
    }
  }
  if (Object.keys(explicitFromInput).length > 0) {
    return { id: explicitFromInput, input };
  }

  // Generate new IDs
  const generated: Identifier = {};
  const newInput: Record<string, unknown> = { ...input };
  for (const [name, m] of Object.entries((r as StructureDescriptor).members)) {
    if (m.traits.required && m.target === 'smithy.api#String' && (name === 'userId' || /Id$/.test(name))) {
      const value = randomUUID();
      generated[name] = value;
      newInput[name] = value;
    }
  }
  return { id: generated, input: newInput };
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
  const record = inflated;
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
  store.put(op.resource, id, inflated);
  return { kind: 'ok', body: wrap(op, shapes, inflated), record: inflated };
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
