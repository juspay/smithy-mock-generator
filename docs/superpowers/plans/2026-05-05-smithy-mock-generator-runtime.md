# Smithy Mock Generator — Runtime Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `@smithy-mock-generator/runtime`, a TypeScript npm package that powers the generated mock server. It accepts shape + operation descriptor tables and a runtime config, and produces a Fastify-based HTTP server with stateful CRUD, scenario/override support, an admin API, and seeded deterministic data generation.

**Architecture:** Fastify HTTP server. Each request flows through a middleware chain: route-match → auth → parse/bind → validate → scenario resolver → override resolver → state engine → response synthesizer → latency. State is in-memory (Map of Map). Scenarios + overrides feed a single registry that the resolver middleware consults. An admin API runs on a separate Fastify instance on a separate port for runtime configuration.

**Tech Stack:** TypeScript 5.x (CommonJS), Node.js 20+, Fastify 4, Zod 3 for config validation, chokidar for hot reload, yaml for YAML parsing, randexp for `@pattern` sampling, vitest for tests.

**Layout:**
```
runtime/
  package.json
  tsconfig.json
  vitest.config.ts
  src/
    index.ts                 # public exports + createMockServer factory
    config/
      schema.ts              # Zod schema for MockConfig
      load.ts                # load + parse YAML/JSON from disk
      watch.ts               # chokidar wrapper, emits 'change'
    descriptors/
      shape.ts               # ShapeDescriptor types
      operation.ts           # OperationDescriptor types
      index.ts               # re-exports
    state/
      store.ts               # Map<resource, Map<key, record>>; identifier extraction
      lifecycle.ts           # create/read/update/delete/list/put primitives
      idempotency.ts         # token cache (5-min TTL)
      paginate.ts            # base64 cursor encoding
    overrides/
      registry.ts            # override registry CRUD
      resolve.ts             # scenario+default precedence
    scenarios/
      manager.ts             # active scenario state
    middleware/
      types.ts               # RuntimeContext
      auth.ts
      parseBind.ts
      validate.ts
      synthesize.ts
      latency.ts
    generator/
      rng.ts                 # seeded mulberry32 RNG
      faker.ts               # walk descriptor → sample value
      examples.ts            # deterministic @examples picker
    errors/
      envelope.ts            # restJson1 envelope formatter
      synthesized.ts         # ValidationException + fallback factories
    server/
      create.ts              # createMockServer
      routes.ts              # Fastify route registration
      admin.ts               # admin Fastify instance + routes
      persistence.ts         # seed load + snapshot dump
  test/
    fixtures/
      simpleService.ts       # User CRUD descriptor fixture used by every test
    config/
    state/
    overrides/
    scenarios/
    middleware/
    generator/
    errors/
    integration/
```

**Conventions for this plan:**
- Test runner: `vitest`. Run with `npm test` or `npx vitest run <path>`.
- Imports use relative paths within the package; the public surface is re-exported from `src/index.ts`.
- All commits use Conventional Commits style: `feat:`, `test:`, `chore:`, `refactor:`.
- Working directory for all commands: `runtime/` (i.e., `cd /Users/natarajankannan/src/smithy-mock-generator/runtime`).

---

## Task 1: Scaffold the runtime package

**Files:**
- Create: `runtime/package.json`
- Create: `runtime/tsconfig.json`
- Create: `runtime/vitest.config.ts`
- Create: `runtime/.gitignore`
- Create: `runtime/src/index.ts`
- Create: `runtime/test/smoke.test.ts`

- [ ] **Step 1: Initialize git at the project root**

```bash
cd /Users/natarajankannan/src/smithy-mock-generator
git init
printf "node_modules/\nbuild/\ndist/\n.idea/\n.gradle/\n" > .gitignore
git add .gitignore docs/
git commit -m "chore: initial commit with design docs"
```

- [ ] **Step 2: Create runtime/package.json**

```json
{
  "name": "@smithy-mock-generator/runtime",
  "version": "0.0.0",
  "description": "Runtime for smithy-mock-generator: middleware, state, scenarios, admin API",
  "license": "Apache-2.0",
  "main": "dist/index.js",
  "types": "dist/index.d.ts",
  "files": ["dist"],
  "scripts": {
    "build": "tsc",
    "test": "vitest run",
    "test:watch": "vitest",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "chokidar": "^3.6.0",
    "fastify": "^4.28.0",
    "randexp": "^0.5.3",
    "yaml": "^2.5.0",
    "zod": "^3.23.0"
  },
  "devDependencies": {
    "@types/node": "^20.14.0",
    "typescript": "^5.4.0",
    "vitest": "^1.6.0"
  },
  "engines": {
    "node": ">=20"
  }
}
```

- [ ] **Step 3: Create runtime/tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "CommonJS",
    "moduleResolution": "node",
    "lib": ["ES2022"],
    "outDir": "dist",
    "rootDir": "src",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "declaration": true,
    "sourceMap": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true
  },
  "include": ["src/**/*"]
}
```

- [ ] **Step 4: Create runtime/vitest.config.ts**

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    testTimeout: 10000,
  },
});
```

- [ ] **Step 5: Create runtime/.gitignore**

```
node_modules/
dist/
.vitest-cache/
```

- [ ] **Step 6: Create runtime/src/index.ts placeholder**

```ts
export const VERSION = '0.0.0';
```

- [ ] **Step 7: Write a smoke test**

`runtime/test/smoke.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { VERSION } from '../src/index';

describe('smoke', () => {
  it('exports VERSION', () => {
    expect(VERSION).toBe('0.0.0');
  });
});
```

- [ ] **Step 8: Install and run**

```bash
cd /Users/natarajankannan/src/smithy-mock-generator/runtime
npm install
npm test
```

Expected: 1 test passes.

- [ ] **Step 9: Commit**

```bash
cd /Users/natarajankannan/src/smithy-mock-generator
git add runtime/
git commit -m "chore(runtime): scaffold @smithy-mock-generator/runtime package"
```

---

## Task 2: Descriptor types and test fixture

The descriptor types are the contract between the plugin and the runtime. The fixture `simpleService.ts` is referenced from nearly every later test.

**Files:**
- Create: `runtime/src/descriptors/shape.ts`
- Create: `runtime/src/descriptors/operation.ts`
- Create: `runtime/src/descriptors/index.ts`
- Create: `runtime/test/fixtures/simpleService.ts`
- Create: `runtime/test/fixtures/simpleService.test.ts`

- [ ] **Step 1: Define ShapeDescriptor types**

`runtime/src/descriptors/shape.ts`:

```ts
export type ShapeId = string;

export interface MemberTraits {
  required?: boolean;
  length?: { min?: number; max?: number };
  range?: { min?: number; max?: number };
  pattern?: string;
  idempotencyToken?: boolean;
  httpLabel?: boolean;
  httpQuery?: string;
  httpHeader?: string;
  httpPayload?: boolean;
  httpResponseCode?: boolean;
  resourceIdentifier?: string;
  defaultValue?: unknown;
}

export interface MemberDescriptor {
  target: ShapeId;
  traits: MemberTraits;
}

export type StructureDescriptor = {
  kind: 'structure';
  members: Record<string, MemberDescriptor>;
  errorTrait?: { type: 'client' | 'server'; httpCode?: number };
};

export type UnionDescriptor = {
  kind: 'union';
  members: Record<string, MemberDescriptor>;
};

export type EnumDescriptor = {
  kind: 'enum';
  members: string[];
};

export type ListDescriptor = {
  kind: 'list';
  member: MemberDescriptor;
  traits?: { length?: { min?: number; max?: number } };
};

export type MapDescriptor = {
  kind: 'map';
  key: MemberDescriptor;
  value: MemberDescriptor;
  traits?: { length?: { min?: number; max?: number } };
};

export type SimpleDescriptor = {
  kind: 'string' | 'integer' | 'long' | 'float' | 'double' | 'boolean' | 'timestamp' | 'blob';
};

export type ShapeDescriptor =
  | StructureDescriptor
  | UnionDescriptor
  | EnumDescriptor
  | ListDescriptor
  | MapDescriptor
  | SimpleDescriptor;

export type ShapeTable = Record<ShapeId, ShapeDescriptor>;
```

- [ ] **Step 2: Define OperationDescriptor types**

`runtime/src/descriptors/operation.ts`:

```ts
import type { ShapeId } from './shape';

export type Lifecycle = 'create' | 'read' | 'update' | 'delete' | 'list' | 'put';
export type StatefulAction = 'read' | 'write' | 'delete';

export interface PaginatedConfig {
  inputToken?: string;
  outputToken?: string;
  pageSize?: string;
  items?: string;
}

export interface AuthRequirement {
  schemes: ShapeId[];
  optional: boolean;
}

export interface OperationDescriptor {
  id: ShapeId;
  http: { method: string; uri: string; code: number };
  input: ShapeId;
  output: ShapeId;
  errors: ShapeId[];
  examples?: Array<{ title?: string; output?: unknown; error?: { shapeId: ShapeId; content: unknown } }>;
  resource?: ShapeId;
  lifecycle?: Lifecycle;
  statefulHint?: { resource: ShapeId; action: StatefulAction };
  paginated?: PaginatedConfig;
  auth?: AuthRequirement;
}

export type OperationTable = OperationDescriptor[];
```

- [ ] **Step 3: Re-export from descriptors/index.ts**

`runtime/src/descriptors/index.ts`:

```ts
export * from './shape';
export * from './operation';
```

- [ ] **Step 4: Build the test fixture**

`runtime/test/fixtures/simpleService.ts`:

```ts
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
```

- [ ] **Step 5: Sanity-check the fixture**

`runtime/test/fixtures/simpleService.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { shapes, operations } from './simpleService';

describe('simpleService fixture', () => {
  it('every operation references shapes that exist', () => {
    for (const op of operations) {
      expect(shapes[op.input], `input ${op.input}`).toBeDefined();
      expect(shapes[op.output], `output ${op.output}`).toBeDefined();
      for (const err of op.errors) {
        expect(shapes[err], `error ${err}`).toBeDefined();
      }
    }
  });

  it('error shapes have errorTrait', () => {
    expect(shapes['example#UserNotFoundException']).toMatchObject({ errorTrait: { type: 'client', httpCode: 404 } });
    expect(shapes['example#UserAlreadyExistsException']).toMatchObject({ errorTrait: { type: 'client', httpCode: 409 } });
  });
});
```

- [ ] **Step 6: Run typecheck and tests**

```bash
npm run typecheck && npm test
```

Expected: typecheck clean; 3 tests pass.

- [ ] **Step 7: Commit**

```bash
cd /Users/natarajankannan/src/smithy-mock-generator
git add runtime/src/descriptors runtime/test/fixtures
git commit -m "feat(runtime): descriptor types and User CRUD test fixture"
```

---

## Task 3: Config schema (Zod)

**Files:**
- Create: `runtime/src/config/schema.ts`
- Create: `runtime/test/config/schema.test.ts`

- [ ] **Step 1: Write failing test**

`runtime/test/config/schema.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { parseConfig } from '../../src/config/schema';

describe('MockConfigSchema', () => {
  it('accepts an empty object and applies defaults', () => {
    const cfg = parseConfig({});
    expect(cfg.server.port).toBe(8080);
    expect(cfg.server.host).toBe('127.0.0.1');
    expect(cfg.server.hotReload).toBe(false);
    expect(cfg.validation).toBe('strict');
    expect(cfg.admin.enabled).toBe(false);
    expect(cfg.defaults.latencyMs).toBe(0);
    expect(cfg.defaults.failureRate).toBe(0);
    expect(cfg.state.randomSeed).toBe(1);
    expect(cfg.scenarios).toEqual({});
    expect(cfg.operations).toEqual({});
  });

  it('accepts auth as a plain string mode', () => {
    const cfg = parseConfig({ auth: { 'smithy.api#httpBearerAuth': 'presence' } });
    expect(cfg.auth['smithy.api#httpBearerAuth']).toEqual({ mode: 'presence' });
  });

  it('accepts auth as a value-match object', () => {
    const cfg = parseConfig({
      auth: { 'smithy.api#httpApiKeyAuth': { mode: 'value-match', accept: ['k1'] } },
    });
    expect(cfg.auth['smithy.api#httpApiKeyAuth']).toEqual({ mode: 'value-match', accept: ['k1'] });
  });

  it('rejects failureRate outside [0, 1]', () => {
    expect(() => parseConfig({ defaults: { failureRate: 1.5 } })).toThrow();
  });

  it('rejects unknown top-level keys', () => {
    expect(() => parseConfig({ wat: 1 })).toThrow();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run test/config/schema.test.ts
```

Expected: FAIL with "Cannot find module '../../src/config/schema'".

- [ ] **Step 3: Implement the schema**

`runtime/src/config/schema.ts`:

```ts
import { z } from 'zod';

const AuthMode = z.enum(['ignore', 'presence', 'value-match']);

const AuthEntry = z.union([
  AuthMode.transform(mode => ({ mode })),
  z.object({ mode: AuthMode, accept: z.array(z.string()).optional() }).strict(),
]);

const FailureSpec = z.object({
  error: z.string().optional(),
  status: z.number().int().min(100).max(599).optional(),
  body: z.unknown().optional(),
}).strict();

const OperationConfig = z.object({
  latencyMs: z.number().int().nonnegative().optional(),
  failureRate: z.number().min(0).max(1).optional(),
  onFailure: FailureSpec.optional(),
  status: z.number().int().min(100).max(599).optional(),
  body: z.unknown().optional(),
  error: z.string().optional(),
}).strict();

const ScenarioConfig = z.object({
  defaults: z.object({
    latencyMs: z.number().int().nonnegative().optional(),
    failureRate: z.number().min(0).max(1).optional(),
  }).strict().optional(),
  operations: z.record(OperationConfig).optional(),
}).strict();

export const MockConfigSchema = z.object({
  server: z.object({
    port: z.number().int().min(0).max(65535).default(8080),
    host: z.string().default('127.0.0.1'),
    hotReload: z.boolean().default(false),
  }).strict().default({}),

  state: z.object({
    seed: z.string().optional(),
    snapshot: z.string().optional(),
    randomSeed: z.number().int().default(1),
  }).strict().default({}),

  validation: z.enum(['strict', 'warn', 'off']).default('strict'),

  auth: z.record(AuthEntry).default({}),

  admin: z.object({
    enabled: z.boolean().default(false),
    port: z.number().int().min(0).max(65535).default(8081),
    host: z.string().default('127.0.0.1'),
  }).strict().default({}),

  defaults: z.object({
    latencyMs: z.number().int().nonnegative().default(0),
    failureRate: z.number().min(0).max(1).default(0),
  }).strict().default({}),

  operations: z.record(OperationConfig).default({}),

  scenarios: z.record(ScenarioConfig).default({}),
}).strict();

export type MockConfig = z.infer<typeof MockConfigSchema>;
export type OperationConfigValue = z.infer<typeof OperationConfig>;
export type ScenarioConfigValue = z.infer<typeof ScenarioConfig>;
export type AuthEntryValue = z.infer<typeof AuthEntry>;

export function parseConfig(input: unknown): MockConfig {
  return MockConfigSchema.parse(input);
}
```

- [ ] **Step 4: Run tests**

```bash
npx vitest run test/config/schema.test.ts
```

Expected: 5 tests pass.

- [ ] **Step 5: Commit**

```bash
git add runtime/src/config/schema.ts runtime/test/config/schema.test.ts
git commit -m "feat(runtime): MockConfig Zod schema with defaults"
```

---

## Task 4: Config loader

**Files:**
- Create: `runtime/src/config/load.ts`
- Create: `runtime/test/config/load.test.ts`

- [ ] **Step 1: Write failing test**

`runtime/test/config/load.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../../src/config/load';

describe('loadConfig', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'smg-cfg-'));
    return () => rmSync(dir, { recursive: true, force: true });
  });

  it('loads YAML', () => {
    const p = join(dir, 'mock.yaml');
    writeFileSync(p, 'server:\n  port: 9000\nvalidation: warn\n');
    const cfg = loadConfig(p);
    expect(cfg.server.port).toBe(9000);
    expect(cfg.validation).toBe('warn');
  });

  it('loads JSON', () => {
    const p = join(dir, 'mock.json');
    writeFileSync(p, JSON.stringify({ server: { port: 9001 } }));
    const cfg = loadConfig(p);
    expect(cfg.server.port).toBe(9001);
  });

  it('returns defaults when path is missing and required=false', () => {
    const cfg = loadConfig(join(dir, 'nope.yaml'), { required: false });
    expect(cfg.server.port).toBe(8080);
  });

  it('throws when path is missing and required=true', () => {
    expect(() => loadConfig(join(dir, 'nope.yaml'), { required: true })).toThrow(/not found/i);
  });

  it('throws on malformed YAML with the file path included', () => {
    const p = join(dir, 'bad.yaml');
    writeFileSync(p, ': : :\n  bad');
    expect(() => loadConfig(p)).toThrow(new RegExp('bad.yaml'));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run test/config/load.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Implement loader**

`runtime/src/config/load.ts`:

```ts
import { readFileSync, existsSync } from 'node:fs';
import { extname } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { parseConfig, type MockConfig } from './schema';

export interface LoadOptions {
  required?: boolean;
}

export function loadConfig(path: string, opts: LoadOptions = {}): MockConfig {
  if (!existsSync(path)) {
    if (opts.required) throw new Error(`Config file not found: ${path}`);
    return parseConfig({});
  }

  const raw = readFileSync(path, 'utf8');
  const ext = extname(path).toLowerCase();
  let data: unknown;
  try {
    data = ext === '.json' ? JSON.parse(raw) : parseYaml(raw);
  } catch (err) {
    throw new Error(`Failed to parse config at ${path}: ${(err as Error).message}`);
  }
  try {
    return parseConfig(data);
  } catch (err) {
    throw new Error(`Invalid config at ${path}: ${(err as Error).message}`);
  }
}
```

- [ ] **Step 4: Run tests**

```bash
npx vitest run test/config/load.test.ts
```

Expected: 5 tests pass.

- [ ] **Step 5: Commit**

```bash
git add runtime/src/config/load.ts runtime/test/config/load.test.ts
git commit -m "feat(runtime): loadConfig from YAML or JSON"
```

---

## Task 5: Config watcher

**Files:**
- Create: `runtime/src/config/watch.ts`
- Create: `runtime/test/config/watch.test.ts`

- [ ] **Step 1: Write failing test**

`runtime/test/config/watch.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { watchConfig, type ConfigWatcher } from '../../src/config/watch';

describe('watchConfig', () => {
  let dir: string;
  let watcher: ConfigWatcher | undefined;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'smg-watch-'));
  });
  afterEach(async () => {
    if (watcher) await watcher.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('emits "change" with the new config when the file is updated', async () => {
    const p = join(dir, 'mock.yaml');
    writeFileSync(p, 'server:\n  port: 8080\n');
    watcher = watchConfig(p);
    await watcher.ready();

    const changed = new Promise<number>(resolve => {
      watcher!.on('change', cfg => resolve(cfg.server.port));
    });

    writeFileSync(p, 'server:\n  port: 9999\n');
    expect(await changed).toBe(9999);
  });

  it('emits "error" on malformed update without crashing', async () => {
    const p = join(dir, 'mock.yaml');
    writeFileSync(p, 'server:\n  port: 8080\n');
    watcher = watchConfig(p);
    await watcher.ready();

    const errored = new Promise<Error>(resolve => {
      watcher!.on('error', e => resolve(e));
    });

    writeFileSync(p, ':::: bad ::::');
    const e = await errored;
    expect(e.message).toMatch(/Failed to parse|Invalid config/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run test/config/watch.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Implement watcher**

`runtime/src/config/watch.ts`:

```ts
import { EventEmitter } from 'node:events';
import chokidar, { type FSWatcher } from 'chokidar';
import { loadConfig } from './load';
import type { MockConfig } from './schema';

export interface ConfigWatcher {
  on(event: 'change', listener: (cfg: MockConfig) => void): this;
  on(event: 'error', listener: (err: Error) => void): this;
  ready(): Promise<void>;
  close(): Promise<void>;
}

class ConfigWatcherImpl extends EventEmitter implements ConfigWatcher {
  private fsw: FSWatcher;
  private readyPromise: Promise<void>;

  constructor(private path: string) {
    super();
    this.fsw = chokidar.watch(path, { ignoreInitial: true, awaitWriteFinish: { stabilityThreshold: 50, pollInterval: 25 } });
    this.readyPromise = new Promise(resolve => this.fsw.on('ready', () => resolve()));
    this.fsw.on('change', () => this.reload());
    this.fsw.on('add', () => this.reload());
  }

  private reload(): void {
    try {
      const cfg = loadConfig(this.path);
      this.emit('change', cfg);
    } catch (err) {
      this.emit('error', err as Error);
    }
  }

  ready(): Promise<void> {
    return this.readyPromise;
  }

  async close(): Promise<void> {
    await this.fsw.close();
  }
}

export function watchConfig(path: string): ConfigWatcher {
  return new ConfigWatcherImpl(path);
}
```

- [ ] **Step 4: Run tests**

```bash
npx vitest run test/config/watch.test.ts
```

Expected: 2 tests pass.

- [ ] **Step 5: Commit**

```bash
git add runtime/src/config/watch.ts runtime/test/config/watch.test.ts
git commit -m "feat(runtime): config file watcher with reload events"
```

---

## Task 6: restJson1 error envelope formatter

**Files:**
- Create: `runtime/src/errors/envelope.ts`
- Create: `runtime/test/errors/envelope.test.ts`

- [ ] **Step 1: Write failing test**

`runtime/test/errors/envelope.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { formatModeledError, formatSynthesizedError } from '../../src/errors/envelope';

describe('error envelope', () => {
  it('formats a modeled error with errorTrait httpCode and body', () => {
    const env = formatModeledError({
      shapeId: 'example#UserNotFoundException',
      httpCode: 404,
      body: { message: 'no such user' },
    });
    expect(env.statusCode).toBe(404);
    expect(env.headers['content-type']).toBe('application/json');
    expect(env.headers['x-amzn-errortype']).toBe('UserNotFoundException');
    expect(env.body).toEqual({ message: 'no such user' });
  });

  it('formats a synthesized error with default 500 and code header', () => {
    const env = formatSynthesizedError({ code: 'InternalServerError', message: 'boom' });
    expect(env.statusCode).toBe(500);
    expect(env.headers['x-amzn-errortype']).toBe('InternalServerError');
    expect(env.body).toEqual({ message: 'boom', code: 'InternalServerError' });
  });

  it('synthesized error honors explicit status', () => {
    const env = formatSynthesizedError({ code: 'NotFound', message: 'gone', status: 404 });
    expect(env.statusCode).toBe(404);
  });

  it('strips namespace from shape id for the type header', () => {
    const env = formatModeledError({ shapeId: 'a.b.c#FooException', httpCode: 400, body: {} });
    expect(env.headers['x-amzn-errortype']).toBe('FooException');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run test/errors/envelope.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Implement envelope**

`runtime/src/errors/envelope.ts`:

```ts
export interface ErrorEnvelope {
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
}

export function shapeIdToErrorType(shapeId: string): string {
  const idx = shapeId.indexOf('#');
  return idx === -1 ? shapeId : shapeId.slice(idx + 1);
}

export function formatModeledError(args: { shapeId: string; httpCode: number; body: unknown }): ErrorEnvelope {
  return {
    statusCode: args.httpCode,
    headers: {
      'content-type': 'application/json',
      'x-amzn-errortype': shapeIdToErrorType(args.shapeId),
    },
    body: args.body,
  };
}

export function formatSynthesizedError(args: { code: string; message: string; status?: number; extra?: Record<string, unknown> }): ErrorEnvelope {
  return {
    statusCode: args.status ?? 500,
    headers: {
      'content-type': 'application/json',
      'x-amzn-errortype': args.code,
    },
    body: { message: args.message, code: args.code, ...(args.extra ?? {}) },
  };
}
```

- [ ] **Step 4: Run tests**

```bash
npx vitest run test/errors/envelope.test.ts
```

Expected: 4 tests pass.

- [ ] **Step 5: Commit**

```bash
git add runtime/src/errors/envelope.ts runtime/test/errors/envelope.test.ts
git commit -m "feat(runtime): restJson1 error envelope formatter"
```

---

## Task 7: Synthesized error builders

**Files:**
- Create: `runtime/src/errors/synthesized.ts`
- Create: `runtime/test/errors/synthesized.test.ts`

- [ ] **Step 1: Write failing test**

`runtime/test/errors/synthesized.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import {
  validationException,
  notFound,
  conflict,
  internalServerError,
  unauthorized,
  resolveModeledError,
} from '../../src/errors/synthesized';
import { shapes } from '../fixtures/simpleService';

describe('synthesized errors', () => {
  it('validationException carries fieldList', () => {
    const env = validationException([{ path: 'name', message: 'required' }]);
    expect(env.statusCode).toBe(400);
    expect(env.headers['x-amzn-errortype']).toBe('ValidationException');
    const body = env.body as { fieldList: unknown[] };
    expect(body.fieldList).toHaveLength(1);
  });

  it('notFound returns 404 envelope', () => {
    const env = notFound('user', 'u-1');
    expect(env.statusCode).toBe(404);
    expect(env.headers['x-amzn-errortype']).toBe('NotFound');
  });

  it('conflict returns 409 envelope', () => {
    const env = conflict('user', 'u-1');
    expect(env.statusCode).toBe(409);
    expect(env.headers['x-amzn-errortype']).toBe('Conflict');
  });

  it('internalServerError returns 500 envelope', () => {
    const env = internalServerError('boom');
    expect(env.statusCode).toBe(500);
  });

  it('unauthorized returns 401', () => {
    const env = unauthorized('nope');
    expect(env.statusCode).toBe(401);
  });
});

describe('resolveModeledError', () => {
  const errors = ['example#UserNotFoundException', 'example#UserAlreadyExistsException'];

  it('finds a NotFound-style error for read miss', () => {
    expect(resolveModeledError(errors, 'notFound', shapes)).toBe('example#UserNotFoundException');
  });

  it('finds a Conflict-style error for create dup', () => {
    expect(resolveModeledError(errors, 'conflict', shapes)).toBe('example#UserAlreadyExistsException');
  });

  it('returns undefined when no match', () => {
    expect(resolveModeledError(['example#OtherError'], 'notFound', shapes)).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run test/errors/synthesized.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Implement**

`runtime/src/errors/synthesized.ts`:

```ts
import type { ShapeTable } from '../descriptors/shape';
import { formatSynthesizedError, type ErrorEnvelope } from './envelope';

export interface FieldError { path: string; message: string }

export function validationException(fieldList: FieldError[]): ErrorEnvelope {
  return formatSynthesizedError({
    code: 'ValidationException',
    message: 'request failed validation',
    status: 400,
    extra: { fieldList },
  });
}

export function notFound(resource: string, id: string | undefined): ErrorEnvelope {
  return formatSynthesizedError({
    code: 'NotFound',
    message: id ? `${resource} '${id}' not found` : `${resource} not found`,
    status: 404,
  });
}

export function conflict(resource: string, id: string | undefined): ErrorEnvelope {
  return formatSynthesizedError({
    code: 'Conflict',
    message: id ? `${resource} '${id}' already exists` : `${resource} conflict`,
    status: 409,
  });
}

export function internalServerError(message: string): ErrorEnvelope {
  return formatSynthesizedError({ code: 'InternalServerError', message, status: 500 });
}

export function unauthorized(message: string): ErrorEnvelope {
  return formatSynthesizedError({ code: 'Unauthorized', message, status: 401 });
}

const NOT_FOUND_RE = /(NotFound|DoesNotExist|Missing)/i;
const CONFLICT_RE = /(Conflict|AlreadyExists|Duplicate)/i;

export function resolveModeledError(
  errors: string[],
  kind: 'notFound' | 'conflict',
  shapes: ShapeTable,
): string | undefined {
  const re = kind === 'notFound' ? NOT_FOUND_RE : CONFLICT_RE;
  for (const id of errors) {
    if (!re.test(id)) continue;
    const s = shapes[id];
    if (s && s.kind === 'structure' && s.errorTrait) return id;
  }
  return undefined;
}
```

- [ ] **Step 4: Run tests**

```bash
npx vitest run test/errors/synthesized.test.ts
```

Expected: 8 tests pass.

- [ ] **Step 5: Commit**

```bash
git add runtime/src/errors/synthesized.ts runtime/test/errors/synthesized.test.ts
git commit -m "feat(runtime): synthesized error builders + modeled error heuristic"
```

---

## Task 8: State store + identifier extraction

**Files:**
- Create: `runtime/src/state/store.ts`
- Create: `runtime/test/state/store.test.ts`

- [ ] **Step 1: Write failing test**

`runtime/test/state/store.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import { StateStore, identifierKey, extractIdentifier } from '../../src/state/store';
import { shapes, operations } from '../fixtures/simpleService';

const getUser = operations.find(o => o.id === 'example#GetUser')!;
const createUser = operations.find(o => o.id === 'example#CreateUser')!;

describe('identifierKey', () => {
  it('produces a stable string from an object regardless of key order', () => {
    expect(identifierKey({ a: '1', b: 'x' })).toBe(identifierKey({ b: 'x', a: '1' }));
  });
});

describe('extractIdentifier', () => {
  it('reads members tagged with resourceIdentifier from operation input', () => {
    const id = extractIdentifier(getUser, shapes, { userId: 'u-1' });
    expect(id).toEqual({ userId: 'u-1' });
  });

  it('returns undefined when no identifier members are tagged', () => {
    const id = extractIdentifier(createUser, shapes, { name: 'n', age: 1 });
    expect(id).toBeUndefined();
  });
});

describe('StateStore', () => {
  let store: StateStore;
  beforeEach(() => { store = new StateStore(); });

  it('puts and gets a record by identifier', () => {
    store.put('example#User', { userId: 'u-1' }, { userId: 'u-1', name: 'Alice' });
    expect(store.get('example#User', { userId: 'u-1' })).toEqual({ userId: 'u-1', name: 'Alice' });
  });

  it('returns undefined for unknown id', () => {
    expect(store.get('example#User', { userId: 'nope' })).toBeUndefined();
  });

  it('lists records for a resource in insertion order', () => {
    store.put('example#User', { userId: 'a' }, { userId: 'a' });
    store.put('example#User', { userId: 'b' }, { userId: 'b' });
    expect(store.list('example#User').map((r: any) => r.userId)).toEqual(['a', 'b']);
  });

  it('delete returns true when removed, false when missing', () => {
    store.put('example#User', { userId: 'a' }, { userId: 'a' });
    expect(store.delete('example#User', { userId: 'a' })).toBe(true);
    expect(store.delete('example#User', { userId: 'a' })).toBe(false);
  });

  it('export/import preserves data', () => {
    store.put('example#User', { userId: 'a' }, { userId: 'a', name: 'A' });
    const dump = store.export();
    const fresh = new StateStore();
    fresh.import(dump);
    expect(fresh.get('example#User', { userId: 'a' })).toEqual({ userId: 'a', name: 'A' });
  });

  it('reset clears all resources', () => {
    store.put('example#User', { userId: 'a' }, { userId: 'a' });
    store.reset();
    expect(store.list('example#User')).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run test/state/store.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Implement store**

`runtime/src/state/store.ts`:

```ts
import type { OperationDescriptor } from '../descriptors/operation';
import type { ShapeTable, StructureDescriptor } from '../descriptors/shape';

export type Identifier = Record<string, string>;

export function identifierKey(id: Identifier): string {
  const keys = Object.keys(id).sort();
  return keys.map(k => `${k}=${id[k]}`).join('&');
}

export function extractIdentifier(
  op: OperationDescriptor,
  shapes: ShapeTable,
  input: Record<string, unknown>,
): Identifier | undefined {
  const inputShape = shapes[op.input];
  if (!inputShape || inputShape.kind !== 'structure') return undefined;
  const out: Identifier = {};
  let found = false;
  for (const [name, member] of Object.entries((inputShape as StructureDescriptor).members)) {
    const idName = member.traits.resourceIdentifier;
    if (!idName) continue;
    const v = input[name];
    if (v === undefined || v === null) continue;
    out[idName] = String(v);
    found = true;
  }
  return found ? out : undefined;
}

export class StateStore {
  private data = new Map<string, Map<string, unknown>>();

  private bucket(resource: string): Map<string, unknown> {
    let m = this.data.get(resource);
    if (!m) { m = new Map(); this.data.set(resource, m); }
    return m;
  }

  has(resource: string, id: Identifier): boolean {
    return this.data.get(resource)?.has(identifierKey(id)) ?? false;
  }

  get(resource: string, id: Identifier): unknown {
    return this.data.get(resource)?.get(identifierKey(id));
  }

  put(resource: string, id: Identifier, record: unknown): void {
    this.bucket(resource).set(identifierKey(id), record);
  }

  delete(resource: string, id: Identifier): boolean {
    return this.data.get(resource)?.delete(identifierKey(id)) ?? false;
  }

  list(resource: string): unknown[] {
    return Array.from(this.data.get(resource)?.values() ?? []);
  }

  export(): Record<string, Record<string, unknown>> {
    const out: Record<string, Record<string, unknown>> = {};
    for (const [resource, bucket] of this.data) {
      out[resource] = Object.fromEntries(bucket);
    }
    return out;
  }

  import(snapshot: Record<string, Record<string, unknown>>, mode: 'replace' | 'merge' = 'replace'): void {
    if (mode === 'replace') this.data.clear();
    for (const [resource, bucket] of Object.entries(snapshot)) {
      const m = this.bucket(resource);
      for (const [k, v] of Object.entries(bucket)) m.set(k, v);
    }
  }

  reset(): void {
    this.data.clear();
  }
}
```

- [ ] **Step 4: Run tests**

```bash
npx vitest run test/state/store.test.ts
```

Expected: 8 tests pass.

- [ ] **Step 5: Commit**

```bash
git add runtime/src/state/store.ts runtime/test/state/store.test.ts
git commit -m "feat(runtime): in-memory state store + identifier extraction"
```

---

## Task 9: Lifecycle primitives — create, read

**Files:**
- Create: `runtime/src/state/lifecycle.ts`
- Create: `runtime/test/state/lifecycle.test.ts`

- [ ] **Step 1: Write failing test**

`runtime/test/state/lifecycle.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import { StateStore } from '../../src/state/store';
import { handleCreate, handleRead, type LifecycleResult } from '../../src/state/lifecycle';
import { shapes, operations } from '../fixtures/simpleService';

const createUser = operations.find(o => o.id === 'example#CreateUser')!;
const getUser = operations.find(o => o.id === 'example#GetUser')!;

describe('handleCreate', () => {
  let store: StateStore;
  beforeEach(() => { store = new StateStore(); });

  it('inserts a new record with a generated identifier', () => {
    const r: LifecycleResult = handleCreate(createUser, shapes, store, { name: 'Alice', age: 30 });
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') {
      expect((r.record as { userId: string }).userId).toBeDefined();
      expect(store.list('example#User')).toHaveLength(1);
    }
  });

  it('returns conflict when explicit id already exists', () => {
    store.put('example#User', { userId: 'u-1' }, { userId: 'u-1', name: 'Existing' });
    const r = handleCreate(createUser, shapes, store, { userId: 'u-1', name: 'Alice' });
    expect(r.kind).toBe('conflict');
  });

  it('wraps record in output shape when output has a single resource member', () => {
    const r = handleCreate(createUser, shapes, store, { name: 'Alice' });
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') {
      expect(r.body).toMatchObject({ user: { name: 'Alice' } });
    }
  });
});

describe('handleRead', () => {
  let store: StateStore;
  beforeEach(() => { store = new StateStore(); });

  it('returns the stored record wrapped in the output shape', () => {
    store.put('example#User', { userId: 'u-1' }, { userId: 'u-1', name: 'Alice' });
    const r = handleRead(getUser, shapes, store, { userId: 'u-1' });
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') expect(r.body).toEqual({ user: { userId: 'u-1', name: 'Alice' } });
  });

  it('returns notFound when the record is missing', () => {
    const r = handleRead(getUser, shapes, store, { userId: 'nope' });
    expect(r.kind).toBe('notFound');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npx vitest run test/state/lifecycle.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Implement create + read**

`runtime/src/state/lifecycle.ts`:

```ts
import { randomUUID } from 'node:crypto';
import type { OperationDescriptor } from '../descriptors/operation';
import type { ShapeTable, StructureDescriptor } from '../descriptors/shape';
import { extractIdentifier, type Identifier, type StateStore } from './store';

export type LifecycleResult =
  | { kind: 'ok'; body: unknown; record: unknown; status?: number }
  | { kind: 'notFound'; resource: string; id?: Identifier }
  | { kind: 'conflict'; resource: string; id?: Identifier };

function getOutputWrapperMember(op: OperationDescriptor, shapes: ShapeTable, resource: string): string | undefined {
  const out = shapes[op.output];
  if (!out || out.kind !== 'structure') return undefined;
  for (const [name, m] of Object.entries((out as StructureDescriptor).members)) {
    if (m.target === resource) return name;
  }
  return undefined;
}

function wrap(op: OperationDescriptor, shapes: ShapeTable, record: unknown): unknown {
  if (!op.resource) return record;
  const wrapper = getOutputWrapperMember(op, shapes, op.resource);
  if (!wrapper) return record;
  return { [wrapper]: record };
}

function ensureIdentifier(
  op: OperationDescriptor,
  shapes: ShapeTable,
  input: Record<string, unknown>,
): { id: Identifier; input: Record<string, unknown> } {
  const explicit = extractIdentifier(op, shapes, input);
  if (explicit) return { id: explicit, input };

  const resource = op.resource!;
  const r = shapes[resource];
  if (!r || r.kind !== 'structure') throw new Error(`resource ${resource} is not a structure`);
  const generated: Identifier = {};
  const newInput: Record<string, unknown> = { ...input };
  for (const [name, m] of Object.entries((r as StructureDescriptor).members)) {
    if (m.traits.required && m.target === 'smithy.api#String' && (name === 'userId' || /Id$/.test(name))) {
      const value = randomUUID();
      generated[name] = value;
      newInput[name] = value;
    }
  }
  return { id: generated, input: newInput };
}

export function handleCreate(
  op: OperationDescriptor,
  shapes: ShapeTable,
  store: StateStore,
  input: Record<string, unknown>,
): LifecycleResult {
  if (!op.resource) throw new Error(`operation ${op.id} has no resource`);
  const { id, input: inflated } = ensureIdentifier(op, shapes, input);
  if (store.has(op.resource, id)) return { kind: 'conflict', resource: op.resource, id };
  const record = inflated;
  store.put(op.resource, id, record);
  return { kind: 'ok', body: wrap(op, shapes, record), record };
}

export function handleRead(
  op: OperationDescriptor,
  shapes: ShapeTable,
  store: StateStore,
  input: Record<string, unknown>,
): LifecycleResult {
  if (!op.resource) throw new Error(`operation ${op.id} has no resource`);
  const id = extractIdentifier(op, shapes, input);
  if (!id) return { kind: 'notFound', resource: op.resource };
  const rec = store.get(op.resource, id);
  if (rec === undefined) return { kind: 'notFound', resource: op.resource, id };
  return { kind: 'ok', body: wrap(op, shapes, rec), record: rec };
}

export { wrap as wrapForTest, ensureIdentifier as ensureIdentifierForTest };
```

- [ ] **Step 4: Run tests**

```bash
npx vitest run test/state/lifecycle.test.ts
```

Expected: 5 tests pass.

- [ ] **Step 5: Commit**

```bash
git add runtime/src/state/lifecycle.ts runtime/test/state/lifecycle.test.ts
git commit -m "feat(runtime): create + read lifecycle primitives"
```

---

## Task 10: Lifecycle primitives — update, delete, put

**Files:**
- Modify: `runtime/src/state/lifecycle.ts`
- Modify: `runtime/test/state/lifecycle.test.ts`

- [ ] **Step 1: Append failing tests**

Add to `runtime/test/state/lifecycle.test.ts`:

```ts
import { handleUpdate, handleDelete, handlePut } from '../../src/state/lifecycle';

const updateUser = operations.find(o => o.id === 'example#UpdateUser')!;
const deleteUser = operations.find(o => o.id === 'example#DeleteUser')!;

describe('handleUpdate', () => {
  it('merges fields into existing record', () => {
    const store = new StateStore();
    store.put('example#User', { userId: 'u-1' }, { userId: 'u-1', name: 'Old', age: 20 });
    const r = handleUpdate(updateUser, shapes, store, { userId: 'u-1', name: 'New' });
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') {
      expect(r.body).toEqual({ user: { userId: 'u-1', name: 'New', age: 20 } });
      expect(store.get('example#User', { userId: 'u-1' })).toEqual({ userId: 'u-1', name: 'New', age: 20 });
    }
  });

  it('returns notFound when record does not exist', () => {
    const r = handleUpdate(updateUser, shapes, new StateStore(), { userId: 'nope', name: 'x' });
    expect(r.kind).toBe('notFound');
  });
});

describe('handleDelete', () => {
  it('removes existing record', () => {
    const store = new StateStore();
    store.put('example#User', { userId: 'u-1' }, { userId: 'u-1' });
    const r = handleDelete(deleteUser, shapes, store, { userId: 'u-1' });
    expect(r.kind).toBe('ok');
    expect(store.get('example#User', { userId: 'u-1' })).toBeUndefined();
  });

  it('returns notFound when record does not exist', () => {
    const r = handleDelete(deleteUser, shapes, new StateStore(), { userId: 'nope' });
    expect(r.kind).toBe('notFound');
  });
});

describe('handlePut', () => {
  it('upserts: insert when new', () => {
    const store = new StateStore();
    const r = handlePut(updateUser, shapes, store, { userId: 'u-1', name: 'A' });
    expect(r.kind).toBe('ok');
    expect(store.get('example#User', { userId: 'u-1' })).toMatchObject({ name: 'A' });
  });

  it('upserts: replace when existing', () => {
    const store = new StateStore();
    store.put('example#User', { userId: 'u-1' }, { userId: 'u-1', name: 'old' });
    const r = handlePut(updateUser, shapes, store, { userId: 'u-1', name: 'new' });
    expect(r.kind).toBe('ok');
    expect(store.get('example#User', { userId: 'u-1' })).toEqual({ userId: 'u-1', name: 'new' });
  });
});
```

- [ ] **Step 2: Run to verify failure**

```bash
npx vitest run test/state/lifecycle.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Append to lifecycle.ts**

Append to `runtime/src/state/lifecycle.ts`:

```ts
export function handleUpdate(
  op: OperationDescriptor,
  shapes: ShapeTable,
  store: StateStore,
  input: Record<string, unknown>,
): LifecycleResult {
  if (!op.resource) throw new Error(`operation ${op.id} has no resource`);
  const id = extractIdentifier(op, shapes, input);
  if (!id) return { kind: 'notFound', resource: op.resource };
  const existing = store.get(op.resource, id);
  if (existing === undefined) return { kind: 'notFound', resource: op.resource, id };
  const merged: Record<string, unknown> = { ...(existing as Record<string, unknown>) };
  for (const [k, v] of Object.entries(input)) {
    if (v !== undefined) merged[k] = v;
  }
  store.put(op.resource, id, merged);
  return { kind: 'ok', body: wrap(op, shapes, merged), record: merged };
}

export function handleDelete(
  op: OperationDescriptor,
  shapes: ShapeTable,
  store: StateStore,
  input: Record<string, unknown>,
): LifecycleResult {
  if (!op.resource) throw new Error(`operation ${op.id} has no resource`);
  const id = extractIdentifier(op, shapes, input);
  if (!id) return { kind: 'notFound', resource: op.resource };
  const removed = store.delete(op.resource, id);
  if (!removed) return { kind: 'notFound', resource: op.resource, id };
  return { kind: 'ok', body: {}, record: undefined, status: op.http.code };
}

export function handlePut(
  op: OperationDescriptor,
  shapes: ShapeTable,
  store: StateStore,
  input: Record<string, unknown>,
): LifecycleResult {
  if (!op.resource) throw new Error(`operation ${op.id} has no resource`);
  const { id, input: inflated } = ensureIdentifier(op, shapes, input);
  store.put(op.resource, id, inflated);
  return { kind: 'ok', body: wrap(op, shapes, inflated), record: inflated };
}
```

- [ ] **Step 4: Run tests**

```bash
npx vitest run test/state/lifecycle.test.ts
```

Expected: 11 tests pass.

- [ ] **Step 5: Commit**

```bash
git add runtime/src/state/lifecycle.ts runtime/test/state/lifecycle.test.ts
git commit -m "feat(runtime): update, delete, put lifecycle primitives"
```

---

## Task 11: Lifecycle list with pagination

**Files:**
- Create: `runtime/src/state/paginate.ts`
- Modify: `runtime/src/state/lifecycle.ts`
- Create: `runtime/test/state/paginate.test.ts`
- Modify: `runtime/test/state/lifecycle.test.ts`

- [ ] **Step 1: Write paginate test**

`runtime/test/state/paginate.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { encodeCursor, decodeCursor } from '../../src/state/paginate';

describe('cursor', () => {
  it('round-trips offset', () => {
    const c = encodeCursor({ offset: 42 });
    expect(decodeCursor(c)).toEqual({ offset: 42 });
  });
  it('decodes undefined as offset 0', () => {
    expect(decodeCursor(undefined)).toEqual({ offset: 0 });
  });
  it('rejects malformed cursor', () => {
    expect(() => decodeCursor('not-base64@@')).toThrow();
  });
});
```

- [ ] **Step 2: Implement paginate**

`runtime/src/state/paginate.ts`:

```ts
export interface Cursor { offset: number }

export function encodeCursor(c: Cursor): string {
  return Buffer.from(JSON.stringify(c), 'utf8').toString('base64url');
}

export function decodeCursor(token: string | undefined | null): Cursor {
  if (!token) return { offset: 0 };
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
  } catch {
    throw new Error(`invalid pagination cursor: ${token}`);
  }
  if (typeof parsed !== 'object' || parsed === null || typeof (parsed as Cursor).offset !== 'number') {
    throw new Error(`invalid pagination cursor: ${token}`);
  }
  return { offset: (parsed as Cursor).offset };
}
```

- [ ] **Step 3: Run paginate tests**

```bash
npx vitest run test/state/paginate.test.ts
```

Expected: 3 pass.

- [ ] **Step 4: Append list lifecycle test**

Add to `runtime/test/state/lifecycle.test.ts`:

```ts
import { handleList } from '../../src/state/lifecycle';
import { encodeCursor } from '../../src/state/paginate';

const listUsers = operations.find(o => o.id === 'example#ListUsers')!;

describe('handleList', () => {
  function seed(store: StateStore, n: number): void {
    for (let i = 0; i < n; i++) {
      store.put('example#User', { userId: `u-${i}` }, { userId: `u-${i}`, name: `User${i}` });
    }
  }

  it('returns all items in one page when count <= page size', () => {
    const store = new StateStore();
    seed(store, 3);
    const r = handleList(listUsers, shapes, store, { maxResults: 10 });
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') {
      const body = r.body as { users: unknown[]; nextToken?: string };
      expect(body.users).toHaveLength(3);
      expect(body.nextToken).toBeUndefined();
    }
  });

  it('paginates and emits nextToken', () => {
    const store = new StateStore();
    seed(store, 5);
    const r = handleList(listUsers, shapes, store, { maxResults: 2 });
    expect(r.kind).toBe('ok');
    if (r.kind === 'ok') {
      const body = r.body as { users: unknown[]; nextToken?: string };
      expect(body.users).toHaveLength(2);
      expect(body.nextToken).toBeDefined();
    }
  });

  it('continues from cursor', () => {
    const store = new StateStore();
    seed(store, 5);
    const cursor = encodeCursor({ offset: 2 });
    const r = handleList(listUsers, shapes, store, { maxResults: 2, nextToken: cursor });
    if (r.kind === 'ok') {
      const body = r.body as { users: Array<{ userId: string }>; nextToken?: string };
      expect(body.users.map(u => u.userId)).toEqual(['u-2', 'u-3']);
      expect(body.nextToken).toBeDefined();
    }
  });

  it('uses default page size when maxResults absent', () => {
    const store = new StateStore();
    seed(store, 25);
    const r = handleList(listUsers, shapes, store, {});
    if (r.kind === 'ok') {
      const body = r.body as { users: unknown[]; nextToken?: string };
      expect(body.users).toHaveLength(20);
      expect(body.nextToken).toBeDefined();
    }
  });
});
```

- [ ] **Step 5: Append handleList**

Append to `runtime/src/state/lifecycle.ts`:

```ts
import { encodeCursor, decodeCursor } from './paginate';

const DEFAULT_PAGE_SIZE = 20;

export function handleList(
  op: OperationDescriptor,
  shapes: ShapeTable,
  store: StateStore,
  input: Record<string, unknown>,
): LifecycleResult {
  if (!op.resource) throw new Error(`operation ${op.id} has no resource`);
  const p = op.paginated;
  const pageSize = (p?.pageSize && (input[p.pageSize] as number | undefined)) ?? DEFAULT_PAGE_SIZE;
  const tokenField = p?.inputToken;
  const token = tokenField ? (input[tokenField] as string | undefined) : undefined;
  const { offset } = decodeCursor(token);

  const all = store.list(op.resource);
  const slice = all.slice(offset, offset + pageSize);
  const nextOffset = offset + slice.length;
  const hasMore = nextOffset < all.length;

  const itemsField = p?.items ?? 'items';
  const outputTokenField = p?.outputToken ?? 'nextToken';

  const body: Record<string, unknown> = { [itemsField]: slice };
  if (hasMore) body[outputTokenField] = encodeCursor({ offset: nextOffset });

  return { kind: 'ok', body, record: slice };
}
```

- [ ] **Step 6: Run tests**

```bash
npx vitest run test/state
```

Expected: all state tests pass.

- [ ] **Step 7: Commit**

```bash
git add runtime/src/state/paginate.ts runtime/src/state/lifecycle.ts runtime/test/state
git commit -m "feat(runtime): paginated list lifecycle with base64 cursor"
```

---

## Task 12: Idempotency token cache

**Files:**
- Create: `runtime/src/state/idempotency.ts`
- Create: `runtime/test/state/idempotency.test.ts`
- Modify: `runtime/src/state/lifecycle.ts`

- [ ] **Step 1: Write failing test**

`runtime/test/state/idempotency.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { IdempotencyCache } from '../../src/state/idempotency';

describe('IdempotencyCache', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('returns the cached record on replay within TTL', () => {
    const c = new IdempotencyCache(5 * 60 * 1000);
    c.set('R', 't1', { v: 1 });
    expect(c.get('R', 't1')).toEqual({ v: 1 });
  });

  it('separates by resource', () => {
    const c = new IdempotencyCache();
    c.set('A', 't', 1);
    expect(c.get('B', 't')).toBeUndefined();
  });

  it('expires entries after TTL', () => {
    const c = new IdempotencyCache(1000);
    c.set('R', 't', 'x');
    vi.advanceTimersByTime(1500);
    expect(c.get('R', 't')).toBeUndefined();
  });
});
```

- [ ] **Step 2: Implement**

`runtime/src/state/idempotency.ts`:

```ts
interface Entry { value: unknown; expiresAt: number }

export class IdempotencyCache {
  private store = new Map<string, Entry>();
  constructor(private ttlMs: number = 5 * 60 * 1000) {}

  private key(resource: string, token: string): string {
    return `${resource}\u0000${token}`;
  }

  get(resource: string, token: string): unknown | undefined {
    const k = this.key(resource, token);
    const e = this.store.get(k);
    if (!e) return undefined;
    if (Date.now() > e.expiresAt) {
      this.store.delete(k);
      return undefined;
    }
    return e.value;
  }

  set(resource: string, token: string, value: unknown): void {
    this.store.set(this.key(resource, token), { value, expiresAt: Date.now() + this.ttlMs });
  }
}
```

- [ ] **Step 3: Wire idempotency into handleCreate**

Modify `runtime/src/state/lifecycle.ts`. Update the `handleCreate` to take an optional cache, and add a helper to find the idempotency token member. Replace the existing `handleCreate` body:

```ts
import { IdempotencyCache } from './idempotency';

function findIdempotencyToken(
  op: OperationDescriptor,
  shapes: ShapeTable,
  input: Record<string, unknown>,
): string | undefined {
  const inputShape = shapes[op.input];
  if (!inputShape || inputShape.kind !== 'structure') return undefined;
  for (const [name, m] of Object.entries((inputShape as StructureDescriptor).members)) {
    if (m.traits.idempotencyToken && typeof input[name] === 'string') return input[name] as string;
  }
  return undefined;
}

export function handleCreate(
  op: OperationDescriptor,
  shapes: ShapeTable,
  store: StateStore,
  input: Record<string, unknown>,
  cache?: IdempotencyCache,
): LifecycleResult {
  if (!op.resource) throw new Error(`operation ${op.id} has no resource`);
  const token = findIdempotencyToken(op, shapes, input);
  if (token && cache) {
    const cached = cache.get(op.resource, token);
    if (cached !== undefined) return { kind: 'ok', body: wrap(op, shapes, cached), record: cached };
  }
  const { id, input: inflated } = ensureIdentifier(op, shapes, input);
  if (store.has(op.resource, id)) return { kind: 'conflict', resource: op.resource, id };
  const record = inflated;
  store.put(op.resource, id, record);
  if (token && cache) cache.set(op.resource, token, record);
  return { kind: 'ok', body: wrap(op, shapes, record), record };
}
```

- [ ] **Step 4: Add an idempotency case to lifecycle.test.ts**

Append:

```ts
import { IdempotencyCache } from '../../src/state/idempotency';

describe('handleCreate idempotency', () => {
  it('replays the original record when the same token is presented', () => {
    const store = new StateStore();
    const cache = new IdempotencyCache();
    const r1 = handleCreate(createUser, shapes, store, { name: 'Alice', clientToken: 'tok-1' }, cache);
    const r2 = handleCreate(createUser, shapes, store, { name: 'Bob', clientToken: 'tok-1' }, cache);
    expect(r1.kind).toBe('ok');
    expect(r2.kind).toBe('ok');
    if (r1.kind === 'ok' && r2.kind === 'ok') {
      expect((r2.record as { name: string }).name).toBe('Alice');
    }
    expect(store.list('example#User')).toHaveLength(1);
  });
});
```

- [ ] **Step 5: Run tests**

```bash
npx vitest run test/state
```

Expected: all state tests pass.

- [ ] **Step 6: Commit**

```bash
git add runtime/src/state/idempotency.ts runtime/src/state/lifecycle.ts runtime/test/state
git commit -m "feat(runtime): idempotency token cache integrated with handleCreate"
```

---

## Task 13: Validation engine

**Files:**
- Create: `runtime/src/middleware/validate.ts`
- Create: `runtime/test/middleware/validate.test.ts`

- [ ] **Step 1: Write failing test**

`runtime/test/middleware/validate.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { validate } from '../../src/middleware/validate';
import { shapes } from '../fixtures/simpleService';

describe('validate', () => {
  it('passes a valid CreateUserInput', () => {
    const errs = validate('example#CreateUserInput', { name: 'Alice', age: 30, status: 'ACTIVE' }, shapes);
    expect(errs).toEqual([]);
  });

  it('reports missing required field', () => {
    const errs = validate('example#CreateUserInput', { age: 30 }, shapes);
    expect(errs).toContainEqual({ path: 'name', message: expect.stringMatching(/required/i) });
  });

  it('reports string length violation (max)', () => {
    const errs = validate('example#CreateUserInput', { name: 'a'.repeat(60) }, shapes);
    expect(errs).toContainEqual({ path: 'name', message: expect.stringMatching(/length/i) });
  });

  it('reports string length violation (min)', () => {
    const errs = validate('example#CreateUserInput', { name: '' }, shapes);
    expect(errs).toContainEqual({ path: 'name', message: expect.stringMatching(/length/i) });
  });

  it('reports numeric range violation', () => {
    const errs = validate('example#CreateUserInput', { name: 'Alice', age: 999 }, shapes);
    expect(errs).toContainEqual({ path: 'age', message: expect.stringMatching(/range/i) });
  });

  it('reports invalid enum value', () => {
    const errs = validate('example#CreateUserInput', { name: 'Alice', status: 'BANNED' }, shapes);
    expect(errs).toContainEqual({ path: 'status', message: expect.stringMatching(/enum/i) });
  });

  it('reports type mismatch', () => {
    const errs = validate('example#CreateUserInput', { name: 123 }, shapes);
    expect(errs).toContainEqual({ path: 'name', message: expect.stringMatching(/type/i) });
  });

  it('validates list lengths and recurses into elements', () => {
    const errs = validate(
      'example#ListUsersOutput',
      { users: [{ userId: 'u', name: '' }] },
      shapes,
    );
    expect(errs.some(e => e.path === 'users[0].name')).toBe(true);
  });
});
```

- [ ] **Step 2: Run failing test**

```bash
npx vitest run test/middleware/validate.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Implement validate**

`runtime/src/middleware/validate.ts`:

```ts
import type { FieldError } from '../errors/synthesized';
import type {
  EnumDescriptor, ListDescriptor, MapDescriptor, ShapeId, ShapeTable, SimpleDescriptor,
  StructureDescriptor, UnionDescriptor, MemberTraits,
} from '../descriptors/shape';

export function validate(shapeId: ShapeId, value: unknown, shapes: ShapeTable): FieldError[] {
  const errs: FieldError[] = [];
  walk(shapeId, value, shapes, '', {}, errs);
  return errs;
}

function walk(shapeId: ShapeId, value: unknown, shapes: ShapeTable, path: string, traits: MemberTraits, errs: FieldError[]): void {
  const shape = shapes[shapeId];
  if (!shape) {
    errs.push({ path, message: `unknown shape: ${shapeId}` });
    return;
  }

  if (value === undefined || value === null) {
    if (traits.required) errs.push({ path, message: 'required' });
    return;
  }

  switch (shape.kind) {
    case 'string':       return validateString(value, path, traits, errs);
    case 'integer': case 'long': case 'float': case 'double':
                         return validateNumber(value, path, shape, traits, errs);
    case 'boolean':      if (typeof value !== 'boolean') errs.push({ path, message: `type: expected boolean` }); return;
    case 'timestamp':    return validateTimestamp(value, path, errs);
    case 'blob':         if (typeof value !== 'string') errs.push({ path, message: 'type: expected base64 string' }); return;
    case 'enum':         return validateEnum(value, path, shape, errs);
    case 'list':         return validateList(value, path, shape, traits, shapes, errs);
    case 'map':          return validateMap(value, path, shape, traits, shapes, errs);
    case 'structure':    return validateStructure(value, path, shape, shapes, errs);
    case 'union':        return validateUnion(value, path, shape, shapes, errs);
  }
}

function validateString(v: unknown, path: string, traits: MemberTraits, errs: FieldError[]): void {
  if (typeof v !== 'string') { errs.push({ path, message: 'type: expected string' }); return; }
  const { min, max } = traits.length ?? {};
  if (min !== undefined && v.length < min) errs.push({ path, message: `length: < ${min}` });
  if (max !== undefined && v.length > max) errs.push({ path, message: `length: > ${max}` });
  if (traits.pattern) {
    try {
      if (!new RegExp(traits.pattern).test(v)) errs.push({ path, message: `pattern: does not match ${traits.pattern}` });
    } catch { /* malformed pattern in model: skip */ }
  }
}

function validateNumber(v: unknown, path: string, shape: SimpleDescriptor, traits: MemberTraits, errs: FieldError[]): void {
  if (typeof v !== 'number' || Number.isNaN(v)) { errs.push({ path, message: 'type: expected number' }); return; }
  if (shape.kind === 'integer' || shape.kind === 'long') {
    if (!Number.isInteger(v)) errs.push({ path, message: 'type: expected integer' });
  }
  const { min, max } = traits.range ?? {};
  if (min !== undefined && v < min) errs.push({ path, message: `range: < ${min}` });
  if (max !== undefined && v > max) errs.push({ path, message: `range: > ${max}` });
}

function validateTimestamp(v: unknown, path: string, errs: FieldError[]): void {
  if (typeof v === 'number') return;
  if (typeof v === 'string' && !Number.isNaN(Date.parse(v))) return;
  errs.push({ path, message: 'type: expected timestamp (epoch number or ISO 8601 string)' });
}

function validateEnum(v: unknown, path: string, shape: EnumDescriptor, errs: FieldError[]): void {
  if (typeof v !== 'string' || !shape.members.includes(v)) {
    errs.push({ path, message: `enum: ${String(v)} not in [${shape.members.join(', ')}]` });
  }
}

function validateList(v: unknown, path: string, shape: ListDescriptor, traits: MemberTraits, shapes: ShapeTable, errs: FieldError[]): void {
  if (!Array.isArray(v)) { errs.push({ path, message: 'type: expected list' }); return; }
  const len = shape.traits?.length ?? traits.length ?? {};
  if (len.min !== undefined && v.length < len.min) errs.push({ path, message: `length: < ${len.min}` });
  if (len.max !== undefined && v.length > len.max) errs.push({ path, message: `length: > ${len.max}` });
  v.forEach((item, i) => walk(shape.member.target, item, shapes, `${path}[${i}]`, shape.member.traits, errs));
}

function validateMap(v: unknown, path: string, shape: MapDescriptor, traits: MemberTraits, shapes: ShapeTable, errs: FieldError[]): void {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) { errs.push({ path, message: 'type: expected map' }); return; }
  const entries = Object.entries(v as Record<string, unknown>);
  const len = shape.traits?.length ?? traits.length ?? {};
  if (len.min !== undefined && entries.length < len.min) errs.push({ path, message: `length: < ${len.min}` });
  if (len.max !== undefined && entries.length > len.max) errs.push({ path, message: `length: > ${len.max}` });
  for (const [k, val] of entries) {
    walk(shape.value.target, val, shapes, path === '' ? k : `${path}.${k}`, shape.value.traits, errs);
  }
}

function validateStructure(v: unknown, path: string, shape: StructureDescriptor, shapes: ShapeTable, errs: FieldError[]): void {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) { errs.push({ path, message: 'type: expected object' }); return; }
  const obj = v as Record<string, unknown>;
  for (const [name, member] of Object.entries(shape.members)) {
    const child = obj[name];
    walk(member.target, child, shapes, path === '' ? name : `${path}.${name}`, member.traits, errs);
  }
}

function validateUnion(v: unknown, path: string, shape: UnionDescriptor, shapes: ShapeTable, errs: FieldError[]): void {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) { errs.push({ path, message: 'type: expected union object' }); return; }
  const keys = Object.keys(v as Record<string, unknown>);
  if (keys.length !== 1) { errs.push({ path, message: 'union: must have exactly one member set' }); return; }
  const k = keys[0]!;
  const member = shape.members[k];
  if (!member) { errs.push({ path: path === '' ? k : `${path}.${k}`, message: 'union: unknown member' }); return; }
  walk(member.target, (v as Record<string, unknown>)[k], shapes, path === '' ? k : `${path}.${k}`, member.traits, errs);
}
```

- [ ] **Step 4: Run tests**

```bash
npx vitest run test/middleware/validate.test.ts
```

Expected: 8 tests pass.

- [ ] **Step 5: Commit**

```bash
git add runtime/src/middleware/validate.ts runtime/test/middleware/validate.test.ts
git commit -m "feat(runtime): shape-table-driven validation"
```

---

## Task 14: Parse + bind

**Files:**
- Create: `runtime/src/middleware/parseBind.ts`
- Create: `runtime/test/middleware/parseBind.test.ts`

- [ ] **Step 1: Write failing test**

`runtime/test/middleware/parseBind.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { parseBind } from '../../src/middleware/parseBind';
import { shapes, operations } from '../fixtures/simpleService';

const getUser = operations.find(o => o.id === 'example#GetUser')!;
const listUsers = operations.find(o => o.id === 'example#ListUsers')!;
const createUser = operations.find(o => o.id === 'example#CreateUser')!;

describe('parseBind', () => {
  it('binds httpLabel from path params', () => {
    const r = parseBind(getUser, shapes, {
      pathParams: { userId: 'u-1' }, query: {}, headers: {}, body: undefined,
    });
    expect(r).toEqual({ ok: true, input: { userId: 'u-1' } });
  });

  it('binds httpQuery and coerces numeric query', () => {
    const r = parseBind(listUsers, shapes, {
      pathParams: {}, query: { maxResults: '5' }, headers: {}, body: undefined,
    });
    expect(r).toEqual({ ok: true, input: { maxResults: 5 } });
  });

  it('binds JSON body for non-bound members', () => {
    const r = parseBind(createUser, shapes, {
      pathParams: {}, query: {}, headers: {},
      body: { name: 'Alice', age: 30, status: 'ACTIVE' },
    });
    expect(r).toEqual({ ok: true, input: { name: 'Alice', age: 30, status: 'ACTIVE' } });
  });

  it('reports body-not-object errors', () => {
    const r = parseBind(createUser, shapes, {
      pathParams: {}, query: {}, headers: {}, body: 'not an object',
    });
    expect(r.ok).toBe(false);
  });

  it('drops unknown query parameters silently', () => {
    const r = parseBind(listUsers, shapes, {
      pathParams: {}, query: { maxResults: '5', foo: 'bar' }, headers: {}, body: undefined,
    });
    expect(r).toEqual({ ok: true, input: { maxResults: 5 } });
  });
});
```

- [ ] **Step 2: Run to verify failure**

```bash
npx vitest run test/middleware/parseBind.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Implement parseBind**

`runtime/src/middleware/parseBind.ts`:

```ts
import type { OperationDescriptor } from '../descriptors/operation';
import type { MemberDescriptor, ShapeTable, StructureDescriptor } from '../descriptors/shape';

export interface RawRequest {
  pathParams: Record<string, string>;
  query: Record<string, string | string[] | undefined>;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
}

export type ParseBindResult =
  | { ok: true; input: Record<string, unknown> }
  | { ok: false; errors: Array<{ path: string; message: string }> };

export function parseBind(op: OperationDescriptor, shapes: ShapeTable, req: RawRequest): ParseBindResult {
  const inputShape = shapes[op.input];
  if (!inputShape || inputShape.kind !== 'structure') {
    return { ok: false, errors: [{ path: '', message: `input shape ${op.input} is not a structure` }] };
  }
  const errors: Array<{ path: string; message: string }> = [];
  const out: Record<string, unknown> = {};

  const members = (inputShape as StructureDescriptor).members;
  const bodyMembers: Array<[string, MemberDescriptor]> = [];

  for (const [name, m] of Object.entries(members)) {
    const t = m.traits;
    if (t.httpLabel) {
      const v = req.pathParams[name];
      if (v !== undefined) out[name] = coerce(m, v, errors, name);
    } else if (t.httpQuery) {
      const v = req.query[t.httpQuery];
      if (v !== undefined) out[name] = coerce(m, Array.isArray(v) ? v[0] : v, errors, name);
    } else if (t.httpHeader) {
      const v = req.headers[t.httpHeader.toLowerCase()];
      if (v !== undefined) out[name] = coerce(m, Array.isArray(v) ? v[0] : v, errors, name);
    } else if (t.httpPayload) {
      out[name] = req.body;
    } else {
      bodyMembers.push([name, m]);
    }
  }

  if (bodyMembers.length > 0) {
    if (req.body === undefined || req.body === null) {
      // No body, leave members unset; required validation runs later.
    } else if (typeof req.body !== 'object' || Array.isArray(req.body)) {
      errors.push({ path: '', message: 'body must be a JSON object' });
    } else {
      const body = req.body as Record<string, unknown>;
      for (const [name] of bodyMembers) {
        if (name in body) out[name] = body[name];
      }
    }
  }

  return errors.length ? { ok: false, errors } : { ok: true, input: out };
}

function coerce(member: MemberDescriptor, raw: string | undefined, errors: Array<{ path: string; message: string }>, path: string): unknown {
  if (raw === undefined) return undefined;
  switch (member.target) {
    case 'smithy.api#Integer':
    case 'smithy.api#Long': {
      const n = Number(raw);
      if (!Number.isFinite(n) || !Number.isInteger(n)) errors.push({ path, message: 'type: expected integer' });
      return n;
    }
    case 'smithy.api#Float':
    case 'smithy.api#Double': {
      const n = Number(raw);
      if (!Number.isFinite(n)) errors.push({ path, message: 'type: expected number' });
      return n;
    }
    case 'smithy.api#Boolean':
      if (raw === 'true') return true;
      if (raw === 'false') return false;
      errors.push({ path, message: 'type: expected boolean' });
      return raw;
    default:
      return raw;
  }
}
```

- [ ] **Step 4: Run tests**

```bash
npx vitest run test/middleware/parseBind.test.ts
```

Expected: 5 tests pass.

- [ ] **Step 5: Commit**

```bash
git add runtime/src/middleware/parseBind.ts runtime/test/middleware/parseBind.test.ts
git commit -m "feat(runtime): HTTP binding parser (httpLabel, httpQuery, httpHeader, body)"
```

---

## Task 15: Auth middleware

**Files:**
- Create: `runtime/src/middleware/auth.ts`
- Create: `runtime/test/middleware/auth.test.ts`

- [ ] **Step 1: Write failing test**

`runtime/test/middleware/auth.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { checkAuth } from '../../src/middleware/auth';
import type { AuthRequirement } from '../../src/descriptors/operation';

const bearerOnly: AuthRequirement = { schemes: ['smithy.api#httpBearerAuth'], optional: false };

describe('checkAuth', () => {
  it('passes when scheme is configured ignore', () => {
    const r = checkAuth(bearerOnly, { 'smithy.api#httpBearerAuth': { mode: 'ignore' } }, {});
    expect(r.ok).toBe(true);
  });

  it('passes when presence and Authorization header present', () => {
    const r = checkAuth(bearerOnly, { 'smithy.api#httpBearerAuth': { mode: 'presence' } }, { authorization: 'Bearer xyz' });
    expect(r.ok).toBe(true);
  });

  it('fails when presence and Authorization missing', () => {
    const r = checkAuth(bearerOnly, { 'smithy.api#httpBearerAuth': { mode: 'presence' } }, {});
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.envelope.statusCode).toBe(401);
  });

  it('passes when value-match accepts the bearer token', () => {
    const r = checkAuth(
      bearerOnly,
      { 'smithy.api#httpBearerAuth': { mode: 'value-match', accept: ['secret'] } },
      { authorization: 'Bearer secret' },
    );
    expect(r.ok).toBe(true);
  });

  it('fails when value-match rejects the bearer token', () => {
    const r = checkAuth(
      bearerOnly,
      { 'smithy.api#httpBearerAuth': { mode: 'value-match', accept: ['secret'] } },
      { authorization: 'Bearer wrong' },
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.envelope.statusCode).toBe(401);
  });

  it('passes when no auth requirement', () => {
    const r = checkAuth(undefined, {}, {});
    expect(r.ok).toBe(true);
  });
});
```

- [ ] **Step 2: Run to verify failure**

```bash
npx vitest run test/middleware/auth.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Implement**

`runtime/src/middleware/auth.ts`:

```ts
import type { AuthRequirement } from '../descriptors/operation';
import type { AuthEntryValue } from '../config/schema';
import type { ErrorEnvelope } from '../errors/envelope';
import { unauthorized } from '../errors/synthesized';

export type AuthResult = { ok: true } | { ok: false; envelope: ErrorEnvelope };

export function checkAuth(
  requirement: AuthRequirement | undefined,
  authConfig: Record<string, AuthEntryValue>,
  headers: Record<string, string | string[] | undefined>,
): AuthResult {
  if (!requirement || requirement.optional) return { ok: true };
  if (requirement.schemes.length === 0) return { ok: true };

  for (const scheme of requirement.schemes) {
    const entry = authConfig[scheme];
    if (!entry || entry.mode === 'ignore') return { ok: true };
    const result = checkScheme(scheme, entry, headers);
    if (result.ok) return { ok: true };
  }
  return { ok: false, envelope: unauthorized('authentication required') };
}

function checkScheme(scheme: string, entry: AuthEntryValue, headers: Record<string, string | string[] | undefined>): AuthResult {
  const auth = pickHeader(headers, 'authorization');
  switch (scheme) {
    case 'smithy.api#httpBearerAuth': {
      const m = auth?.match(/^Bearer\s+(\S+)/i);
      if (!m) return { ok: false, envelope: unauthorized('Bearer token missing') };
      if (entry.mode === 'presence') return { ok: true };
      if (entry.mode === 'value-match') {
        return entry.accept?.includes(m[1]!) ? { ok: true } : { ok: false, envelope: unauthorized('Bearer token rejected') };
      }
      return { ok: true };
    }
    case 'smithy.api#httpApiKeyAuth': {
      const key = pickHeader(headers, 'x-api-key');
      if (!key) return { ok: false, envelope: unauthorized('API key missing') };
      if (entry.mode === 'presence') return { ok: true };
      if (entry.mode === 'value-match') {
        return entry.accept?.includes(key) ? { ok: true } : { ok: false, envelope: unauthorized('API key rejected') };
      }
      return { ok: true };
    }
    default:
      if (entry.mode === 'presence') return auth ? { ok: true } : { ok: false, envelope: unauthorized('credentials required') };
      return { ok: true };
  }
}

function pickHeader(headers: Record<string, string | string[] | undefined>, name: string): string | undefined {
  const raw = headers[name];
  if (raw === undefined) return undefined;
  return Array.isArray(raw) ? raw[0] : raw;
}
```

- [ ] **Step 4: Run tests**

```bash
npx vitest run test/middleware/auth.test.ts
```

Expected: 6 tests pass.

- [ ] **Step 5: Commit**

```bash
git add runtime/src/middleware/auth.ts runtime/test/middleware/auth.test.ts
git commit -m "feat(runtime): auth middleware with ignore/presence/value-match modes"
```

---

## Task 16: Scenario manager

**Files:**
- Create: `runtime/src/scenarios/manager.ts`
- Create: `runtime/test/scenarios/manager.test.ts`

- [ ] **Step 1: Write failing test**

`runtime/test/scenarios/manager.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { ScenarioManager } from '../../src/scenarios/manager';
import { parseConfig } from '../../src/config/schema';

const cfg = parseConfig({
  scenarios: {
    flaky: { defaults: { latencyMs: 1000 } },
    'user-not-found': { operations: { 'example#GetUser': { error: 'example#UserNotFoundException' } } },
  },
});

describe('ScenarioManager', () => {
  it('lists defined scenarios', () => {
    const m = new ScenarioManager(cfg);
    expect(m.listScenarios().sort()).toEqual(['flaky', 'user-not-found']);
  });

  it('starts with no active scenario', () => {
    const m = new ScenarioManager(cfg);
    expect(m.getActive()).toBeUndefined();
  });

  it('activates known scenario by name', () => {
    const m = new ScenarioManager(cfg);
    m.setActive('flaky');
    expect(m.getActive()).toBe('flaky');
  });

  it('throws on unknown scenario', () => {
    const m = new ScenarioManager(cfg);
    expect(() => m.setActive('nope')).toThrow(/unknown scenario/);
  });

  it('clears active scenario when given undefined', () => {
    const m = new ScenarioManager(cfg);
    m.setActive('flaky');
    m.setActive(undefined);
    expect(m.getActive()).toBeUndefined();
  });

  it('resolveRequestScenario prefers explicit header over global active', () => {
    const m = new ScenarioManager(cfg);
    m.setActive('flaky');
    expect(m.resolveRequestScenario('user-not-found')).toBe('user-not-found');
    expect(m.resolveRequestScenario(undefined)).toBe('flaky');
  });

  it('ignores unknown scenario header (falls back to active)', () => {
    const m = new ScenarioManager(cfg);
    m.setActive('flaky');
    expect(m.resolveRequestScenario('nope')).toBe('flaky');
  });
});
```

- [ ] **Step 2: Run to verify failure**

```bash
npx vitest run test/scenarios/manager.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Implement**

`runtime/src/scenarios/manager.ts`:

```ts
import type { MockConfig } from '../config/schema';

export class ScenarioManager {
  private active: string | undefined;

  constructor(private config: MockConfig) {}

  updateConfig(config: MockConfig): void {
    this.config = config;
    if (this.active && !(this.active in config.scenarios)) this.active = undefined;
  }

  listScenarios(): string[] {
    return Object.keys(this.config.scenarios);
  }

  getActive(): string | undefined {
    return this.active;
  }

  setActive(name: string | undefined): void {
    if (name === undefined) { this.active = undefined; return; }
    if (!(name in this.config.scenarios)) throw new Error(`unknown scenario: ${name}`);
    this.active = name;
  }

  resolveRequestScenario(headerValue: string | undefined): string | undefined {
    if (headerValue && headerValue in this.config.scenarios) return headerValue;
    return this.active;
  }
}
```

- [ ] **Step 4: Run tests**

```bash
npx vitest run test/scenarios/manager.test.ts
```

Expected: 7 tests pass.

- [ ] **Step 5: Commit**

```bash
git add runtime/src/scenarios runtime/test/scenarios
git commit -m "feat(runtime): scenario manager"
```

---

## Task 17: Override registry + resolver

**Files:**
- Create: `runtime/src/overrides/registry.ts`
- Create: `runtime/src/overrides/resolve.ts`
- Create: `runtime/test/overrides/registry.test.ts`
- Create: `runtime/test/overrides/resolve.test.ts`

- [ ] **Step 1: Write failing tests**

`runtime/test/overrides/registry.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { OverrideRegistry } from '../../src/overrides/registry';
import { parseConfig } from '../../src/config/schema';

describe('OverrideRegistry', () => {
  it('seeds defaults from config.operations and config.scenarios', () => {
    const cfg = parseConfig({
      operations: { 'example#GetUser': { latencyMs: 50 } },
      scenarios: { flaky: { operations: { 'example#GetUser': { failureRate: 1.0, onFailure: { status: 503, body: { code: 'Unavailable' } } } } } },
    });
    const r = new OverrideRegistry(cfg);
    expect(r.get('example#GetUser', undefined)).toMatchObject({ latencyMs: 50 });
    expect(r.get('example#GetUser', 'flaky')).toMatchObject({ failureRate: 1.0 });
  });

  it('runtime set/clear takes precedence over config seed', () => {
    const cfg = parseConfig({ operations: { 'example#GetUser': { latencyMs: 50 } } });
    const r = new OverrideRegistry(cfg);
    r.set('example#GetUser', undefined, { latencyMs: 999 });
    expect(r.get('example#GetUser', undefined)).toEqual({ latencyMs: 999 });
    r.clear('example#GetUser', undefined);
    expect(r.get('example#GetUser', undefined)).toMatchObject({ latencyMs: 50 });
  });
});
```

`runtime/test/overrides/resolve.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { OverrideRegistry } from '../../src/overrides/registry';
import { resolveOverride } from '../../src/overrides/resolve';
import { parseConfig } from '../../src/config/schema';

describe('resolveOverride', () => {
  it('returns the active scenario override when present', () => {
    const cfg = parseConfig({
      operations: { 'example#GetUser': { latencyMs: 10 } },
      scenarios: { x: { operations: { 'example#GetUser': { latencyMs: 999 } } } },
    });
    const r = new OverrideRegistry(cfg);
    const o = resolveOverride(r, cfg, 'example#GetUser', 'x');
    expect(o.latencyMs).toBe(999);
  });

  it('falls back to default override when scenario has none for the op', () => {
    const cfg = parseConfig({
      operations: { 'example#GetUser': { latencyMs: 10 } },
      scenarios: { x: { defaults: { latencyMs: 500 } } },
    });
    const r = new OverrideRegistry(cfg);
    const o = resolveOverride(r, cfg, 'example#GetUser', 'x');
    expect(o.latencyMs).toBe(10);
  });

  it('uses scenario.defaults when neither op-level override exists', () => {
    const cfg = parseConfig({
      defaults: { latencyMs: 5 },
      scenarios: { x: { defaults: { latencyMs: 500 } } },
    });
    const r = new OverrideRegistry(cfg);
    const o = resolveOverride(r, cfg, 'example#OtherOp', 'x');
    expect(o.latencyMs).toBe(500);
  });

  it('uses config.defaults when no scenario active and no op override', () => {
    const cfg = parseConfig({ defaults: { latencyMs: 5, failureRate: 0.1 } });
    const r = new OverrideRegistry(cfg);
    const o = resolveOverride(r, cfg, 'example#X', undefined);
    expect(o).toEqual({ latencyMs: 5, failureRate: 0.1 });
  });
});
```

- [ ] **Step 2: Run to verify failure**

```bash
npx vitest run test/overrides
```

Expected: FAIL.

- [ ] **Step 3: Implement registry**

`runtime/src/overrides/registry.ts`:

```ts
import type { MockConfig, OperationConfigValue } from '../config/schema';

export type Override = OperationConfigValue;

const DEFAULT_KEY = '';

function key(op: string, scenario: string | undefined): string {
  return `${op}\u0000${scenario ?? DEFAULT_KEY}`;
}

export class OverrideRegistry {
  private runtime = new Map<string, Override>();
  private seed = new Map<string, Override>();

  constructor(config: MockConfig) {
    this.reseed(config);
  }

  reseed(config: MockConfig): void {
    this.seed.clear();
    for (const [op, ov] of Object.entries(config.operations)) {
      this.seed.set(key(op, undefined), ov);
    }
    for (const [scenarioName, scenarioCfg] of Object.entries(config.scenarios)) {
      const ops = scenarioCfg.operations ?? {};
      for (const [op, ov] of Object.entries(ops)) {
        this.seed.set(key(op, scenarioName), ov);
      }
    }
  }

  get(op: string, scenario: string | undefined): Override | undefined {
    return this.runtime.get(key(op, scenario)) ?? this.seed.get(key(op, scenario));
  }

  set(op: string, scenario: string | undefined, override: Override): void {
    this.runtime.set(key(op, scenario), override);
  }

  clear(op: string, scenario: string | undefined): void {
    this.runtime.delete(key(op, scenario));
  }

  clearAllRuntime(): void {
    this.runtime.clear();
  }
}
```

- [ ] **Step 4: Implement resolver**

`runtime/src/overrides/resolve.ts`:

```ts
import type { MockConfig } from '../config/schema';
import type { OverrideRegistry, Override } from './registry';

export interface ResolvedOverride {
  latencyMs: number;
  failureRate: number;
  onFailure?: Override['onFailure'];
  body?: unknown;
  error?: string;
  status?: number;
}

export function resolveOverride(
  registry: OverrideRegistry,
  config: MockConfig,
  op: string,
  scenario: string | undefined,
): ResolvedOverride {
  const fromOp = scenario ? registry.get(op, scenario) ?? registry.get(op, undefined) : registry.get(op, undefined);
  const scenarioDefaults = scenario ? config.scenarios[scenario]?.defaults : undefined;

  return {
    latencyMs: fromOp?.latencyMs ?? scenarioDefaults?.latencyMs ?? config.defaults.latencyMs,
    failureRate: fromOp?.failureRate ?? scenarioDefaults?.failureRate ?? config.defaults.failureRate,
    ...(fromOp?.onFailure ? { onFailure: fromOp.onFailure } : {}),
    ...(fromOp?.body !== undefined ? { body: fromOp.body } : {}),
    ...(fromOp?.error ? { error: fromOp.error } : {}),
    ...(fromOp?.status !== undefined ? { status: fromOp.status } : {}),
  };
}
```

- [ ] **Step 5: Run tests**

```bash
npx vitest run test/overrides
```

Expected: 6 tests pass.

- [ ] **Step 6: Commit**

```bash
git add runtime/src/overrides runtime/test/overrides
git commit -m "feat(runtime): override registry with config seed + resolver precedence"
```

---

## Task 18: Seeded RNG and data generator

**Files:**
- Create: `runtime/src/generator/rng.ts`
- Create: `runtime/src/generator/faker.ts`
- Create: `runtime/test/generator/rng.test.ts`
- Create: `runtime/test/generator/faker.test.ts`

- [ ] **Step 1: Write failing tests**

`runtime/test/generator/rng.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { Rng, rngForKey } from '../../src/generator/rng';

describe('Rng', () => {
  it('produces identical sequences from the same seed', () => {
    const a = new Rng(42), b = new Rng(42);
    expect([a.next(), a.next(), a.next()]).toEqual([b.next(), b.next(), b.next()]);
  });

  it('next() yields values in [0, 1)', () => {
    const r = new Rng(1);
    for (let i = 0; i < 100; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('intRange returns inclusive bounds', () => {
    const r = new Rng(7);
    for (let i = 0; i < 100; i++) {
      const v = r.intRange(5, 10);
      expect(v).toBeGreaterThanOrEqual(5);
      expect(v).toBeLessThanOrEqual(10);
    }
  });

  it('rngForKey is deterministic per key', () => {
    expect(rngForKey(1, 'foo').next()).toEqual(rngForKey(1, 'foo').next());
    expect(rngForKey(1, 'foo').next()).not.toEqual(rngForKey(1, 'bar').next());
  });
});
```

`runtime/test/generator/faker.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { generateValue } from '../../src/generator/faker';
import { Rng } from '../../src/generator/rng';
import { shapes } from '../fixtures/simpleService';

describe('generateValue', () => {
  it('produces a structurally valid User', () => {
    const v = generateValue('example#User', shapes, new Rng(1)) as Record<string, unknown>;
    expect(typeof v.userId).toBe('string');
    expect(typeof v.name).toBe('string');
    expect((v.name as string).length).toBeGreaterThanOrEqual(1);
    expect((v.name as string).length).toBeLessThanOrEqual(50);
  });

  it('honors enum constraints', () => {
    const v = generateValue('example#UserStatus', shapes, new Rng(1));
    expect(['ACTIVE', 'INACTIVE']).toContain(v);
  });

  it('honors numeric range constraint', () => {
    for (let i = 0; i < 20; i++) {
      const v = generateValue('example#User', shapes, new Rng(i)) as { age?: number };
      if (v.age !== undefined) {
        expect(v.age).toBeGreaterThanOrEqual(0);
        expect(v.age).toBeLessThanOrEqual(150);
      }
    }
  });

  it('is deterministic for the same seed', () => {
    const a = generateValue('example#User', shapes, new Rng(99));
    const b = generateValue('example#User', shapes, new Rng(99));
    expect(a).toEqual(b);
  });
});
```

- [ ] **Step 2: Run to verify failure**

```bash
npx vitest run test/generator
```

Expected: FAIL.

- [ ] **Step 3: Implement RNG**

`runtime/src/generator/rng.ts`:

```ts
export class Rng {
  private state: number;
  constructor(seed: number) { this.state = (seed >>> 0) || 1; }

  next(): number {
    let t = (this.state += 0x6D2B79F5) >>> 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  intRange(min: number, max: number): number {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  pick<T>(arr: readonly T[]): T {
    if (arr.length === 0) throw new Error('cannot pick from empty array');
    return arr[Math.floor(this.next() * arr.length)]!;
  }

  bool(p = 0.5): boolean {
    return this.next() < p;
  }
}

function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function rngForKey(seed: number, key: string): Rng {
  return new Rng((seed ^ fnv1a(key)) >>> 0);
}
```

- [ ] **Step 4: Implement faker**

`runtime/src/generator/faker.ts`:

```ts
import RandExp from 'randexp';
import type {
  EnumDescriptor, ListDescriptor, MapDescriptor, MemberTraits, ShapeId, ShapeTable,
  StructureDescriptor, UnionDescriptor,
} from '../descriptors/shape';
import { Rng } from './rng';

export function generateValue(shapeId: ShapeId, shapes: ShapeTable, rng: Rng, traits: MemberTraits = {}): unknown {
  const shape = shapes[shapeId];
  if (!shape) return null;
  switch (shape.kind) {
    case 'string':       return genString(traits, rng);
    case 'integer': case 'long':  return genInt(traits, rng);
    case 'float': case 'double':  return genFloat(traits, rng);
    case 'boolean':      return rng.bool();
    case 'timestamp':    return new Date(1700000000000 + rng.intRange(0, 365 * 86400 * 1000)).toISOString();
    case 'blob':         return Buffer.from(genString({ length: { min: 4, max: 16 } }, rng), 'utf8').toString('base64');
    case 'enum':         return rng.pick((shape as EnumDescriptor).members);
    case 'list':         return genList(shape as ListDescriptor, shapes, rng, traits);
    case 'map':          return genMap(shape as MapDescriptor, shapes, rng, traits);
    case 'structure':    return genStructure(shape as StructureDescriptor, shapes, rng);
    case 'union':        return genUnion(shape as UnionDescriptor, shapes, rng);
  }
}

function genString(traits: MemberTraits, rng: Rng): string {
  if (traits.pattern) {
    try {
      const re = new RandExp(traits.pattern);
      re.randInt = (a, b) => rng.intRange(a, b);
      return re.gen();
    } catch { /* fall through */ }
  }
  const min = traits.length?.min ?? 4;
  const max = traits.length?.max ?? Math.max(min, 12);
  const len = rng.intRange(min, max);
  const alpha = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let s = '';
  for (let i = 0; i < len; i++) s += alpha[rng.intRange(0, alpha.length - 1)];
  return s;
}

function genInt(traits: MemberTraits, rng: Rng): number {
  const min = traits.range?.min ?? 0;
  const max = traits.range?.max ?? Math.max(min + 1, 1000);
  return rng.intRange(Math.ceil(min), Math.floor(max));
}

function genFloat(traits: MemberTraits, rng: Rng): number {
  const min = traits.range?.min ?? 0;
  const max = traits.range?.max ?? min + 1000;
  return min + rng.next() * (max - min);
}

function genList(shape: ListDescriptor, shapes: ShapeTable, rng: Rng, traits: MemberTraits): unknown[] {
  const lt = shape.traits?.length ?? traits.length ?? {};
  const min = lt.min ?? 1;
  const max = lt.max ?? Math.max(min, 3);
  const n = rng.intRange(min, max);
  const out: unknown[] = [];
  for (let i = 0; i < n; i++) out.push(generateValue(shape.member.target, shapes, rng, shape.member.traits));
  return out;
}

function genMap(shape: MapDescriptor, shapes: ShapeTable, rng: Rng, traits: MemberTraits): Record<string, unknown> {
  const lt = shape.traits?.length ?? traits.length ?? {};
  const min = lt.min ?? 0;
  const max = lt.max ?? Math.max(min, 3);
  const n = rng.intRange(min, max);
  const out: Record<string, unknown> = {};
  for (let i = 0; i < n; i++) {
    const k = String(generateValue(shape.key.target, shapes, rng, shape.key.traits));
    out[k] = generateValue(shape.value.target, shapes, rng, shape.value.traits);
  }
  return out;
}

function genStructure(shape: StructureDescriptor, shapes: ShapeTable, rng: Rng): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [name, m] of Object.entries(shape.members)) {
    if (m.traits.required || rng.bool(0.7)) {
      out[name] = generateValue(m.target, shapes, rng, m.traits);
    }
  }
  return out;
}

function genUnion(shape: UnionDescriptor, shapes: ShapeTable, rng: Rng): Record<string, unknown> {
  const names = Object.keys(shape.members);
  const k = rng.pick(names);
  const m = shape.members[k]!;
  return { [k]: generateValue(m.target, shapes, rng, m.traits) };
}
```

- [ ] **Step 5: Run tests**

```bash
npx vitest run test/generator
```

Expected: 8 tests pass.

- [ ] **Step 6: Commit**

```bash
git add runtime/src/generator runtime/test/generator
git commit -m "feat(runtime): seeded RNG + shape-driven data generator"
```

---

## Task 19: Examples picker + synthesize orchestrator

**Files:**
- Create: `runtime/src/generator/examples.ts`
- Create: `runtime/src/middleware/synthesize.ts`
- Create: `runtime/test/generator/examples.test.ts`
- Create: `runtime/test/middleware/synthesize.test.ts`

- [ ] **Step 1: Write failing tests**

`runtime/test/generator/examples.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { pickExample } from '../../src/generator/examples';

describe('pickExample', () => {
  const examples = [
    { title: 'a', output: { user: { userId: '1' } } },
    { title: 'b', output: { user: { userId: '2' } } },
    { title: 'c', output: { user: { userId: '3' } } },
  ];

  it('returns one of the examples deterministically', () => {
    const e1 = pickExample(examples, 'req-key');
    const e2 = pickExample(examples, 'req-key');
    expect(e1).toEqual(e2);
  });

  it('different keys may return different examples', () => {
    const seen = new Set<string>();
    for (const k of ['k1','k2','k3','k4','k5','k6','k7','k8','k9','k10']) {
      seen.add(JSON.stringify(pickExample(examples, k)));
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it('returns undefined when no examples provided', () => {
    expect(pickExample([], 'k')).toBeUndefined();
  });
});
```

`runtime/test/middleware/synthesize.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { synthesize } from '../../src/middleware/synthesize';
import { shapes, operations } from '../fixtures/simpleService';

const getUser = operations.find(o => o.id === 'example#GetUser')!;

describe('synthesize', () => {
  it('uses an @examples output when present', () => {
    const op = { ...getUser, examples: [{ output: { user: { userId: 'X', name: 'Example' } } }] };
    const body = synthesize(op, shapes, { seed: 1, requestKey: 'k' });
    expect(body).toEqual({ user: { userId: 'X', name: 'Example' } });
  });

  it('generates random data when no examples', () => {
    const body = synthesize(getUser, shapes, { seed: 1, requestKey: 'k' }) as { user: { name: string } };
    expect(typeof body.user.name).toBe('string');
  });
});
```

- [ ] **Step 2: Run to verify failure**

```bash
npx vitest run test/generator/examples.test.ts test/middleware/synthesize.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Implement examples picker**

`runtime/src/generator/examples.ts`:

```ts
import { rngForKey } from './rng';

export interface Example { title?: string; output?: unknown; error?: { shapeId: string; content: unknown } }

export function pickExample(examples: Example[], requestKey: string): Example | undefined {
  if (examples.length === 0) return undefined;
  const idx = rngForKey(0, requestKey).intRange(0, examples.length - 1);
  return examples[idx];
}
```

- [ ] **Step 4: Implement synthesize**

`runtime/src/middleware/synthesize.ts`:

```ts
import type { OperationDescriptor } from '../descriptors/operation';
import type { ShapeTable } from '../descriptors/shape';
import { generateValue } from '../generator/faker';
import { pickExample } from '../generator/examples';
import { rngForKey } from '../generator/rng';

export interface SynthesizeCtx {
  seed: number;
  requestKey: string;
}

export function synthesize(op: OperationDescriptor, shapes: ShapeTable, ctx: SynthesizeCtx): unknown {
  const example = op.examples ? pickExample(op.examples.filter(e => e.output !== undefined), ctx.requestKey) : undefined;
  if (example?.output !== undefined) return example.output;
  return generateValue(op.output, shapes, rngForKey(ctx.seed, `${op.id}|${ctx.requestKey}`));
}
```

- [ ] **Step 5: Run tests**

```bash
npx vitest run test/generator test/middleware/synthesize.test.ts
```

Expected: 5 tests pass.

- [ ] **Step 6: Commit**

```bash
git add runtime/src/generator/examples.ts runtime/src/middleware/synthesize.ts runtime/test/generator/examples.test.ts runtime/test/middleware/synthesize.test.ts
git commit -m "feat(runtime): @examples picker + synthesize orchestrator"
```

---

## Task 20: Latency middleware

**Files:**
- Create: `runtime/src/middleware/latency.ts`
- Create: `runtime/test/middleware/latency.test.ts`

- [ ] **Step 1: Write failing test**

`runtime/test/middleware/latency.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { applyLatency } from '../../src/middleware/latency';

describe('applyLatency', () => {
  it('resolves immediately when ms <= 0', async () => {
    const start = Date.now();
    await applyLatency(0);
    expect(Date.now() - start).toBeLessThan(50);
  });

  it('waits at least the requested ms', async () => {
    const start = Date.now();
    await applyLatency(100);
    expect(Date.now() - start).toBeGreaterThanOrEqual(95);
  });
});
```

- [ ] **Step 2: Implement**

`runtime/src/middleware/latency.ts`:

```ts
export function applyLatency(ms: number): Promise<void> {
  if (!Number.isFinite(ms) || ms <= 0) return Promise.resolve();
  return new Promise(resolve => setTimeout(resolve, ms));
}
```

- [ ] **Step 3: Run tests**

```bash
npx vitest run test/middleware/latency.test.ts
```

Expected: 2 tests pass.

- [ ] **Step 4: Commit**

```bash
git add runtime/src/middleware/latency.ts runtime/test/middleware/latency.test.ts
git commit -m "feat(runtime): latency middleware"
```

---

## Task 21: createMockServer + Fastify wiring

This is the largest task — it composes all middleware into the request pipeline and exposes the public `createMockServer` API.

**Files:**
- Create: `runtime/src/middleware/types.ts`
- Create: `runtime/src/server/routes.ts`
- Create: `runtime/src/server/create.ts`
- Modify: `runtime/src/index.ts`
- Create: `runtime/test/integration/createMockServer.test.ts`

- [ ] **Step 1: Define runtime context type**

`runtime/src/middleware/types.ts`:

```ts
import type { OperationDescriptor } from '../descriptors/operation';
import type { ShapeTable } from '../descriptors/shape';
import type { MockConfig } from '../config/schema';
import type { OverrideRegistry } from '../overrides/registry';
import type { ScenarioManager } from '../scenarios/manager';
import type { StateStore } from '../state/store';
import type { IdempotencyCache } from '../state/idempotency';

export interface RuntimeContext {
  shapes: ShapeTable;
  operations: OperationDescriptor[];
  operationIndex: Map<string, OperationDescriptor>;
  config: MockConfig;
  overrides: OverrideRegistry;
  scenarios: ScenarioManager;
  state: StateStore;
  idempotency: IdempotencyCache;
}
```

- [ ] **Step 2: Implement route registration**

`runtime/src/server/routes.ts`:

```ts
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { OperationDescriptor } from '../descriptors/operation';
import type { RuntimeContext } from '../middleware/types';
import { checkAuth } from '../middleware/auth';
import { parseBind } from '../middleware/parseBind';
import { validate } from '../middleware/validate';
import { synthesize } from '../middleware/synthesize';
import { applyLatency } from '../middleware/latency';
import { resolveOverride } from '../overrides/resolve';
import { handleCreate, handleRead, handleUpdate, handleDelete, handleList, handlePut } from '../state/lifecycle';
import { validationException, notFound, conflict, resolveModeledError } from '../errors/synthesized';
import { formatModeledError, formatSynthesizedError, type ErrorEnvelope } from '../errors/envelope';
import { Rng } from '../generator/rng';

export function registerOperationRoute(server: FastifyInstance, op: OperationDescriptor, ctx: RuntimeContext): void {
  const path = smithyUriToFastifyPath(op.http.uri);

  server.route({
    method: op.http.method.toUpperCase() as any,
    url: path,
    handler: async (req: FastifyRequest, reply: FastifyReply) => handleRequest(op, ctx, req, reply),
  });
}

function smithyUriToFastifyPath(uri: string): string {
  return uri.replace(/\{([^}+]+)\+?\}/g, ':$1');
}

async function handleRequest(op: OperationDescriptor, ctx: RuntimeContext, req: FastifyRequest, reply: FastifyReply): Promise<void> {
  const headers = req.headers as Record<string, string | string[] | undefined>;

  const authResult = checkAuth(op.auth, ctx.config.auth, headers);
  if (!authResult.ok) return send(reply, authResult.envelope);

  const parsed = parseBind(op, ctx.shapes, {
    pathParams: req.params as Record<string, string>,
    query: req.query as Record<string, string | string[] | undefined>,
    headers,
    body: req.body,
  });
  if (!parsed.ok) return send(reply, validationException(parsed.errors));

  if (ctx.config.validation === 'strict') {
    const errs = validate(op.input, parsed.input, ctx.shapes);
    if (errs.length) return send(reply, validationException(errs));
  } else if (ctx.config.validation === 'warn') {
    const errs = validate(op.input, parsed.input, ctx.shapes);
    if (errs.length) req.log.warn({ op: op.id, errs }, 'validation failed (warn mode)');
  }

  const scenarioHeader = pickHeader(headers, 'x-mock-scenario');
  const scenario = ctx.scenarios.resolveRequestScenario(scenarioHeader);

  const override = resolveOverride(ctx.overrides, ctx.config, op.id, scenario);

  if (override.failureRate > 0) {
    const requestKey = `${op.id}|${JSON.stringify(parsed.input)}`;
    if (new Rng((ctx.config.state.randomSeed ^ hash(requestKey)) >>> 0).next() < override.failureRate) {
      const envelope = buildOverrideError(op, override, ctx);
      await applyLatency(override.latencyMs);
      return send(reply, envelope);
    }
  }

  if (override.error || override.body !== undefined || override.status !== undefined) {
    if (override.error || (override.status !== undefined && override.status >= 400)) {
      const envelope = buildOverrideError(op, override, ctx);
      await applyLatency(override.latencyMs);
      return send(reply, envelope);
    }
    await applyLatency(override.latencyMs);
    reply.status(override.status ?? op.http.code);
    return reply.send(override.body ?? {});
  }

  const lifecycleResult = await runLifecycle(op, ctx, parsed.input);
  let body: unknown;
  let status = op.http.code;
  if (lifecycleResult.kind === 'envelope') return send(reply, lifecycleResult.envelope);
  if (lifecycleResult.kind === 'ok') {
    body = lifecycleResult.body;
    if (lifecycleResult.status !== undefined) status = lifecycleResult.status;
  } else {
    body = synthesize(op, ctx.shapes, {
      seed: ctx.config.state.randomSeed,
      requestKey: `${op.id}|${JSON.stringify(parsed.input)}`,
    });
  }

  await applyLatency(override.latencyMs);
  reply.status(status);
  reply.send(body);
}

type LifecycleResolution =
  | { kind: 'ok'; body: unknown; status?: number }
  | { kind: 'envelope'; envelope: ErrorEnvelope }
  | { kind: 'fallback' };

async function runLifecycle(op: OperationDescriptor, ctx: RuntimeContext, input: Record<string, unknown>): Promise<LifecycleResolution> {
  if (!op.lifecycle) return { kind: 'fallback' };
  const ls = op.lifecycle;
  const r = ls === 'create' ? handleCreate(op, ctx.shapes, ctx.state, input, ctx.idempotency)
        : ls === 'read'   ? handleRead(op, ctx.shapes, ctx.state, input)
        : ls === 'update' ? handleUpdate(op, ctx.shapes, ctx.state, input)
        : ls === 'delete' ? handleDelete(op, ctx.shapes, ctx.state, input)
        : ls === 'list'   ? handleList(op, ctx.shapes, ctx.state, input)
        : ls === 'put'    ? handlePut(op, ctx.shapes, ctx.state, input)
        : null;
  if (!r) return { kind: 'fallback' };
  if (r.kind === 'ok') {
    return { kind: 'ok', body: r.body, ...(r.status !== undefined ? { status: r.status } : {}) };
  }
  if (r.kind === 'notFound') {
    const modeledId = resolveModeledError(op.errors, 'notFound', ctx.shapes);
    if (modeledId) {
      const shape = ctx.shapes[modeledId];
      const code = shape?.kind === 'structure' ? shape.errorTrait?.httpCode ?? 404 : 404;
      return { kind: 'envelope', envelope: formatModeledError({ shapeId: modeledId, httpCode: code, body: { message: `${op.resource} not found` } }) };
    }
    return { kind: 'envelope', envelope: notFound(op.resource ?? '', undefined) };
  }
  if (r.kind === 'conflict') {
    const modeledId = resolveModeledError(op.errors, 'conflict', ctx.shapes);
    if (modeledId) {
      const shape = ctx.shapes[modeledId];
      const code = shape?.kind === 'structure' ? shape.errorTrait?.httpCode ?? 409 : 409;
      return { kind: 'envelope', envelope: formatModeledError({ shapeId: modeledId, httpCode: code, body: { message: `${op.resource} already exists` } }) };
    }
    return { kind: 'envelope', envelope: conflict(op.resource ?? '', undefined) };
  }
  return { kind: 'fallback' };
}

function buildOverrideError(op: OperationDescriptor, override: { error?: string; status?: number; body?: unknown; onFailure?: { error?: string; status?: number; body?: unknown } }, ctx: RuntimeContext): ErrorEnvelope {
  const e = override.error ? { error: override.error, status: override.status, body: override.body } : (override.onFailure ?? { status: 500 });
  if (e.error) {
    const shape = ctx.shapes[e.error];
    const httpCode = (shape?.kind === 'structure' && shape.errorTrait?.httpCode) || e.status || 500;
    return formatModeledError({ shapeId: e.error, httpCode, body: e.body ?? { message: 'configured error' } });
  }
  return formatSynthesizedError({
    code: 'ConfiguredError',
    message: 'configured error',
    status: e.status ?? 500,
    ...(typeof e.body === 'object' && e.body !== null ? { extra: e.body as Record<string, unknown> } : {}),
  });
}

function send(reply: FastifyReply, env: ErrorEnvelope): void {
  reply.status(env.statusCode);
  for (const [k, v] of Object.entries(env.headers)) reply.header(k, v);
  reply.send(env.body);
}

function pickHeader(headers: Record<string, string | string[] | undefined>, name: string): string | undefined {
  const v = headers[name];
  return Array.isArray(v) ? v[0] : v;
}

function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
```

- [ ] **Step 3: Implement createMockServer**

`runtime/src/server/create.ts`:

```ts
import Fastify, { type FastifyInstance } from 'fastify';
import type { OperationDescriptor } from '../descriptors/operation';
import type { ShapeTable } from '../descriptors/shape';
import type { MockConfig } from '../config/schema';
import { OverrideRegistry } from '../overrides/registry';
import { ScenarioManager } from '../scenarios/manager';
import { StateStore } from '../state/store';
import { IdempotencyCache } from '../state/idempotency';
import { registerOperationRoute } from './routes';
import type { RuntimeContext } from '../middleware/types';

export interface MockServerOptions {
  shapes: ShapeTable;
  operations: OperationDescriptor[];
  config: MockConfig;
}

export interface MockServer {
  fastify: FastifyInstance;
  context: RuntimeContext;
  listen(port?: number, host?: string): Promise<{ port: number; host: string }>;
  close(): Promise<void>;
}

export function createMockServer(opts: MockServerOptions): MockServer {
  const fastify = Fastify({ logger: false });
  const operationIndex = new Map<string, OperationDescriptor>();
  for (const op of opts.operations) operationIndex.set(op.id, op);

  const context: RuntimeContext = {
    shapes: opts.shapes,
    operations: opts.operations,
    operationIndex,
    config: opts.config,
    overrides: new OverrideRegistry(opts.config),
    scenarios: new ScenarioManager(opts.config),
    state: new StateStore(),
    idempotency: new IdempotencyCache(),
  };

  for (const op of opts.operations) registerOperationRoute(fastify, op, context);

  return {
    fastify,
    context,
    async listen(port?: number, host?: string) {
      const address = await fastify.listen({ port: port ?? opts.config.server.port, host: host ?? opts.config.server.host });
      const url = new URL(address);
      return { port: Number(url.port), host: url.hostname };
    },
    async close() { await fastify.close(); },
  };
}
```

- [ ] **Step 4: Public exports**

`runtime/src/index.ts` (replace placeholder):

```ts
export const VERSION = '0.0.0';

export type { ShapeTable, ShapeDescriptor, MemberDescriptor } from './descriptors/shape';
export type { OperationDescriptor, OperationTable } from './descriptors/operation';
export type { MockConfig } from './config/schema';
export { parseConfig } from './config/schema';
export { loadConfig } from './config/load';
export { watchConfig } from './config/watch';
export { createMockServer, type MockServer, type MockServerOptions } from './server/create';
```

- [ ] **Step 5: Integration test**

`runtime/test/integration/createMockServer.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createMockServer, type MockServer } from '../../src/server/create';
import { parseConfig } from '../../src/config/schema';
import { shapes, operations } from '../fixtures/simpleService';

describe('createMockServer integration', () => {
  let server: MockServer;
  let baseUrl: string;

  beforeEach(async () => {
    server = createMockServer({ shapes, operations, config: parseConfig({}) });
    const addr = await server.listen(0, '127.0.0.1');
    baseUrl = `http://${addr.host}:${addr.port}`;
  });
  afterEach(async () => { await server.close(); });

  it('CRUD round-trip on User resource', async () => {
    const createRes = await fetch(`${baseUrl}/users`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Alice', age: 30, status: 'ACTIVE' }),
    });
    expect(createRes.status).toBe(200);
    const created = await createRes.json();
    const userId = (created as { user: { userId: string } }).user.userId;
    expect(userId).toBeTruthy();

    const getRes = await fetch(`${baseUrl}/users/${userId}`);
    expect(getRes.status).toBe(200);
    const got = await getRes.json();
    expect((got as { user: { name: string } }).user.name).toBe('Alice');

    const patchRes = await fetch(`${baseUrl}/users/${userId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ age: 31 }),
    });
    expect(patchRes.status).toBe(200);

    const listRes = await fetch(`${baseUrl}/users`);
    expect(listRes.status).toBe(200);
    const list = await listRes.json() as { users: unknown[] };
    expect(list.users).toHaveLength(1);

    const delRes = await fetch(`${baseUrl}/users/${userId}`, { method: 'DELETE' });
    expect([200, 204]).toContain(delRes.status);

    const getAfter = await fetch(`${baseUrl}/users/${userId}`);
    expect(getAfter.status).toBe(404);
    const errBody = await getAfter.json() as { message: string };
    expect(errBody.message).toMatch(/not found/i);
  });

  it('returns 400 for validation failure', async () => {
    const res = await fetch(`${baseUrl}/users`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
    const body = await res.json() as { fieldList: Array<{ path: string }>; code: string };
    expect(body.code).toBe('ValidationException');
    expect(body.fieldList.some(f => f.path === 'name')).toBe(true);
  });
});
```

- [ ] **Step 6: Run tests**

```bash
npx vitest run test/integration/createMockServer.test.ts
npm test
```

Expected: 2 integration tests pass; full suite green.

- [ ] **Step 7: Commit**

```bash
git add runtime/src runtime/test/integration
git commit -m "feat(runtime): createMockServer factory wires middleware into Fastify routes"
```

---

## Task 22: Admin API

**Files:**
- Create: `runtime/src/server/admin.ts`
- Modify: `runtime/src/server/create.ts`
- Create: `runtime/test/integration/admin.test.ts`

- [ ] **Step 1: Write failing test**

`runtime/test/integration/admin.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createMockServer, type MockServer } from '../../src/server/create';
import { parseConfig } from '../../src/config/schema';
import { shapes, operations } from '../fixtures/simpleService';

async function startWithAdmin() {
  const server = createMockServer({
    shapes,
    operations,
    config: parseConfig({
      admin: { enabled: true, port: 0 },
      scenarios: {
        'user-not-found': { operations: { 'example#GetUser': { error: 'example#UserNotFoundException' } } },
      },
    }),
  });
  const main = await server.listen(0, '127.0.0.1');
  const admin = await server.listenAdmin!(0, '127.0.0.1');
  return { server, main: `http://${main.host}:${main.port}`, admin: `http://${admin.host}:${admin.port}` };
}

describe('admin API', () => {
  let s: { server: MockServer; main: string; admin: string };

  beforeEach(async () => { s = await startWithAdmin(); });
  afterEach(async () => { await s.server.close(); });

  it('GET /admin/scenarios lists scenarios with active=null initially', async () => {
    const res = await fetch(`${s.admin}/admin/scenarios`);
    const body = await res.json() as { scenarios: string[]; active: string | null };
    expect(body.scenarios).toContain('user-not-found');
    expect(body.active).toBeNull();
  });

  it('POST /admin/scenarios/active activates a scenario and affects the main server', async () => {
    const create = await fetch(`${s.main}/users`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Alice' }),
    });
    const userId = ((await create.json()) as { user: { userId: string } }).user.userId;

    expect((await fetch(`${s.main}/users/${userId}`)).status).toBe(200);

    const act = await fetch(`${s.admin}/admin/scenarios/active`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'user-not-found' }),
    });
    expect(act.status).toBe(204);

    expect((await fetch(`${s.main}/users/${userId}`)).status).toBe(404);
  });

  it('POST /admin/operations/:opId/override installs and the main server honors it', async () => {
    const ov = await fetch(`${s.admin}/admin/operations/example%23GetUser/override`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: 418, body: { teapot: true } }),
    });
    expect(ov.status).toBe(204);

    const r = await fetch(`${s.main}/users/anything`);
    expect(r.status).toBe(418);
    expect(await r.json()).toEqual({ teapot: true });
  });

  it('GET /admin/state/export and POST /admin/state/import round-trip', async () => {
    await fetch(`${s.main}/users`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Alice' }),
    });
    const exp = await fetch(`${s.admin}/admin/state/export`);
    expect(exp.status).toBe(200);
    const dump = await exp.json();

    const reset = await fetch(`${s.admin}/admin/state/reset`, { method: 'POST' });
    expect(reset.status).toBe(204);

    const list1 = await (await fetch(`${s.main}/users`)).json() as { users: unknown[] };
    expect(list1.users).toHaveLength(0);

    const imp = await fetch(`${s.admin}/admin/state/import?mode=replace`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(dump),
    });
    expect(imp.status).toBe(204);

    const list2 = await (await fetch(`${s.main}/users`)).json() as { users: unknown[] };
    expect(list2.users).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run to verify failure**

```bash
npx vitest run test/integration/admin.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Implement admin server**

`runtime/src/server/admin.ts`:

```ts
import Fastify, { type FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { RuntimeContext } from '../middleware/types';

const OverrideBody = z.object({
  latencyMs: z.number().int().nonnegative().optional(),
  failureRate: z.number().min(0).max(1).optional(),
  status: z.number().int().min(100).max(599).optional(),
  body: z.unknown().optional(),
  error: z.string().optional(),
  onFailure: z.object({
    error: z.string().optional(),
    status: z.number().int().min(100).max(599).optional(),
    body: z.unknown().optional(),
  }).strict().optional(),
}).strict();

export function buildAdminServer(ctx: RuntimeContext): FastifyInstance {
  const app = Fastify({ logger: false });

  app.get('/admin/scenarios', async (_req, reply) => {
    reply.send({ scenarios: ctx.scenarios.listScenarios(), active: ctx.scenarios.getActive() ?? null });
  });

  app.post('/admin/scenarios/active', async (req, reply) => {
    const body = z.object({ name: z.string().nullable() }).parse(req.body);
    try {
      ctx.scenarios.setActive(body.name === null ? undefined : body.name);
      reply.status(204).send();
    } catch (err) {
      reply.status(400).send({ message: (err as Error).message });
    }
  });

  app.post('/admin/operations/:opId/override', async (req, reply) => {
    const opId = decodeURIComponent((req.params as { opId: string }).opId);
    const scenario = (req.query as { scenario?: string }).scenario;
    const parsed = OverrideBody.safeParse(req.body);
    if (!parsed.success) {
      reply.status(400).send({ message: parsed.error.message });
      return;
    }
    if (!ctx.operationIndex.has(opId)) {
      reply.status(404).send({ message: `unknown operation: ${opId}` });
      return;
    }
    ctx.overrides.set(opId, scenario, parsed.data);
    reply.status(204).send();
  });

  app.delete('/admin/operations/:opId/override', async (req, reply) => {
    const opId = decodeURIComponent((req.params as { opId: string }).opId);
    const scenario = (req.query as { scenario?: string }).scenario;
    ctx.overrides.clear(opId, scenario);
    reply.status(204).send();
  });

  app.get('/admin/state/export', async (_req, reply) => {
    reply.send(ctx.state.export());
  });

  app.post('/admin/state/import', async (req, reply) => {
    const mode = ((req.query as { mode?: string }).mode === 'merge' ? 'merge' : 'replace') as 'merge' | 'replace';
    if (typeof req.body !== 'object' || req.body === null) {
      reply.status(400).send({ message: 'body must be a JSON object' });
      return;
    }
    ctx.state.import(req.body as Record<string, Record<string, unknown>>, mode);
    reply.status(204).send();
  });

  app.post('/admin/state/reset', async (_req, reply) => {
    ctx.state.reset();
    reply.status(204).send();
  });

  return app;
}
```

- [ ] **Step 4: Wire admin into createMockServer**

Replace `runtime/src/server/create.ts` with:

```ts
import Fastify, { type FastifyInstance } from 'fastify';
import type { OperationDescriptor } from '../descriptors/operation';
import type { ShapeTable } from '../descriptors/shape';
import type { MockConfig } from '../config/schema';
import { OverrideRegistry } from '../overrides/registry';
import { ScenarioManager } from '../scenarios/manager';
import { StateStore } from '../state/store';
import { IdempotencyCache } from '../state/idempotency';
import { registerOperationRoute } from './routes';
import { buildAdminServer } from './admin';
import type { RuntimeContext } from '../middleware/types';

export interface MockServerOptions {
  shapes: ShapeTable;
  operations: OperationDescriptor[];
  config: MockConfig;
}

export interface MockServer {
  fastify: FastifyInstance;
  context: RuntimeContext;
  listen(port?: number, host?: string): Promise<{ port: number; host: string }>;
  listenAdmin?: (port?: number, host?: string) => Promise<{ port: number; host: string }>;
  close(): Promise<void>;
}

export function createMockServer(opts: MockServerOptions): MockServer {
  const fastify = Fastify({ logger: false });
  const operationIndex = new Map<string, OperationDescriptor>();
  for (const op of opts.operations) operationIndex.set(op.id, op);

  const context: RuntimeContext = {
    shapes: opts.shapes,
    operations: opts.operations,
    operationIndex,
    config: opts.config,
    overrides: new OverrideRegistry(opts.config),
    scenarios: new ScenarioManager(opts.config),
    state: new StateStore(),
    idempotency: new IdempotencyCache(),
  };

  for (const op of opts.operations) registerOperationRoute(fastify, op, context);

  const adminApp = opts.config.admin.enabled ? buildAdminServer(context) : undefined;

  return {
    fastify,
    context,
    async listen(port?: number, host?: string) {
      const address = await fastify.listen({ port: port ?? opts.config.server.port, host: host ?? opts.config.server.host });
      const url = new URL(address);
      return { port: Number(url.port), host: url.hostname };
    },
    ...(adminApp ? {
      listenAdmin: async (port?: number, host?: string) => {
        const address = await adminApp.listen({ port: port ?? opts.config.admin.port, host: host ?? opts.config.admin.host });
        const url = new URL(address);
        return { port: Number(url.port), host: url.hostname };
      },
    } : {}),
    async close() {
      if (adminApp) await adminApp.close();
      await fastify.close();
    },
  };
}
```

- [ ] **Step 5: Run tests**

```bash
npx vitest run test/integration/admin.test.ts
npm test
```

Expected: 4 admin tests pass; full suite green.

- [ ] **Step 6: Commit**

```bash
git add runtime/src/server runtime/test/integration/admin.test.ts
git commit -m "feat(runtime): admin HTTP API for scenarios, overrides, state"
```

---

## Task 23: State persistence (seed + snapshot)

**Files:**
- Create: `runtime/src/server/persistence.ts`
- Modify: `runtime/src/server/create.ts`
- Create: `runtime/test/integration/persistence.test.ts`

- [ ] **Step 1: Write failing test**

`runtime/test/integration/persistence.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMockServer } from '../../src/server/create';
import { parseConfig } from '../../src/config/schema';
import { shapes, operations } from '../fixtures/simpleService';

describe('state persistence', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'smg-persist-')); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('loads state from seed at startup', async () => {
    const seedPath = join(dir, 'seed.json');
    writeFileSync(seedPath, JSON.stringify({
      'example#User': { 'userId=u-seeded': { userId: 'u-seeded', name: 'Seeded' } },
    }));

    const server = createMockServer({
      shapes, operations,
      config: parseConfig({ state: { seed: seedPath } }),
    });
    try {
      const addr = await server.listen(0, '127.0.0.1');
      const r = await fetch(`http://${addr.host}:${addr.port}/users/u-seeded`);
      expect(r.status).toBe(200);
      const body = await r.json() as { user: { name: string } };
      expect(body.user.name).toBe('Seeded');
    } finally {
      await server.close();
    }
  });

  it('writes snapshot on close', async () => {
    const snapPath = join(dir, 'state.json');
    const server = createMockServer({
      shapes, operations,
      config: parseConfig({ state: { snapshot: snapPath } }),
    });
    const addr = await server.listen(0, '127.0.0.1');
    await fetch(`http://${addr.host}:${addr.port}/users`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Alice' }),
    });
    await server.close();

    expect(existsSync(snapPath)).toBe(true);
    const dump = JSON.parse(readFileSync(snapPath, 'utf8'));
    expect(Object.keys(dump['example#User']).length).toBe(1);
  });
});
```

- [ ] **Step 2: Run to verify failure**

```bash
npx vitest run test/integration/persistence.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Implement persistence helpers**

`runtime/src/server/persistence.ts`:

```ts
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { StateStore } from '../state/store';

export function loadSeed(path: string | undefined, store: StateStore): void {
  if (!path || !existsSync(path)) return;
  const data = JSON.parse(readFileSync(path, 'utf8'));
  store.import(data, 'merge');
}

export function writeSnapshot(path: string | undefined, store: StateStore): void {
  if (!path) return;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(store.export(), null, 2));
}
```

- [ ] **Step 4: Wire into createMockServer**

In `runtime/src/server/create.ts`:

1. Add import: `import { loadSeed, writeSnapshot } from './persistence';`
2. After constructing `context`, add: `loadSeed(opts.config.state.seed, context.state);`
3. In `close()`, before `fastify.close()`, add: `writeSnapshot(opts.config.state.snapshot, context.state);`

The full updated `close` becomes:

```ts
async close() {
  writeSnapshot(opts.config.state.snapshot, context.state);
  if (adminApp) await adminApp.close();
  await fastify.close();
},
```

- [ ] **Step 5: Run tests**

```bash
npx vitest run test/integration/persistence.test.ts
npm test
```

Expected: 2 persistence tests pass; full suite green.

- [ ] **Step 6: Commit**

```bash
git add runtime/src/server/persistence.ts runtime/src/server/create.ts runtime/test/integration/persistence.test.ts
git commit -m "feat(runtime): seed loading + snapshot on shutdown"
```

---

## Task 24: Hot reload wiring

**Files:**
- Modify: `runtime/src/server/create.ts`
- Modify: `runtime/src/index.ts`
- Create: `runtime/test/integration/hotReload.test.ts`

- [ ] **Step 1: Write failing test**

`runtime/test/integration/hotReload.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMockServer, type MockServer } from '../../src/server/create';
import { loadConfig } from '../../src/config/load';
import { shapes, operations } from '../fixtures/simpleService';

describe('hot reload', () => {
  let dir: string;
  let server: MockServer | undefined;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'smg-hr-')); });
  afterEach(async () => { if (server) await server.close(); rmSync(dir, { recursive: true, force: true }); });

  it('config file changes update overrides without restart', async () => {
    const cfgPath = join(dir, 'mock.yaml');
    writeFileSync(cfgPath, 'server:\n  hotReload: true\noperations:\n  example#GetUser:\n    latencyMs: 0\n');
    const config = loadConfig(cfgPath);

    server = createMockServer({ shapes, operations, config, configPath: cfgPath });
    const addr = await server.listen(0, '127.0.0.1');
    const url = `http://${addr.host}:${addr.port}`;

    const c = await fetch(`${url}/users`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Alice' }),
    });
    const id = ((await c.json()) as { user: { userId: string } }).user.userId;

    expect((await fetch(`${url}/users/${id}`)).status).toBe(200);

    writeFileSync(cfgPath, 'server:\n  hotReload: true\noperations:\n  example#GetUser:\n    status: 500\n    body: { code: "Boom" }\n');

    await new Promise(r => setTimeout(r, 400));

    const r = await fetch(`${url}/users/${id}`);
    expect(r.status).toBe(500);
  });
});
```

- [ ] **Step 2: Add `configPath` option and watcher**

Replace `runtime/src/server/create.ts` with the version below. The diff vs Task 23: add `configPath?: string` to `MockServerOptions`, wire `watchConfig`, and tear it down in `close()`.

```ts
import Fastify, { type FastifyInstance } from 'fastify';
import type { OperationDescriptor } from '../descriptors/operation';
import type { ShapeTable } from '../descriptors/shape';
import type { MockConfig } from '../config/schema';
import { OverrideRegistry } from '../overrides/registry';
import { ScenarioManager } from '../scenarios/manager';
import { StateStore } from '../state/store';
import { IdempotencyCache } from '../state/idempotency';
import { registerOperationRoute } from './routes';
import { buildAdminServer } from './admin';
import { loadSeed, writeSnapshot } from './persistence';
import { watchConfig, type ConfigWatcher } from '../config/watch';
import type { RuntimeContext } from '../middleware/types';

export interface MockServerOptions {
  shapes: ShapeTable;
  operations: OperationDescriptor[];
  config: MockConfig;
  configPath?: string;
}

export interface MockServer {
  fastify: FastifyInstance;
  context: RuntimeContext;
  listen(port?: number, host?: string): Promise<{ port: number; host: string }>;
  listenAdmin?: (port?: number, host?: string) => Promise<{ port: number; host: string }>;
  close(): Promise<void>;
}

export function createMockServer(opts: MockServerOptions): MockServer {
  const fastify = Fastify({ logger: false });
  const operationIndex = new Map<string, OperationDescriptor>();
  for (const op of opts.operations) operationIndex.set(op.id, op);

  const context: RuntimeContext = {
    shapes: opts.shapes,
    operations: opts.operations,
    operationIndex,
    config: opts.config,
    overrides: new OverrideRegistry(opts.config),
    scenarios: new ScenarioManager(opts.config),
    state: new StateStore(),
    idempotency: new IdempotencyCache(),
  };

  loadSeed(opts.config.state.seed, context.state);

  for (const op of opts.operations) registerOperationRoute(fastify, op, context);

  const adminApp = opts.config.admin.enabled ? buildAdminServer(context) : undefined;

  let watcher: ConfigWatcher | undefined;
  if (opts.config.server.hotReload && opts.configPath) {
    watcher = watchConfig(opts.configPath);
    watcher.on('change', (newCfg) => {
      context.config = newCfg;
      context.overrides.reseed(newCfg);
      context.scenarios.updateConfig(newCfg);
    });
    watcher.on('error', (err) => {
      fastify.log.warn({ err: err.message }, 'config reload failed');
    });
  }

  return {
    fastify,
    context,
    async listen(port?: number, host?: string) {
      const address = await fastify.listen({ port: port ?? opts.config.server.port, host: host ?? opts.config.server.host });
      const url = new URL(address);
      return { port: Number(url.port), host: url.hostname };
    },
    ...(adminApp ? {
      listenAdmin: async (port?: number, host?: string) => {
        const address = await adminApp.listen({ port: port ?? opts.config.admin.port, host: host ?? opts.config.admin.host });
        const url = new URL(address);
        return { port: Number(url.port), host: url.hostname };
      },
    } : {}),
    async close() {
      if (watcher) await watcher.close();
      writeSnapshot(opts.config.state.snapshot, context.state);
      if (adminApp) await adminApp.close();
      await fastify.close();
    },
  };
}
```

- [ ] **Step 3: Run test**

```bash
npx vitest run test/integration/hotReload.test.ts
npm test
```

Expected: hot-reload test passes; full suite green.

- [ ] **Step 4: Commit**

```bash
git add runtime/src/server/create.ts runtime/test/integration/hotReload.test.ts
git commit -m "feat(runtime): hot reload of config file into overrides + scenarios"
```

---

## Task 25: End-to-end smoke for scenarios

**Files:**
- Create: `runtime/test/integration/scenarios.test.ts`

- [ ] **Step 1: Write the e2e test**

`runtime/test/integration/scenarios.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createMockServer, type MockServer } from '../../src/server/create';
import { parseConfig } from '../../src/config/schema';
import { shapes, operations } from '../fixtures/simpleService';

describe('scenarios via X-Mock-Scenario header', () => {
  let server: MockServer;
  let url: string;

  beforeEach(async () => {
    server = createMockServer({
      shapes, operations,
      config: parseConfig({
        scenarios: {
          flaky: { defaults: { latencyMs: 0 }, operations: { 'example#GetUser': { failureRate: 1.0, onFailure: { status: 503, body: { code: 'Unavailable' } } } } },
          'user-not-found': { operations: { 'example#GetUser': { error: 'example#UserNotFoundException' } } },
        },
      }),
    });
    const addr = await server.listen(0, '127.0.0.1');
    url = `http://${addr.host}:${addr.port}`;

    await fetch(`${url}/users`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Alice', userId: 'u-1' }),
    });
  });
  afterEach(async () => { await server.close(); });

  it('default flow returns 200', async () => {
    expect((await fetch(`${url}/users/u-1`)).status).toBe(200);
  });

  it('X-Mock-Scenario: flaky returns the configured failure', async () => {
    const r = await fetch(`${url}/users/u-1`, { headers: { 'x-mock-scenario': 'flaky' } });
    expect(r.status).toBe(503);
    expect(await r.json()).toMatchObject({ code: 'Unavailable' });
  });

  it('X-Mock-Scenario: user-not-found returns the modeled error', async () => {
    const r = await fetch(`${url}/users/u-1`, { headers: { 'x-mock-scenario': 'user-not-found' } });
    expect(r.status).toBe(404);
    expect(r.headers.get('x-amzn-errortype')).toBe('UserNotFoundException');
  });

  it('unknown scenario header is ignored (default behavior)', async () => {
    expect((await fetch(`${url}/users/u-1`, { headers: { 'x-mock-scenario': 'wat' } })).status).toBe(200);
  });
});
```

- [ ] **Step 2: Run test**

```bash
npx vitest run test/integration/scenarios.test.ts
npm test
```

Expected: 4 scenario tests pass; full suite green.

- [ ] **Step 3: Commit**

```bash
git add runtime/test/integration/scenarios.test.ts
git commit -m "test(runtime): end-to-end scenario activation via X-Mock-Scenario header"
```

---

## Final verification

- [ ] **Run typecheck and the full suite**

```bash
cd /Users/natarajankannan/src/smithy-mock-generator/runtime
npm run typecheck && npm test
```

Expected: typecheck clean; ~50 tests passing.

- [ ] **Build the package**

```bash
npm run build
```

Expected: `dist/` populated with `.js` + `.d.ts` files.

- [ ] **Verify exports**

```bash
node -e "console.log(Object.keys(require('./dist/index.js')))"
```

Expected output includes: `VERSION`, `parseConfig`, `loadConfig`, `watchConfig`, `createMockServer`.

---

## Summary of public API

This plan delivers `@smithy-mock-generator/runtime` v0.0.0 with the following public surface:

- `createMockServer({ shapes, operations, config, configPath? })` — returns `{ listen, listenAdmin?, close, fastify, context }`
- `parseConfig(unknown)` and `loadConfig(path)` for config parsing
- `watchConfig(path)` for hot reload
- TypeScript types: `ShapeTable`, `OperationTable`, `MockConfig`

The runtime is self-testing via `test/fixtures/simpleService.ts` and validates every milestone of the spec: middleware chain, stateful CRUD, validation, scenarios, overrides, admin API, persistence, hot reload, deterministic data generation.

The next plan (`2026-05-XX-smithy-mock-generator-plugin.md`) will cover the JVM/Kotlin plugin that produces the shape and operation descriptor tables this runtime consumes.
