export interface ErrorEnvelope {
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
}

export function shapeIdToErrorType(shapeId: string): string {
  const idx = shapeId.indexOf('#');
  return idx === -1 ? shapeId : shapeId.slice(idx + 1);
}

export function formatModeledError(args: { shapeId: string; httpCode: number; body: unknown }): ErrorEnvelope {
  return {
    statusCode: args.httpCode,
    headers: {
      'content-type': 'application/json',
      'x-amzn-errortype': shapeIdToErrorType(args.shapeId),
    },
    body: args.body,
  };
}

export function formatSynthesizedError(args: { code: string; message: string; status?: number; extra?: Record<string, unknown> }): ErrorEnvelope {
  return {
    statusCode: args.status ?? 500,
    headers: {
      'content-type': 'application/json',
      'x-amzn-errortype': args.code,
    },
    body: { message: args.message, code: args.code, ...(args.extra ?? {}) },
  };
}
