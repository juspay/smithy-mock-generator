import type { OperationDescriptor } from '@smithy-mock-generator/runtime';

export const GetUser: OperationDescriptor = {
  "id" : "example#GetUser",
  "input" : "example#GetUserInput",
  "output" : "example#GetUserOutput",
  "errors" : [ "example#NotFound" ],
  "http" : {
    "method" : "GET",
    "uri" : "/users/{userId}",
    "code" : 200
  },
  "resource" : "example#User",
  "lifecycle" : "read"
};
