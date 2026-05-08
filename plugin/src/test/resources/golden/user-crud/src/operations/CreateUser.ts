import type { OperationDescriptor } from '@smithy-mock-generator/runtime';

export const CreateUser: OperationDescriptor = {
  "id" : "example#CreateUser",
  "input" : "example#CreateUserInput",
  "output" : "example#CreateUserOutput",
  "errors" : [ "example#Conflict" ],
  "http" : {
    "method" : "POST",
    "uri" : "/users",
    "code" : 200
  },
  "resource" : "example#User",
  "lifecycle" : "create"
};
