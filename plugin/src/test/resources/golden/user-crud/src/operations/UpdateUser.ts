import type { OperationDescriptor } from '@smithy-mock-generator/runtime';

export const UpdateUser: OperationDescriptor = {
  "id" : "example#UpdateUser",
  "input" : "example#UpdateUserInput",
  "output" : "example#UpdateUserOutput",
  "errors" : [ "example#NotFound" ],
  "http" : {
    "method" : "PATCH",
    "uri" : "/users/{userId}",
    "code" : 200
  },
  "resource" : "example#User",
  "lifecycle" : "update"
};
