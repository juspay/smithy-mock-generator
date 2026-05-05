import type { OperationTable, ShapeTable } from '../../src/descriptors';

export const shapes: ShapeTable = {
  'smithy.api#String': { kind: 'string' },
  'smithy.api#Integer': { kind: 'integer' },
  'smithy.api#Boolean': { kind: 'boolean' },
  'smithy.api#Timestamp': { kind: 'timestamp' },

  'example#UserStatus': {
    kind: 'enum',
    members: ['ACTIVE', 'INACTIVE'],
  },

  'example#User': {
    kind: 'structure',
    members: {
      userId: { target: 'smithy.api#String', traits: { required: true } },
      name: { target: 'smithy.api#String', traits: { required: true, length: { min: 1, max: 50 } } },
      age: { target: 'smithy.api#Integer', traits: { range: { min: 0, max: 150 } } },
      status: { target: 'example#UserStatus', traits: {} },
    },
  },

  'example#CreateUserInput': {
    kind: 'structure',
    members: {
      name: { target: 'smithy.api#String', traits: { required: true, length: { min: 1, max: 50 } } },
      age: { target: 'smithy.api#Integer', traits: { range: { min: 0, max: 150 } } },
      status: { target: 'example#UserStatus', traits: {} },
      clientToken: { target: 'smithy.api#String', traits: { idempotencyToken: true } },
    },
  },
  'example#CreateUserOutput': {
    kind: 'structure',
    members: {
      user: { target: 'example#User', traits: { required: true } },
    },
  },

  'example#GetUserInput': {
    kind: 'structure',
    members: {
      userId: { target: 'smithy.api#String', traits: { required: true, httpLabel: true, resourceIdentifier: 'userId' } },
    },
  },
  'example#GetUserOutput': {
    kind: 'structure',
    members: {
      user: { target: 'example#User', traits: { required: true } },
    },
  },

  'example#UpdateUserInput': {
    kind: 'structure',
    members: {
      userId: { target: 'smithy.api#String', traits: { required: true, httpLabel: true, resourceIdentifier: 'userId' } },
      name: { target: 'smithy.api#String', traits: { length: { min: 1, max: 50 } } },
      age: { target: 'smithy.api#Integer', traits: { range: { min: 0, max: 150 } } },
      status: { target: 'example#UserStatus', traits: {} },
    },
  },
  'example#UpdateUserOutput': {
    kind: 'structure',
    members: {
      user: { target: 'example#User', traits: { required: true } },
    },
  },

  'example#DeleteUserInput': {
    kind: 'structure',
    members: {
      userId: { target: 'smithy.api#String', traits: { required: true, httpLabel: true, resourceIdentifier: 'userId' } },
    },
  },
  'example#DeleteUserOutput': { kind: 'structure', members: {} },

  'example#ListUsersInput': {
    kind: 'structure',
    members: {
      maxResults: { target: 'smithy.api#Integer', traits: { httpQuery: 'maxResults' } },
      nextToken: { target: 'smithy.api#String', traits: { httpQuery: 'nextToken' } },
    },
  },
  'example#UserList': {
    kind: 'list',
    member: { target: 'example#User', traits: {} },
  },
  'example#ListUsersOutput': {
    kind: 'structure',
    members: {
      users: { target: 'example#UserList', traits: { required: true } },
      nextToken: { target: 'smithy.api#String', traits: {} },
    },
  },

  'example#UserNotFoundException': {
    kind: 'structure',
    members: {
      message: { target: 'smithy.api#String', traits: { required: true } },
    },
    errorTrait: { type: 'client', httpCode: 404 },
  },

  'example#UserAlreadyExistsException': {
    kind: 'structure',
    members: {
      message: { target: 'smithy.api#String', traits: { required: true } },
    },
    errorTrait: { type: 'client', httpCode: 409 },
  },
};

export const operations: OperationTable = [
  {
    id: 'example#CreateUser',
    http: { method: 'POST', uri: '/users', code: 200 },
    input: 'example#CreateUserInput',
    output: 'example#CreateUserOutput',
    errors: ['example#UserAlreadyExistsException'],
    resource: 'example#User',
    lifecycle: 'create',
  },
  {
    id: 'example#GetUser',
    http: { method: 'GET', uri: '/users/{userId}', code: 200 },
    input: 'example#GetUserInput',
    output: 'example#GetUserOutput',
    errors: ['example#UserNotFoundException'],
    resource: 'example#User',
    lifecycle: 'read',
  },
  {
    id: 'example#UpdateUser',
    http: { method: 'PATCH', uri: '/users/{userId}', code: 200 },
    input: 'example#UpdateUserInput',
    output: 'example#UpdateUserOutput',
    errors: ['example#UserNotFoundException'],
    resource: 'example#User',
    lifecycle: 'update',
  },
  {
    id: 'example#DeleteUser',
    http: { method: 'DELETE', uri: '/users/{userId}', code: 204 },
    input: 'example#DeleteUserInput',
    output: 'example#DeleteUserOutput',
    errors: ['example#UserNotFoundException'],
    resource: 'example#User',
    lifecycle: 'delete',
  },
  {
    id: 'example#ListUsers',
    http: { method: 'GET', uri: '/users', code: 200 },
    input: 'example#ListUsersInput',
    output: 'example#ListUsersOutput',
    errors: [],
    resource: 'example#User',
    lifecycle: 'list',
    paginated: { inputToken: 'nextToken', outputToken: 'nextToken', pageSize: 'maxResults', items: 'users' },
  },
];
