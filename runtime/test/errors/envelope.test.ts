import { describe, it, expect } from 'vitest';
import { formatModeledError, formatSynthesizedError } from '../../src/errors/envelope';

describe('error envelope', () => {
  it('formats a modeled error with errorTrait httpCode and body', () => {
    const env = formatModeledError({
      shapeId: 'example#UserNotFoundException',
      httpCode: 404,
      body: { message: 'no such user' },
    });
    expect(env.statusCode).toBe(404);
    expect(env.headers['content-type']).toBe('application/json');
    expect(env.headers['x-amzn-errortype']).toBe('UserNotFoundException');
    expect(env.body).toEqual({ message: 'no such user' });
  });

  it('formats a synthesized error with default 500 and code header', () => {
    const env = formatSynthesizedError({ code: 'InternalServerError', message: 'boom' });
    expect(env.statusCode).toBe(500);
    expect(env.headers['x-amzn-errortype']).toBe('InternalServerError');
    expect(env.body).toEqual({ message: 'boom', code: 'InternalServerError' });
  });

  it('synthesized error honors explicit status', () => {
    const env = formatSynthesizedError({ code: 'NotFound', message: 'gone', status: 404 });
    expect(env.statusCode).toBe(404);
  });

  it('strips namespace from shape id for the type header', () => {
    const env = formatModeledError({ shapeId: 'a.b.c#FooException', httpCode: 400, body: {} });
    expect(env.headers['x-amzn-errortype']).toBe('FooException');
  });
});
