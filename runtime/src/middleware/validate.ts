import type { FieldError } from '../errors/synthesized';
import type {
  EnumDescriptor, ListDescriptor, MapDescriptor, ShapeId, ShapeTable, SimpleDescriptor,
  StructureDescriptor, UnionDescriptor, MemberTraits,
} from '../descriptors/shape';

export function validate(shapeId: ShapeId, value: unknown, shapes: ShapeTable): FieldError[] {
  const errs: FieldError[] = [];
  walk(shapeId, value, shapes, '', {}, errs);
  return errs;
}

function walk(shapeId: ShapeId, value: unknown, shapes: ShapeTable, path: string, traits: MemberTraits, errs: FieldError[]): void {
  const shape = shapes[shapeId];
  if (!shape) {
    errs.push({ path, message: `unknown shape: ${shapeId}` });
    return;
  }

  if (value === undefined || value === null) {
    if (traits.required) errs.push({ path, message: 'required' });
    return;
  }

  switch (shape.kind) {
    case 'string':       return validateString(value, path, traits, errs);
    case 'integer': case 'long': case 'float': case 'double':
                         return validateNumber(value, path, shape, traits, errs);
    case 'boolean':      if (typeof value !== 'boolean') errs.push({ path, message: `type: expected boolean` }); return;
    case 'timestamp':    return validateTimestamp(value, path, errs);
    case 'blob':         if (typeof value !== 'string') errs.push({ path, message: 'type: expected base64 string' }); return;
    case 'document':     return;  // Document accepts any JSON value; no structural constraint.
    case 'enum':         return validateEnum(value, path, shape, errs);
    case 'list':         return validateList(value, path, shape, traits, shapes, errs);
    case 'map':          return validateMap(value, path, shape, traits, shapes, errs);
    case 'structure':    return validateStructure(value, path, shape, shapes, errs);
    case 'union':        return validateUnion(value, path, shape, shapes, errs);
  }
}

function validateString(v: unknown, path: string, traits: MemberTraits, errs: FieldError[]): void {
  if (typeof v !== 'string') { errs.push({ path, message: 'type: expected string' }); return; }
  const { min, max } = traits.length ?? {};
  if (min !== undefined && v.length < min) errs.push({ path, message: `length: < ${min}` });
  if (max !== undefined && v.length > max) errs.push({ path, message: `length: > ${max}` });
  if (traits.pattern) {
    try {
      if (!new RegExp(traits.pattern).test(v)) errs.push({ path, message: `pattern: does not match ${traits.pattern}` });
    } catch { /* malformed pattern in model: skip */ }
  }
}

function validateNumber(v: unknown, path: string, shape: SimpleDescriptor, traits: MemberTraits, errs: FieldError[]): void {
  if (typeof v !== 'number' || Number.isNaN(v)) { errs.push({ path, message: 'type: expected number' }); return; }
  if (shape.kind === 'integer' || shape.kind === 'long') {
    if (!Number.isInteger(v)) errs.push({ path, message: 'type: expected integer' });
  }
  const { min, max } = traits.range ?? {};
  if (min !== undefined && v < min) errs.push({ path, message: `range: < ${min}` });
  if (max !== undefined && v > max) errs.push({ path, message: `range: > ${max}` });
}

function validateTimestamp(v: unknown, path: string, errs: FieldError[]): void {
  if (typeof v === 'number') return;
  if (typeof v === 'string' && !Number.isNaN(Date.parse(v))) return;
  errs.push({ path, message: 'type: expected timestamp (epoch number or ISO 8601 string)' });
}

function validateEnum(v: unknown, path: string, shape: EnumDescriptor, errs: FieldError[]): void {
  if (typeof v !== 'string' || !shape.members.includes(v)) {
    errs.push({ path, message: `enum: ${String(v)} not in [${shape.members.join(', ')}]` });
  }
}

function validateList(v: unknown, path: string, shape: ListDescriptor, traits: MemberTraits, shapes: ShapeTable, errs: FieldError[]): void {
  if (!Array.isArray(v)) { errs.push({ path, message: 'type: expected list' }); return; }
  const len = shape.traits?.length ?? traits.length ?? {};
  if (len.min !== undefined && v.length < len.min) errs.push({ path, message: `length: < ${len.min}` });
  if (len.max !== undefined && v.length > len.max) errs.push({ path, message: `length: > ${len.max}` });
  v.forEach((item, i) => walk(shape.member.target, item, shapes, `${path}[${i}]`, shape.member.traits, errs));
}

function validateMap(v: unknown, path: string, shape: MapDescriptor, traits: MemberTraits, shapes: ShapeTable, errs: FieldError[]): void {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) { errs.push({ path, message: 'type: expected map' }); return; }
  const entries = Object.entries(v as Record<string, unknown>);
  const len = shape.traits?.length ?? traits.length ?? {};
  if (len.min !== undefined && entries.length < len.min) errs.push({ path, message: `length: < ${len.min}` });
  if (len.max !== undefined && entries.length > len.max) errs.push({ path, message: `length: > ${len.max}` });
  for (const [k, val] of entries) {
    walk(shape.value.target, val, shapes, path === '' ? k : `${path}.${k}`, shape.value.traits, errs);
  }
}

function validateStructure(v: unknown, path: string, shape: StructureDescriptor, shapes: ShapeTable, errs: FieldError[]): void {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) { errs.push({ path, message: 'type: expected object' }); return; }
  const obj = v as Record<string, unknown>;
  for (const [name, member] of Object.entries(shape.members)) {
    const child = obj[name];
    walk(member.target, child, shapes, path === '' ? name : `${path}.${name}`, member.traits, errs);
  }
}

function validateUnion(v: unknown, path: string, shape: UnionDescriptor, shapes: ShapeTable, errs: FieldError[]): void {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) { errs.push({ path, message: 'type: expected union object' }); return; }
  const keys = Object.keys(v as Record<string, unknown>);
  if (keys.length !== 1) { errs.push({ path, message: 'union: must have exactly one member set' }); return; }
  const k = keys[0]!;
  const member = shape.members[k];
  if (!member) { errs.push({ path: path === '' ? k : `${path}.${k}`, message: 'union: unknown member' }); return; }
  walk(member.target, (v as Record<string, unknown>)[k], shapes, path === '' ? k : `${path}.${k}`, member.traits, errs);
}
