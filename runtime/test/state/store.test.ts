import { describe, it, expect, beforeEach } from 'vitest';
import { StateStore, identifierKey, extractIdentifier } from '../../src/state/store';
import { shapes, operations } from '../fixtures/simpleService';

const getUser = operations.find(o => o.id === 'example#GetUser')!;
const createUser = operations.find(o => o.id === 'example#CreateUser')!;

describe('identifierKey', () => {
  it('produces a stable string from an object regardless of key order', () => {
    expect(identifierKey({ a: '1', b: 'x' })).toBe(identifierKey({ b: 'x', a: '1' }));
  });
});

describe('extractIdentifier', () => {
  it('reads members tagged with resourceIdentifier from operation input', () => {
    const id = extractIdentifier(getUser, shapes, { userId: 'u-1' });
    expect(id).toEqual({ userId: 'u-1' });
  });

  it('returns undefined when no identifier members are tagged', () => {
    const id = extractIdentifier(createUser, shapes, { name: 'n', age: 1 });
    expect(id).toBeUndefined();
  });
});

describe('StateStore', () => {
  let store: StateStore;
  beforeEach(() => { store = new StateStore(); });

  it('puts and gets a record by identifier', () => {
    store.put('example#User', { userId: 'u-1' }, { userId: 'u-1', name: 'Alice' });
    expect(store.get('example#User', { userId: 'u-1' })).toEqual({ userId: 'u-1', name: 'Alice' });
  });

  it('returns undefined for unknown id', () => {
    expect(store.get('example#User', { userId: 'nope' })).toBeUndefined();
  });

  it('lists records for a resource in insertion order', () => {
    store.put('example#User', { userId: 'a' }, { userId: 'a' });
    store.put('example#User', { userId: 'b' }, { userId: 'b' });
    expect(store.list('example#User').map((r: any) => r.userId)).toEqual(['a', 'b']);
  });

  it('delete returns true when removed, false when missing', () => {
    store.put('example#User', { userId: 'a' }, { userId: 'a' });
    expect(store.delete('example#User', { userId: 'a' })).toBe(true);
    expect(store.delete('example#User', { userId: 'a' })).toBe(false);
  });

  it('export/import preserves data', () => {
    store.put('example#User', { userId: 'a' }, { userId: 'a', name: 'A' });
    const dump = store.export();
    const fresh = new StateStore();
    fresh.import(dump);
    expect(fresh.get('example#User', { userId: 'a' })).toEqual({ userId: 'a', name: 'A' });
  });

  it('import with merge mode preserves existing records', () => {
    const source = new StateStore();
    source.put('example#User', { userId: 'a' }, { userId: 'a', name: 'Alice' });
    store.put('example#User', { userId: 'b' }, { userId: 'b', name: 'Bob' });
    store.import(source.export(), 'merge');
    expect(store.list('example#User')).toHaveLength(2);
    expect(store.get('example#User', { userId: 'a' })).toEqual({ userId: 'a', name: 'Alice' });
    expect(store.get('example#User', { userId: 'b' })).toEqual({ userId: 'b', name: 'Bob' });
  });

  it('import with replace mode clears existing records', () => {
    const source = new StateStore();
    source.put('example#User', { userId: 'a' }, { userId: 'a', name: 'Alice' });
    store.put('example#User', { userId: 'b' }, { userId: 'b', name: 'Bob' });
    store.import(source.export(), 'replace');
    expect(store.list('example#User')).toHaveLength(1);
    expect(store.get('example#User', { userId: 'b' })).toBeUndefined();
  });

  it('reset clears all resources', () => {
    store.put('example#User', { userId: 'a' }, { userId: 'a' });
    store.reset();
    expect(store.list('example#User')).toEqual([]);
  });
});
