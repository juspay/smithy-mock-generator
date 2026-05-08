import type { UserStatus } from './UserStatus';

export interface UpdateUserInput {
  userId: string;
  name?: string;
  age?: number;
  status?: UserStatus;
}
