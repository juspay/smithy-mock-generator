import { describe, it, expect } from 'vitest';
import { synthesize } from '../../src/middleware/synthesize';
import { shapes, operations } from '../fixtures/simpleService';

const getUser = operations.find(o => o.id === 'example#GetUser')!;

describe('synthesize', () => {
  it('uses an @examples output when present', () => {
    const op = { ...getUser, examples: [{ output: { user: { userId: 'X', name: 'Example' } } }] };
    const body = synthesize(op, shapes, { seed: 1, requestKey: 'k' });
    expect(body).toEqual({ user: { userId: 'X', name: 'Example' } });
  });

  it('generates random data when no examples', () => {
    const body = synthesize(getUser, shapes, { seed: 1, requestKey: 'k' }) as { user: { name: string } };
    expect(typeof body.user.name).toBe('string');
  });
});
