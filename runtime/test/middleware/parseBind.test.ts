import { describe, it, expect } from 'vitest';
import { parseBind } from '../../src/middleware/parseBind';
import { shapes, operations } from '../fixtures/simpleService';

const getUser = operations.find(o => o.id === 'example#GetUser')!;
const listUsers = operations.find(o => o.id === 'example#ListUsers')!;
const createUser = operations.find(o => o.id === 'example#CreateUser')!;

describe('parseBind', () => {
  it('binds httpLabel from path params', () => {
    const r = parseBind(getUser, shapes, {
      pathParams: { userId: 'u-1' }, query: {}, headers: {}, body: undefined,
    });
    expect(r).toEqual({ ok: true, input: { userId: 'u-1' } });
  });

  it('binds httpQuery and coerces numeric query', () => {
    const r = parseBind(listUsers, shapes, {
      pathParams: {}, query: { maxResults: '5' }, headers: {}, body: undefined,
    });
    expect(r).toEqual({ ok: true, input: { maxResults: 5 } });
  });

  it('binds JSON body for non-bound members', () => {
    const r = parseBind(createUser, shapes, {
      pathParams: {}, query: {}, headers: {},
      body: { name: 'Alice', age: 30, status: 'ACTIVE' },
    });
    expect(r).toEqual({ ok: true, input: { name: 'Alice', age: 30, status: 'ACTIVE' } });
  });

  it('reports body-not-object errors', () => {
    const r = parseBind(createUser, shapes, {
      pathParams: {}, query: {}, headers: {}, body: 'not an object',
    });
    expect(r.ok).toBe(false);
  });

  it('drops unknown query parameters silently', () => {
    const r = parseBind(listUsers, shapes, {
      pathParams: {}, query: { maxResults: '5', foo: 'bar' }, headers: {}, body: undefined,
    });
    expect(r).toEqual({ ok: true, input: { maxResults: 5 } });
  });
});
