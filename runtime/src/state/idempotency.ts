interface Entry { value: unknown; expiresAt: number }

export class IdempotencyCache {
  private store = new Map<string, Entry>();
  constructor(private ttlMs: number = 5 * 60 * 1000) {}

  private key(resource: string, token: string): string {
    return `${resource}\u0000${token}`;
  }

  get(resource: string, token: string): unknown | undefined {
    const k = this.key(resource, token);
    const e = this.store.get(k);
    if (!e) return undefined;
    if (Date.now() > e.expiresAt) {
      this.store.delete(k);
      return undefined;
    }
    return e.value;
  }

  set(resource: string, token: string, value: unknown): void {
    this.store.set(this.key(resource, token), { value, expiresAt: Date.now() + this.ttlMs });
  }
}
