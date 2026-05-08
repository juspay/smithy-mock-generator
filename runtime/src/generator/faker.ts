import RandExp from 'randexp';
import type {
  EnumDescriptor, ListDescriptor, MapDescriptor, MemberTraits, ShapeId, ShapeTable,
  StructureDescriptor, UnionDescriptor,
} from '../descriptors/shape';
import { Rng } from './rng';

const MAX_DEPTH = 8;

export function generateValue(
  shapeId: ShapeId,
  shapes: ShapeTable,
  rng: Rng,
  traits: MemberTraits = {},
  depth: number = 0,
): unknown {
  if (depth > MAX_DEPTH) return null;
  const shape = shapes[shapeId];
  if (!shape) return null;
  switch (shape.kind) {
    case 'string':       return genString(traits, rng);
    case 'integer': case 'long':  return genInt(traits, rng);
    case 'float': case 'double':  return genFloat(traits, rng);
    case 'boolean':      return rng.bool();
    case 'timestamp':    return new Date(1700000000000 + rng.intRange(0, 365 * 86400 * 1000)).toISOString();
    case 'blob':         return Buffer.from(genString({ length: { min: 4, max: 16 } }, rng), 'utf8').toString('base64');
    case 'document':     return {};  // Document is opaque JSON; emit an empty object.
    case 'enum':         return rng.pick((shape as EnumDescriptor).members);
    case 'list':         return genList(shape as ListDescriptor, shapes, rng, traits, depth);
    case 'map':          return genMap(shape as MapDescriptor, shapes, rng, traits, depth);
    case 'structure':    return genStructure(shape as StructureDescriptor, shapes, rng, depth);
    case 'union':        return genUnion(shape as UnionDescriptor, shapes, rng, depth);
  }
}

function genString(traits: MemberTraits, rng: Rng): string {
  if (traits.pattern) {
    try {
      const re = new RandExp(traits.pattern);
      re.randInt = (a: number, b: number) => rng.intRange(a, b);
      return re.gen();
    } catch { /* fall through */ }
  }
  const min = traits.length?.min ?? 4;
  const max = traits.length?.max ?? Math.max(min, 12);
  const len = rng.intRange(min, max);
  const alpha = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let s = '';
  for (let i = 0; i < len; i++) s += alpha[rng.intRange(0, alpha.length - 1)]!;
  return s;
}

function genInt(traits: MemberTraits, rng: Rng): number {
  const min = traits.range?.min ?? 0;
  const max = traits.range?.max ?? Math.max(min + 1, 1000);
  return rng.intRange(Math.ceil(min), Math.floor(max));
}

function genFloat(traits: MemberTraits, rng: Rng): number {
  const min = traits.range?.min ?? 0;
  const max = traits.range?.max ?? min + 1000;
  return min + rng.next() * (max - min);
}

function genList(shape: ListDescriptor, shapes: ShapeTable, rng: Rng, traits: MemberTraits, depth: number): unknown[] {
  const lt = shape.traits?.length ?? traits.length ?? {};
  const min = lt.min ?? 1;
  const max = lt.max ?? Math.max(min, 3);
  const n = rng.intRange(min, max);
  const out: unknown[] = [];
  for (let i = 0; i < n; i++) out.push(generateValue(shape.member.target, shapes, rng, shape.member.traits, depth + 1));
  return out;
}

function genMap(shape: MapDescriptor, shapes: ShapeTable, rng: Rng, traits: MemberTraits, depth: number): Record<string, unknown> {
  const lt = shape.traits?.length ?? traits.length ?? {};
  const min = lt.min ?? 0;
  const max = lt.max ?? Math.max(min, 3);
  const n = rng.intRange(min, max);
  const out: Record<string, unknown> = {};
  for (let i = 0; i < n; i++) {
    const k = String(generateValue(shape.key.target, shapes, rng, shape.key.traits, depth + 1));
    out[k] = generateValue(shape.value.target, shapes, rng, shape.value.traits, depth + 1);
  }
  return out;
}

function genStructure(shape: StructureDescriptor, shapes: ShapeTable, rng: Rng, depth: number): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, m] of Object.entries(shape.members)) {
    if (m.traits.required || rng.bool(0.7)) {
      out[name] = generateValue(m.target, shapes, rng, m.traits, depth + 1);
    }
  }
  return out;
}

function genUnion(shape: UnionDescriptor, shapes: ShapeTable, rng: Rng, depth: number): Record<string, unknown> {
  const names = Object.keys(shape.members);
  const k = rng.pick(names);
  const m = shape.members[k]!;
  return { [k]: generateValue(m.target, shapes, rng, m.traits, depth + 1) };
}
