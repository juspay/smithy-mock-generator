import { describe, it, expect } from 'vitest';
import { generateValue } from '../../src/generator/faker';
import { Rng } from '../../src/generator/rng';
import { shapes } from '../fixtures/simpleService';

describe('generateValue', () => {
  it('produces a structurally valid User', () => {
    const v = generateValue('example#User', shapes, new Rng(1)) as Record<string, unknown>;
    expect(typeof v.userId).toBe('string');
    expect(typeof v.name).toBe('string');
    expect((v.name as string).length).toBeGreaterThanOrEqual(1);
    expect((v.name as string).length).toBeLessThanOrEqual(50);
  });

  it('honors enum constraints', () => {
    const v = generateValue('example#UserStatus', shapes, new Rng(1));
    expect(['ACTIVE', 'INACTIVE']).toContain(v);
  });

  it('honors numeric range constraint', () => {
    for (let i = 0; i < 20; i++) {
      const v = generateValue('example#User', shapes, new Rng(i)) as { age?: number };
      if (v.age !== undefined) {
        expect(v.age).toBeGreaterThanOrEqual(0);
        expect(v.age).toBeLessThanOrEqual(150);
      }
    }
  });

  it('is deterministic for the same seed', () => {
    const a = generateValue('example#User', shapes, new Rng(99));
    const b = generateValue('example#User', shapes, new Rng(99));
    expect(a).toEqual(b);
  });
});
