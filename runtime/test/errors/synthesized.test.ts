import { describe, it, expect } from 'vitest';
import {
  validationException,
  notFound,
  conflict,
  internalServerError,
  unauthorized,
  resolveModeledError,
} from '../../src/errors/synthesized';
import { shapes } from '../fixtures/simpleService';

describe('synthesized errors', () => {
  it('validationException carries fieldList', () => {
    const env = validationException([{ path: 'name', message: 'required' }]);
    expect(env.statusCode).toBe(400);
    expect(env.headers['x-amzn-errortype']).toBe('ValidationException');
    const body = env.body as { fieldList: unknown[] };
    expect(body.fieldList).toHaveLength(1);
  });

  it('notFound returns 404 envelope', () => {
    const env = notFound('user', 'u-1');
    expect(env.statusCode).toBe(404);
    expect(env.headers['x-amzn-errortype']).toBe('NotFound');
  });

  it('conflict returns 409 envelope', () => {
    const env = conflict('user', 'u-1');
    expect(env.statusCode).toBe(409);
    expect(env.headers['x-amzn-errortype']).toBe('Conflict');
  });

  it('internalServerError returns 500 envelope', () => {
    const env = internalServerError('boom');
    expect(env.statusCode).toBe(500);
  });

  it('unauthorized returns 401', () => {
    const env = unauthorized('nope');
    expect(env.statusCode).toBe(401);
  });
});

describe('resolveModeledError', () => {
  const errors = ['example#UserNotFoundException', 'example#UserAlreadyExistsException'];

  it('finds a NotFound-style error for read miss', () => {
    expect(resolveModeledError(errors, 'notFound', shapes)).toBe('example#UserNotFoundException');
  });

  it('finds a Conflict-style error for create dup', () => {
    expect(resolveModeledError(errors, 'conflict', shapes)).toBe('example#UserAlreadyExistsException');
  });

  it('returns undefined when no match', () => {
    expect(resolveModeledError(['example#OtherError'], 'notFound', shapes)).toBeUndefined();
  });
});
