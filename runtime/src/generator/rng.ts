export class Rng {
  private state: number;
  constructor(seed: number) { this.state = (seed >>> 0) || 1; }

  next(): number {
    let t = (this.state += 0x6D2B79F5) >>> 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  intRange(min: number, max: number): number {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  pick<T>(arr: readonly T[]): T {
    if (arr.length === 0) throw new Error('cannot pick from empty array');
    return arr[Math.floor(this.next() * arr.length)]!;
  }

  bool(p = 0.5): boolean {
    return this.next() < p;
  }
}

function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function rngForKey(seed: number, key: string): Rng {
  return new Rng((seed ^ fnv1a(key)) >>> 0);
}
