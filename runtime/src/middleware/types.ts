import type { OperationDescriptor } from '../descriptors/operation';
import type { ShapeTable } from '../descriptors/shape';
import type { MockConfig } from '../config/schema';
import type { OverrideRegistry } from '../overrides/registry';
import type { ScenarioManager } from '../scenarios/manager';
import type { StateStore } from '../state/store';
import type { IdempotencyCache } from '../state/idempotency';

export interface RuntimeContext {
  shapes: ShapeTable;
  operations: OperationDescriptor[];
  operationIndex: Map<string, OperationDescriptor>;
  config: MockConfig;
  overrides: OverrideRegistry;
  scenarios: ScenarioManager;
  state: StateStore;
  idempotency: IdempotencyCache;
}
