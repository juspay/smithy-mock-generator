import type { OperationDescriptor } from '@smithy-mock-generator/runtime';

export const ListUsers: OperationDescriptor = {
  "id" : "example#ListUsers",
  "input" : "example#ListUsersInput",
  "output" : "example#ListUsersOutput",
  "errors" : [ ],
  "http" : {
    "method" : "GET",
    "uri" : "/users",
    "code" : 200
  },
  "resource" : "example#User",
  "lifecycle" : "list",
  "paginated" : {
    "inputToken" : "nextToken",
    "outputToken" : "nextToken",
    "pageSize" : "maxResults",
    "items" : "users"
  }
};
