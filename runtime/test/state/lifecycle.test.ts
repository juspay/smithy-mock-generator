import { describe, it, expect, beforeEach } from 'vitest';
import { StateStore } from '../../src/state/store';
import { handleCreate, handleRead, handleUpdate, handleDelete, handlePut, type LifecycleResult } from '../../src/state/lifecycle';
import { shapes, operations } from '../fixtures/simpleService';

const createUser = operations.find(o => o.id === 'example#CreateUser')!;
const getUser = operations.find(o => o.id === 'example#GetUser')!;
const updateUser = operations.find(o => o.id === 'example#UpdateUser')!;
const deleteUser = operations.find(o => o.id === 'example#DeleteUser')!;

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

describe('handleUpdate', () => {
  it('merges fields into existing record', () => {
    const store = new StateStore();
    store.put('example#User', { userId: 'u-1' }, { userId: 'u-1', name: 'Old', age: 20 });
    const r = handleUpdate(updateUser, shapes, store, { userId: 'u-1', name: 'New' });
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') {
      expect(r.body).toEqual({ user: { userId: 'u-1', name: 'New', age: 20 } });
      expect(store.get('example#User', { userId: 'u-1' })).toEqual({ userId: 'u-1', name: 'New', age: 20 });
    }
  });

  it('returns notFound when record does not exist', () => {
    const r = handleUpdate(updateUser, shapes, new StateStore(), { userId: 'nope', name: 'x' });
    expect(r.kind).toBe('notFound');
  });
});

describe('handleDelete', () => {
  it('removes existing record', () => {
    const store = new StateStore();
    store.put('example#User', { userId: 'u-1' }, { userId: 'u-1' });
    const r = handleDelete(deleteUser, shapes, store, { userId: 'u-1' });
    expect(r.kind).toBe('ok');
    expect(store.get('example#User', { userId: 'u-1' })).toBeUndefined();
  });

  it('returns notFound when record does not exist', () => {
    const r = handleDelete(deleteUser, shapes, new StateStore(), { userId: 'nope' });
    expect(r.kind).toBe('notFound');
  });
});

describe('handlePut', () => {
  it('upserts: insert when new', () => {
    const store = new StateStore();
    const r = handlePut(updateUser, shapes, store, { userId: 'u-1', name: 'A' });
    expect(r.kind).toBe('ok');
    expect(store.get('example#User', { userId: 'u-1' })).toMatchObject({ name: 'A' });
  });

  it('upserts: replace when existing', () => {
    const store = new StateStore();
    store.put('example#User', { userId: 'u-1' }, { userId: 'u-1', name: 'old' });
    const r = handlePut(updateUser, shapes, store, { userId: 'u-1', name: 'new' });
    expect(r.kind).toBe('ok');
    expect(store.get('example#User', { userId: 'u-1' })).toEqual({ userId: 'u-1', name: 'new' });
  });
});
