import { describe, it, expect } from 'vitest';
import { shapes, operations } from './simpleService';

describe('simpleService fixture', () => {
  it('every operation references shapes that exist', () => {
    for (const op of operations) {
      expect(shapes[op.input], `input ${op.input}`).toBeDefined();
      expect(shapes[op.output], `output ${op.output}`).toBeDefined();
      for (const err of op.errors) {
        expect(shapes[err], `error ${err}`).toBeDefined();
      }
    }
  });

  it('error shapes have errorTrait', () => {
    expect(shapes['example#UserNotFoundException']).toMatchObject({ errorTrait: { type: 'client', httpCode: 404 } });
    expect(shapes['example#UserAlreadyExistsException']).toMatchObject({ errorTrait: { type: 'client', httpCode: 409 } });
  });
});
