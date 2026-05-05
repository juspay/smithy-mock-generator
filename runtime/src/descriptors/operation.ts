import type { ShapeId } from './shape';

export type Lifecycle = 'create' | 'read' | 'update' | 'delete' | 'list' | 'put';
export type StatefulAction = 'read' | 'write' | 'delete';

export interface PaginatedConfig {
  inputToken?: string;
  outputToken?: string;
  pageSize?: string;
  items?: string;
}

export interface AuthRequirement {
  schemes: ShapeId[];
  optional: boolean;
}

export interface OperationDescriptor {
  id: ShapeId;
  http: { method: string; uri: string; code: number };
  input: ShapeId;
  output: ShapeId;
  errors: ShapeId[];
  examples?: Array<{ title?: string; output?: unknown; error?: { shapeId: ShapeId; content: unknown } }>;
  resource?: ShapeId;
  lifecycle?: Lifecycle;
  statefulHint?: { resource: ShapeId; action: StatefulAction };
  paginated?: PaginatedConfig;
  auth?: AuthRequirement;
}

export type OperationTable = OperationDescriptor[];
