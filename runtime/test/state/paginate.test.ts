import { describe, it, expect } from 'vitest';
import { encodeCursor, decodeCursor } from '../../src/state/paginate';

describe('cursor', () => {
  it('round-trips offset', () => {
    const c = encodeCursor({ offset: 42 });
    expect(decodeCursor(c)).toEqual({ offset: 42 });
  });
  it('decodes undefined as offset 0', () => {
    expect(decodeCursor(undefined)).toEqual({ offset: 0 });
  });
  it('rejects malformed cursor', () => {
    expect(() => decodeCursor('not-base64@@')).toThrow();
  });
});
