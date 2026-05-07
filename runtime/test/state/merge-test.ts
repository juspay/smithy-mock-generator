import { describe, it, expect } from 'vitest';
import { StateStore } from '../../src/state/store';

describe('merge mode verification', () => {
  it('merge mode preserves existing data', () => {
    const store1 = new StateStore();
    store1.put('example#User', { userId: 'a' }, { userId: 'a', name: 'Alice' });
    const dump1 = store1.export();

    const store2 = new StateStore();
    store2.put('example#User', { userId: 'b' }, { userId: 'b', name: 'Bob' });
    const before = store2.list('example#User').length;
    
    // Import with merge mode
    store2.import(dump1, 'merge');
    const after = store2.list('example#User').length;
    
    expect(before).toBe(1);
    expect(after).toBe(2);
    expect(store2.get('example#User', { userId: 'a' })).toEqual({ userId: 'a', name: 'Alice' });
    expect(store2.get('example#User', { userId: 'b' })).toEqual({ userId: 'b', name: 'Bob' });
  });

  it('replace mode clears existing data', () => {
    const store1 = new StateStore();
    store1.put('example#User', { userId: 'a' }, { userId: 'a', name: 'Alice' });
    const dump1 = store1.export();

    const store2 = new StateStore();
    store2.put('example#User', { userId: 'b' }, { userId: 'b', name: 'Bob' });
    
    // Import with replace mode
    store2.import(dump1, 'replace');
    
    expect(store2.list('example#User').length).toBe(1);
    expect(store2.get('example#User', { userId: 'a' })).toEqual({ userId: 'a', name: 'Alice' });
    expect(store2.get('example#User', { userId: 'b' })).toBeUndefined();
  });
});
