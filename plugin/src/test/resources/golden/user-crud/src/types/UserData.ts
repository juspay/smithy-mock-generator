import type { UserStatus } from './UserStatus';

export interface UserData {
  userId: string;
  name: string;
  age?: number;
  status?: UserStatus;
}
