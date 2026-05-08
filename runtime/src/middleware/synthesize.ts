import type { OperationDescriptor } from '../descriptors/operation';
import type { ShapeTable } from '../descriptors/shape';
import { generateValue } from '../generator/faker';
import { pickExample } from '../generator/examples';
import { rngForKey } from '../generator/rng';

export interface SynthesizeCtx {
  seed: number;
  requestKey: string;
}

export function synthesize(op: OperationDescriptor, shapes: ShapeTable, ctx: SynthesizeCtx): unknown {
  const example = op.examples ? pickExample(op.examples.filter(e => e.output !== undefined), ctx.requestKey) : undefined;
  if (example?.output !== undefined) return example.output;
  return generateValue(op.output, shapes, rngForKey(ctx.seed, `${op.id}|${ctx.requestKey}`));
}
