import { describe, it, expect } from 'vitest';
import { validate } from '../../src/middleware/validate';
import { shapes } from '../fixtures/simpleService';

describe('validate', () => {
  it('passes a valid CreateUserInput', () => {
    const errs = validate('example#CreateUserInput', { name: 'Alice', age: 30, status: 'ACTIVE' }, shapes);
    expect(errs).toEqual([]);
  });

  it('reports missing required field', () => {
    const errs = validate('example#CreateUserInput', { age: 30 }, shapes);
    expect(errs).toContainEqual({ path: 'name', message: expect.stringMatching(/required/i) });
  });

  it('reports string length violation (max)', () => {
    const errs = validate('example#CreateUserInput', { name: 'a'.repeat(60) }, shapes);
    expect(errs).toContainEqual({ path: 'name', message: expect.stringMatching(/length/i) });
  });

  it('reports string length violation (min)', () => {
    const errs = validate('example#CreateUserInput', { name: '' }, shapes);
    expect(errs).toContainEqual({ path: 'name', message: expect.stringMatching(/length/i) });
  });

  it('reports numeric range violation', () => {
    const errs = validate('example#CreateUserInput', { name: 'Alice', age: 999 }, shapes);
    expect(errs).toContainEqual({ path: 'age', message: expect.stringMatching(/range/i) });
  });

  it('reports invalid enum value', () => {
    const errs = validate('example#CreateUserInput', { name: 'Alice', status: 'BANNED' }, shapes);
    expect(errs).toContainEqual({ path: 'status', message: expect.stringMatching(/enum/i) });
  });

  it('reports type mismatch', () => {
    const errs = validate('example#CreateUserInput', { name: 123 }, shapes);
    expect(errs).toContainEqual({ path: 'name', message: expect.stringMatching(/type/i) });
  });

  it('validates list lengths and recurses into elements', () => {
    const errs = validate(
      'example#ListUsersOutput',
      { users: [{ userId: 'u', name: '' }] },
      shapes,
    );
    expect(errs.some(e => e.path === 'users[0].name')).toBe(true);
  });
});
