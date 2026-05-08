export const VERSION = '0.0.1';

export type {
  ShapeId,
  ShapeTable,
  ShapeDescriptor,
  MemberDescriptor,
  MemberTraits,
  StructureDescriptor,
  UnionDescriptor,
  EnumDescriptor,
  ListDescriptor,
  MapDescriptor,
  SimpleDescriptor,
} from './descriptors/shape';
export type {
  OperationDescriptor,
  OperationTable,
  AuthRequirement,
  PaginatedConfig,
  Lifecycle,
  StatefulAction,
} from './descriptors/operation';
export type { MockConfig, OperationConfigValue, AuthEntryValue } from './config/schema';
export { parseConfig } from './config/schema';
export { loadConfig } from './config/load';
export { watchConfig, type ConfigWatcher } from './config/watch';
export { createMockServer, type MockServer, type MockServerOptions } from './server/create';
