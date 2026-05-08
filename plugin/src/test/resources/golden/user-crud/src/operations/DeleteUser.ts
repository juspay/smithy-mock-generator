import type { OperationDescriptor } from '@smithy-mock-generator/runtime';

export const DeleteUser: OperationDescriptor = {
  "id" : "example#DeleteUser",
  "input" : "example#DeleteUserInput",
  "output" : "example#DeleteUserOutput",
  "errors" : [ "example#NotFound" ],
  "http" : {
    "method" : "DELETE",
    "uri" : "/users/{userId}",
    "code" : 204
  },
  "resource" : "example#User",
  "lifecycle" : "delete"
};
