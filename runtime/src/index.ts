export const VERSION = '0.0.0';

export type { ShapeTable, ShapeDescriptor, MemberDescriptor } from './descriptors/shape';
export type { OperationDescriptor, OperationTable } from './descriptors/operation';
export type { MockConfig } from './config/schema';
export { parseConfig } from './config/schema';
export { loadConfig } from './config/load';
export { watchConfig } from './config/watch';
export { createMockServer, type MockServer, type MockServerOptions } from './server/create';
