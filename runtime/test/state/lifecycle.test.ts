import { describe, it, expect, beforeEach } from 'vitest';
import { StateStore } from '../../src/state/store';
import { handleCreate, handleRead, type LifecycleResult } from '../../src/state/lifecycle';
import { shapes, operations } from '../fixtures/simpleService';

const createUser = operations.find(o => o.id === 'example#CreateUser')!;
const getUser = operations.find(o => o.id === 'example#GetUser')!;

describe('handleCreate', () => {
  let store: StateStore;
  beforeEach(() => { store = new StateStore(); });

  it('inserts a new record with a generated identifier', () => {
    const r: LifecycleResult = handleCreate(createUser, shapes, store, { name: 'Alice', age: 30 });
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') {
      expect((r.record as { userId: string }).userId).toBeDefined();
      expect(store.list('example#User')).toHaveLength(1);
    }
  });

  it('returns conflict when explicit id already exists', () => {
    store.put('example#User', { userId: 'u-1' }, { userId: 'u-1', name: 'Existing' });
    const r = handleCreate(createUser, shapes, store, { userId: 'u-1', name: 'Alice' });
    expect(r.kind).toBe('conflict');
  });

  it('wraps record in output shape when output has a single resource member', () => {
    const r = handleCreate(createUser, shapes, store, { name: 'Alice' });
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') {
      expect(r.body).toMatchObject({ user: { name: 'Alice' } });
    }
  });
});

describe('handleRead', () => {
  let store: StateStore;
  beforeEach(() => { store = new StateStore(); });

  it('returns the stored record wrapped in the output shape', () => {
    store.put('example#User', { userId: 'u-1' }, { userId: 'u-1', name: 'Alice' });
    const r = handleRead(getUser, shapes, store, { userId: 'u-1' });
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') expect(r.body).toEqual({ user: { userId: 'u-1', name: 'Alice' } });
  });

  it('returns notFound when the record is missing', () => {
    const r = handleRead(getUser, shapes, store, { userId: 'nope' });
    expect(r.kind).toBe('notFound');
  });
});
