import type { ShapeTable } from '../descriptors/shape';
import { formatSynthesizedError, type ErrorEnvelope } from './envelope';

export interface FieldError { path: string; message: string }

export function validationException(fieldList: FieldError[]): ErrorEnvelope {
  return formatSynthesizedError({
    code: 'ValidationException',
    message: 'request failed validation',
    status: 400,
    extra: { fieldList },
  });
}

export function notFound(resource: string, id: string | undefined): ErrorEnvelope {
  return formatSynthesizedError({
    code: 'NotFound',
    message: id ? `${resource} '${id}' not found` : `${resource} not found`,
    status: 404,
  });
}

export function conflict(resource: string, id: string | undefined): ErrorEnvelope {
  return formatSynthesizedError({
    code: 'Conflict',
    message: id ? `${resource} '${id}' already exists` : `${resource} conflict`,
    status: 409,
  });
}

export function internalServerError(message: string): ErrorEnvelope {
  return formatSynthesizedError({ code: 'InternalServerError', message, status: 500 });
}

export function unauthorized(message: string): ErrorEnvelope {
  return formatSynthesizedError({ code: 'Unauthorized', message, status: 401 });
}

const NOT_FOUND_RE = /(NotFound|DoesNotExist|Missing)/i;
const CONFLICT_RE = /(Conflict|AlreadyExists|Duplicate)/i;

export function resolveModeledError(
  errors: string[],
  kind: 'notFound' | 'conflict',
  shapes: ShapeTable,
): string | undefined {
  const re = kind === 'notFound' ? NOT_FOUND_RE : CONFLICT_RE;
  for (const id of errors) {
    if (!re.test(id)) continue;
    const s = shapes[id];
    if (s && s.kind === 'structure' && s.errorTrait) return id;
  }
  return undefined;
}
