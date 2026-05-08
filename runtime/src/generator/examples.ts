import { rngForKey } from './rng';

export interface Example { title?: string; output?: unknown; error?: { shapeId: string; content: unknown } }

export function pickExample(examples: Example[], requestKey: string): Example | undefined {
  if (examples.length === 0) return undefined;
  const idx = rngForKey(0, requestKey).intRange(0, examples.length - 1);
  return examples[idx];
}
