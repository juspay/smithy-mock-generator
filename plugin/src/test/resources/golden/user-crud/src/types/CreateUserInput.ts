import type { UserStatus } from './UserStatus';

export interface CreateUserInput {
  name: string;
  age?: number;
  status?: UserStatus;
}
