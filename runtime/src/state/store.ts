import type { OperationDescriptor } from '../descriptors/operation';
import type { ShapeTable, StructureDescriptor } from '../descriptors/shape';

export type Identifier = Record<string, string>;

export function identifierKey(id: Identifier): string {
  const keys = Object.keys(id).sort();
  return keys.map(k => `${k}=${id[k]}`).join('&');
}

export function extractIdentifier(
  op: OperationDescriptor,
  shapes: ShapeTable,
  input: Record<string, unknown>,
): Identifier | undefined {
  const inputShape = shapes[op.input];
  if (!inputShape || inputShape.kind !== 'structure') return undefined;
  const out: Identifier = {};
  let found = false;
  for (const [name, member] of Object.entries((inputShape as StructureDescriptor).members)) {
    const idName = member.traits.resourceIdentifier;
    if (!idName) continue;
    const v = input[name];
    if (v === undefined || v === null) continue;
    out[idName] = String(v);
    found = true;
  }
  return found ? out : undefined;
}

export class StateStore {
  private data = new Map<string, Map<string, unknown>>();

  private bucket(resource: string): Map<string, unknown> {
    let m = this.data.get(resource);
    if (!m) { m = new Map(); this.data.set(resource, m); }
    return m;
  }

  has(resource: string, id: Identifier): boolean {
    return this.data.get(resource)?.has(identifierKey(id)) ?? false;
  }

  get(resource: string, id: Identifier): unknown {
    return this.data.get(resource)?.get(identifierKey(id));
  }

  put(resource: string, id: Identifier, record: unknown): void {
    this.bucket(resource).set(identifierKey(id), record);
  }

  delete(resource: string, id: Identifier): boolean {
    return this.data.get(resource)?.delete(identifierKey(id)) ?? false;
  }

  list(resource: string): unknown[] {
    return Array.from(this.data.get(resource)?.values() ?? []);
  }

  export(): Record<string, Record<string, unknown>> {
    const out: Record<string, Record<string, unknown>> = {};
    for (const [resource, bucket] of this.data) {
      out[resource] = Object.fromEntries(bucket);
    }
    return out;
  }

  import(snapshot: Record<string, Record<string, unknown>>, mode: 'replace' | 'merge' = 'replace'): void {
    if (mode === 'replace') this.data.clear();
    for (const [resource, bucket] of Object.entries(snapshot)) {
      const m = this.bucket(resource);
      for (const [k, v] of Object.entries(bucket)) m.set(k, v);
    }
  }

  reset(): void {
    this.data.clear();
  }
}
