export interface Cursor { offset: number }

export function encodeCursor(c: Cursor): string {
  return Buffer.from(JSON.stringify(c), 'utf8').toString('base64url');
}

export function decodeCursor(token: string | undefined | null): Cursor {
  if (!token) return { offset: 0 };
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
  } catch {
    throw new Error(`invalid pagination cursor: ${token}`);
  }
  if (typeof parsed !== 'object' || parsed === null || typeof (parsed as Cursor).offset !== 'number') {
    throw new Error(`invalid pagination cursor: ${token}`);
  }
  return { offset: (parsed as Cursor).offset };
}
