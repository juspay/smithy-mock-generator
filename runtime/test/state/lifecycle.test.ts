import { describe, it, expect, beforeEach } from 'vitest';
import { StateStore } from '../../src/state/store';
import { handleCreate, handleRead, handleUpdate, handleDelete, handlePut, handleList, wrapForTest, type LifecycleResult } from '../../src/state/lifecycle';
import { encodeCursor } from '../../src/state/paginate';
import { IdempotencyCache } from '../../src/state/idempotency';
import { shapes, operations } from '../fixtures/simpleService';
import type { ShapeTable } from '../../src/descriptors/shape';
import type { OperationDescriptor } from '../../src/descriptors/operation';

const createUser = operations.find(o => o.id === 'example#CreateUser')!;
const getUser = operations.find(o => o.id === 'example#GetUser')!;
const updateUser = operations.find(o => o.id === 'example#UpdateUser')!;
const deleteUser = operations.find(o => o.id === 'example#DeleteUser')!;
const listUsers = operations.find(o => o.id === 'example#ListUsers')!;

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

describe('handleList', () => {
  function seed(store: StateStore, n: number): void {
    for (let i = 0; i < n; i++) {
      store.put('example#User', { userId: `u-${i}` }, { userId: `u-${i}`, name: `User${i}` });
    }
  }

  it('returns all items in one page when count <= page size', () => {
    const store = new StateStore();
    seed(store, 3);
    const r = handleList(listUsers, shapes, store, { maxResults: 10 });
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') {
      const body = r.body as { users: unknown[]; nextToken?: string };
      expect(body.users).toHaveLength(3);
      expect(body.nextToken).toBeUndefined();
    }
  });

  it('paginates and emits nextToken', () => {
    const store = new StateStore();
    seed(store, 5);
    const r = handleList(listUsers, shapes, store, { maxResults: 2 });
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') {
      const body = r.body as { users: unknown[]; nextToken?: string };
      expect(body.users).toHaveLength(2);
      expect(body.nextToken).toBeDefined();
    }
  });

  it('continues from cursor', () => {
    const store = new StateStore();
    seed(store, 5);
    const cursor = encodeCursor({ offset: 2 });
    const r = handleList(listUsers, shapes, store, { maxResults: 2, nextToken: cursor });
    if (r.kind === 'ok') {
      const body = r.body as { users: Array<{ userId: string }>; nextToken?: string };
      expect(body.users.map(u => u.userId)).toEqual(['u-2', 'u-3']);
      expect(body.nextToken).toBeDefined();
    }
  });

  it('uses default page size when maxResults absent', () => {
    const store = new StateStore();
    seed(store, 25);
    const r = handleList(listUsers, shapes, store, {});
    if (r.kind === 'ok') {
      const body = r.body as { users: unknown[]; nextToken?: string };
      expect(body.users).toHaveLength(20);
      expect(body.nextToken).toBeDefined();
    }
  });
});

describe('handleCreate idempotency', () => {
  it('replays the original record when the same token is presented', () => {
    const store = new StateStore();
    const cache = new IdempotencyCache();
    const r1 = handleCreate(createUser, shapes, store, { name: 'Alice', clientToken: 'tok-1' }, cache);
    const r2 = handleCreate(createUser, shapes, store, { name: 'Bob', clientToken: 'tok-1' }, cache);
    expect(r1.kind).toBe('ok');
    expect(r2.kind).toBe('ok');
    if (r1.kind === 'ok' && r2.kind === 'ok') {
      expect((r2.record as { name: string }).name).toBe('Alice');
    }
    expect(store.list('example#User')).toHaveLength(1);
  });
});

describe('wrap (output member discovery)', () => {
  const sepShapes: ShapeTable = {
    'example#UserRes': {
      kind: 'structure',
      members: {
        userId: { target: 'smithy.api#String', traits: { required: true, resourceIdentifier: 'userId' } },
      },
    },
    'example#UserData': {
      kind: 'structure',
      members: {
        userId: { target: 'smithy.api#String', traits: { required: true } },
        name: { target: 'smithy.api#String', traits: { required: true } },
      },
    },
    'example#CreateUserOutput': {
      kind: 'structure',
      members: {
        user: { target: 'example#UserData', traits: {} },
      },
    },
  };

  const opSeparated: OperationDescriptor = {
    id: 'example#CreateUser',
    input: 'example#CreateUserInput',
    output: 'example#CreateUserOutput',
    errors: [],
    http: { method: 'POST', uri: '/users', code: 200 },
    resource: 'example#UserRes',
    lifecycle: 'create',
  };

  it('wraps output by structure-with-matching-identifier-members when resource and data are separate', () => {
    const record = { userId: 'u-1', name: 'Alice' };
    const wrapped = wrapForTest(opSeparated, sepShapes, record);
    expect(wrapped).toEqual({ user: record });
  });

  it('wraps output by direct resource target when present', () => {
    // Fixture-style: User is both resource and data.
    const collapsedShapes: ShapeTable = {
      'example#User': {
        kind: 'structure',
        members: {
          userId: { target: 'smithy.api#String', traits: { required: true, resourceIdentifier: 'userId' } },
          name: { target: 'smithy.api#String', traits: { required: true } },
        },
      },
      'example#GetUserOutput': {
        kind: 'structure',
        members: {
          user: { target: 'example#User', traits: {} },
        },
      },
    };
    const op: OperationDescriptor = {
      id: 'example#GetUser',
      input: 'example#GetUserInput',
      output: 'example#GetUserOutput',
      errors: [],
      http: { method: 'GET', uri: '/users/{userId}', code: 200 },
      resource: 'example#User',
      lifecycle: 'read',
    };
    const wrapped = wrapForTest(op, collapsedShapes, { userId: 'u-1', name: 'Alice' });
    expect(wrapped).toEqual({ user: { userId: 'u-1', name: 'Alice' } });
  });

  it('returns record unwrapped when no match', () => {
    const shapes2: ShapeTable = {
      'example#FooRes': {
        kind: 'structure',
        members: {
          fooId: { target: 'smithy.api#String', traits: { required: true, resourceIdentifier: 'fooId' } },
        },
      },
      'example#OutputWithoutMatch': {
        kind: 'structure',
        members: {
          irrelevant: { target: 'smithy.api#String', traits: {} },
        },
      },
    };
    const op: OperationDescriptor = {
      id: 'example#Op',
      input: 'example#Input',
      output: 'example#OutputWithoutMatch',
      errors: [],
      http: { method: 'POST', uri: '/op', code: 200 },
      resource: 'example#FooRes',
      lifecycle: 'create',
    };
    const wrapped = wrapForTest(op, shapes2, { fooId: 'x' });
    expect(wrapped).toEqual({ fooId: 'x' });
  });
});
