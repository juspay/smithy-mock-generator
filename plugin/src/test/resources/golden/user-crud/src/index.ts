import { createMockServer as createServer, type MockConfig } from '@smithy-mock-generator/runtime';
import { shapes } from './shapes';
import { CreateUser } from './operations/CreateUser';
import { DeleteUser } from './operations/DeleteUser';
import { GetUser } from './operations/GetUser';
import { ListUsers } from './operations/ListUsers';
import { UpdateUser } from './operations/UpdateUser';

export function createMockServer(config?: Partial<MockConfig>) {
  return createServer({
    shapes,
    operations: [CreateUser, DeleteUser, GetUser, ListUsers, UpdateUser],
    config: (config ?? {}) as MockConfig,
  });
}

if (require.main === module) {
  const server = createMockServer();
  server.listen().catch((e: unknown) => { console.error(e); process.exit(1); });
}
