import type { UserList } from './UserList';

export interface ListUsersOutput {
  users?: UserList;
  nextToken?: string;
}
