# Smithy Mock Generator — Design

**Status:** Approved (brainstorming complete)
**Date:** 2026-05-05

## Goal

A Smithy plugin that, given a set of Smithy model files, generates a runnable TypeScript/Node.js mock server. The mock server is **stateful** (creates/reads/updates/deletes are remembered in memory and behave like a CRUD store) and **runtime-configurable** (response overrides, error injection, latency, named scenarios) without regeneration.

## Non-goals (v1)

- Non-HTTP protocols (gRPC, MQTT, etc.)
- Smithy protocols other than `restJson1` (no `awsJson1_x`, no `rpcv2Cbor`)
- Streaming request or response bodies (`@streaming`)
- Blob `@httpPayload` / file upload
- `@waiters` evaluation
- TLS termination (assume reverse proxy)
- Persistence beyond local JSON files (no real database)

## High-level architecture

Two artifacts ship from this repo:

1. **`smithy-mock-generator`** — a JVM Smithy plugin written in Kotlin. Distributed via Maven Central. Registered in a user's `smithy-build.json` under `plugins`, runs during `smithy build`, emits a TypeScript Node project under `build/smithyprojections/<projection>/<service>/mock-server/`.
2. **`@smithy-mock-generator/runtime`** — a TypeScript npm package. The generated code depends on it. Contains the framework-agnostic core: middleware chain, state store, scenario manager, config loader, admin API, data generator, error formatter. Generated code stays small and stable; bug fixes ship as a runtime version bump.

### Repo layout

```
smithy-mock-generator/
  plugin/                    # Kotlin Smithy plugin
    build.gradle.kts
    src/main/kotlin/...
    src/main/resources/META-INF/smithy/
      manifest               # registers the @mock#stateful trait model
      mock.smithy            # trait definitions
  runtime/                   # @smithy-mock-generator/runtime (TypeScript)
    package.json
    src/...
  examples/                  # sample Smithy models + golden generated output
  docs/
    superpowers/specs/       # this document and successors
```

## Decisions and rationale

| # | Decision | Rationale |
|---|----------|-----------|
| 1 | Generated server is TypeScript/Node.js | User pick; matches Smithy-typescript client ecosystem |
| 2 | Mock semantics: stateful CRUD + runtime config | Real product, not a toy |
| 3 | Wire protocol: `restJson1` only | Most common; cleanly modeled via `@http` traits |
| 4 | Plugin host: JVM (Kotlin), canonical Smithy plugin | Users already need JVM for `smithy-typescript` codegen; plugs into existing `smithy-build.json` |
| 5 | Resource handling: strict lifecycles + opt-in `@mock#stateful` for custom ops | Honors Smithy resource model; clean escape hatch for custom ops without auto-magical heuristics |
| 6 | Runtime config: file + hot reload + admin HTTP API + named scenarios | Covers iterative dev, programmatic test setup, and per-request-scenario testing |
| 7 | Output: runnable + embeddable (`createMockServer` factory) | Same package serves CLI use and in-process test embedding |
| 8 | Data generation: `@examples` first, then deterministic seeded random | Modeler's intent first; reproducible tests as fallback |
| 9 | Auth: configurable per scheme, default `presence` | Sensible default that catches "forgot credentials" bugs without forcing real tokens |
| 10 | Persistence: optional seed file + optional snapshot-on-shutdown | Authoring path: run server → populate state → export snapshot → use as next seed |
| 11 | Web framework: Fastify | Schema-friendly, fast, TS-first |
| 12 | Validation: strict by default, configurable (`strict | warn | off`) | Real Smithy servers reject bad requests; escape hatch for legacy clients |
| α | Codegen technique: Smithy `CodeWriter` | Standard Smithy idiom; `smithy-typescript` is reference |
| β | Request lifecycle: middleware chain | Each stage independent and testable; idiomatic in Fastify |

## Plugin internals (Kotlin)

The plugin extends `SmithyBuildPlugin`. Three phases run per `execute()`:

### 1. Discovery

Walk the model. For the configured service shape:

- Collect all bound operations.
- Classify each operation:
  - **Resource lifecycle op** — the operation appears under a resource shape's `create` / `read` / `update` / `delete` / `list` / `put` slot.
  - **`@mock#stateful` standalone op** — operation has the trait, which declares its target resource shape and one of `read | write | delete`.
  - **Stateless standalone op** — anything else; will return `@examples` or generated data only.
- Resolve resource identifiers via `@resourceIdentifier` traits.
- Resolve auth schemes from `@auth` and the service-level auth list.
- Resolve `@paginated` config per operation.

### 2. Symbol & metadata generation

For each shape reachable from the service:

- **TS `SymbolProvider`** — one TS type per Smithy structure / union / enum, mapped to a file under `src/types/`. Mirrors `smithy-typescript`'s naming conventions so output is familiar.
- **Runtime shape descriptor table** — a JSON-serializable table (emitted as `src/shapes.ts`, exporting a `const`) describing every shape: kind, members, member traits (`@required`, `@length`, `@range`, `@pattern`, `@idempotencyToken`, etc.), target shape ids, error membership, HTTP bindings (`@http`, `@httpLabel`, `@httpQuery`, `@httpHeader`, `@httpPayload`, `@httpResponseCode`). The runtime consumes this for validation, generation, and HTTP wiring.

### 3. Emission via `CodeWriter`

Files written:

| Path | Contents |
|------|----------|
| `src/types/<Shape>.ts` | TS interface / enum / union for each reachable shape |
| `src/shapes.ts` | The shape descriptor table (data) |
| `src/operations/<OpName>.ts` | Per-operation descriptor: id, http binding, input/output/error shape ids, optional resource + lifecycle |
| `src/index.ts` | Exports `createMockServer(config?)`; CLI shim runs it when `require.main === module` |
| `package.json` | Name from plugin config; deps on `@smithy-mock-generator/runtime`, `fastify` |
| `tsconfig.json` | Standard TS config targeting Node 20 |
| `README.md` | How to run, how to configure, how to embed |
| `mock-config.example.yaml` | Commented example of the runtime config |

### Custom trait: `@mock#stateful`

Defined in a small Smithy model file shipped inside the plugin JAR (under `META-INF/smithy/mock.smithy`, registered in `META-INF/smithy/manifest`). Shape:

```smithy
namespace mock

@trait(selector: "operation")
structure stateful {
    @required
    resource: String          // shape id of the target resource

    @required
    action: StatefulAction
}

@private
enum StatefulAction {
    READ
    WRITE
    DELETE
}
```

### Plugin config (in `smithy-build.json`)

```json
{
  "plugins": {
    "mock-server": {
      "service": "com.example#Weather",
      "packageName": "@example/weather-mock",
      "packageVersion": "0.1.0",
      "validateConfig": ["mock-config.yaml", "mock-config.staging.yaml"]
    }
  }
}
```

`service` is required when the model has more than one service. `packageName` and `packageVersion` flow into the generated `package.json`. `validateConfig` is an optional list of runtime-config files validated at build time against the model — references to non-modeled errors fail the build.

## Generated package

```
package.json              # name + version from plugin config; deps on runtime + fastify
tsconfig.json
README.md
src/
  index.ts                # exports createMockServer; CLI shim
  shapes.ts               # shape descriptor table (generated data)
  operations/
    GetUser.ts
    CreateUser.ts
    ListUsers.ts
    ...
  types/
    User.ts
    UserStatus.ts
    ...
mock-config.example.yaml
```

`src/index.ts`, abbreviated:

```ts
import { createMockServer as createServer, MockConfig } from '@smithy-mock-generator/runtime';
import { shapes } from './shapes';
import * as ops from './operations';

export function createMockServer(config?: MockConfig) {
  return createServer({ shapes, operations: Object.values(ops), config });
}

if (require.main === module) {
  createMockServer().then(s => s.listen());
}
```

### Consumption modes

- **Standalone:** `cd mock-server && npm install && npm start` — reads `./mock-config.yaml` if present, listens on the configured port.
- **Embedded:** `import { createMockServer } from '@example/weather-mock'` — call `server.listen({ port: 0 })` for a random port; tear down between tests.

## Runtime: middleware chain

Every request flows through these stages, in order. Each stage is independent and individually testable.

```
incoming request
    │
    ▼
[1] route-match            Fastify dispatches to the operation by @http binding
    │
    ▼
[2] auth                   Honor @auth scheme per config (ignore | presence | value-match)
    │                      Fail → 401/403 with restJson1 error envelope
    ▼
[3] parse + bind           Decode @httpLabel, @httpQuery, @httpHeader, @httpPayload, body
    │                      into a typed input object using the shape descriptor table
    ▼
[4] validate               Walk the shape descriptor; enforce required/length/range/pattern/etc.
    │                      Fail → 400 ValidationException (when validation: strict)
    ▼
[5] scenario resolver      Read X-Mock-Scenario header (or default scenario from config)
    │                      Set ctx.scenario; downstream stages consult it
    ▼
[6] override resolver      Look up (operation, scenario) in the override registry
    │                      If matched: short-circuit to [9] with configured response/error/latency
    ▼
[7] state engine           For lifecycle ops: hit the in-memory store
    │                        - create:  insert keyed by @resourceIdentifier; honor @idempotencyToken
    │                        - read:    lookup or → modeled NotFound error
    │                        - update:  merge or replace
    │                        - delete:  remove
    │                        - list:    page through (honors @paginated cursor/limit)
    │                        - put:     idempotent upsert
    │                      For @mock#stateful custom ops: dispatch to read/write/delete primitive
    │                      For un-annotated standalone ops: skip to [8]
    ▼
[8] response synthesizer   If state didn't produce a body: pick from @examples (deterministic
    │                      by request hash) else generate from shape descriptor with seeded faker.
    │                      Apply @httpResponseCode etc.
    ▼
[9] latency injector       Sleep configured duration before returning
    │
    ▼
outgoing response
```

### State engine

- Backing store: `Map<resourceShapeId, Map<identifierKey, record>>`.
- Identifier extracted via `@resourceIdentifier` member bindings on the operation input.
- List paging: deterministic base64 cursor encoding `{ offset: number }`; default page size 20; respects `@paginated` `pageSize` / `items` mapping.
- Idempotency: ops with an `@idempotencyToken` member dedupe on `(resource, token)` for 5 minutes; replays return the original record.
- Conflicts: create with a duplicate identifier returns the resource's modeled conflict error if one exists, else a synthesized 409.

### Override registry

The admin API and the config file both write into a single in-memory override registry:

```ts
type OverrideKey = { operationId: string; scenario: string };  // scenario "" = default
type Override = {
  status?: number;             // override success status code
  body?: unknown;              // override success body (validated against output shape)
  error?: { shapeId?: string; status?: number; body?: unknown };
  latencyMs?: number;
  failureRate?: number;        // 0..1; per-request roll. On hit, the `error` field is returned;
                               // if no `error` is configured, a synthesized 500 is returned.
};
```

A scenario is a labeled bundle of overrides. Activating a scenario flips which overrides resolve. Resolution precedence per request: operation-in-active-scenario → operation-in-default-scenario → no override.

### Synthesized error envelope

When the runtime needs to return an error that has no modeled shape (validation failures, fallback NotFound/conflict, fallback failure-rate hits), it serializes the restJson1 envelope as:

```
HTTP/1.1 <status>
content-type: application/json
x-amzn-errortype: <ErrorTypeName>

{ "message": "<human-readable message>", "code": "<ErrorTypeName>" }
```

Modeled errors serialize the user-defined error shape and set `x-amzn-errortype` to the shape's id.

## Runtime config

YAML (default) or JSON. Default path `./mock-config.yaml`; override via `--config` flag or `MOCK_CONFIG` env var. Watched for changes when `server.hotReload: true`.

```yaml
server:
  port: 8080
  host: 127.0.0.1
  hotReload: true

state:
  seed: ./seed.json           # optional, loaded once at startup
  snapshot: ./state.json      # optional, written on graceful shutdown
  randomSeed: 42              # for deterministic data generation

validation: strict             # strict | warn | off

auth:
  smithy.api#httpBearerAuth: presence
  smithy.api#httpApiKeyAuth:
    mode: value-match
    accept: ["test-key-1", "test-key-2"]

admin:
  enabled: true
  port: 8081

defaults:
  latencyMs: 0
  failureRate: 0.0

operations:
  com.example#GetUser:
    latencyMs: 50
  com.example#CreateUser:
    failureRate: 0.1
    onFailure:
      error: com.example#ThrottlingException

scenarios:
  user-not-found:
    operations:
      com.example#GetUser:
        error: com.example#ResourceNotFoundException
  flaky-network:
    defaults:
      latencyMs: 2000
      failureRate: 0.5
```

### Admin HTTP API (when `admin.enabled`)

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/admin/scenarios` | List defined scenarios + active scenario |
| `POST` | `/admin/scenarios/active` | Set active scenario: `{ "name": "<scenario>" }` (or `null` to clear) |
| `POST` | `/admin/operations/:opId/override` | Install a one-off override |
| `DELETE` | `/admin/operations/:opId/override` | Clear it |
| `GET` | `/admin/state/export` | Dump current state as JSON (for promoting to a seed file) |
| `POST` | `/admin/state/import` | Load state; query param `mode=merge|replace` |
| `POST` | `/admin/state/reset` | Wipe state, optionally re-apply seed |

Admin runs on a separate port to make it trivially firewall-able in shared environments.

## Errors

Sources, in priority order:

1. **Configured error injection** (override or scenario). The plugin validates at *generation time* that any error referenced in the config is in the operation's `@errors` list, or is given as a raw `{ status, body }`. A config that names a non-modeled error fails the build. Note: build-time validation only covers config files passed to the plugin via the `configValidate` plugin option (a path or list of paths). Runtime config files supplied at server start, and admin-API overrides, are validated by the runtime — invalid references log a warning and are ignored.
2. **State engine outcomes**:
   - `read` of missing resource → use the first error in the operation's `@errors` list whose shape id matches the regex `(?i)(NotFound|DoesNotExist|Missing)`. If none, synthesize a 404.
   - `create` of duplicate identifier → use the first error matching `(?i)(Conflict|AlreadyExists|Duplicate)`. If none, synthesize a 409.
3. **Validation failures** → synthesized `ValidationException` (status 400) with a `fieldList` array of `{ path, message }` entries.

All error responses use the restJson1 envelope described under "Synthesized error envelope" above. Modeled errors serialize the modeled shape; synthesized errors use the fallback `{ message, code }` body.

## Data generation

When the state engine doesn't produce a body and no override applies:

1. **`@examples` first** — if the operation has an `@examples` trait with `output`, pick one deterministically by hashing the request (so the same request returns the same example). Result is validated against the shape; a broken example fails loudly rather than serving silently.
2. **Generated otherwise** — a `faker`-like generator seeded from `state.randomSeed`:
   - **string** — respects `@length`, `@pattern` (best-effort regex generation via a small regex-to-sample library), `@enum` / enum shape (random choice from members)
   - **numeric** — respects `@range`
   - **list/map** — respects `@length` for size; recurses for elements
   - **structure** — recurses; fills `@required` always; randomly includes optional members
   - **timestamp** — deterministic value derived from `(seed, shape-id, member-name)` so a given field returns the same value within a run
   - **union** — picks a member deterministically by `(seed, shape-id)`

## Edge cases — explicit handling

| Case | Behavior |
|------|----------|
| `@paginated` list op | Honor `inputToken` / `outputToken` / `pageSize` / `items`. Cursor: base64(`{offset:N}`). Default page size 20. |
| `@idempotencyToken` | Dedupe on `(resource, token)` for 5 minutes; replay returns original. |
| `@httpResponseCode` member | Set status from response member value. |
| `@httpPayload` (non-blob) | Bound to a single member; that member is the entire body. |
| `@streaming` | v1: warn at generation, return placeholder. |
| Multiple services in model | `service` config field disambiguates; required when >1. |
| Operation with no `@examples` and unmodeled errors | Generated response data; for errors, synthesized restJson1 envelopes. |

## Testing strategy

### Plugin (Kotlin)

1. **Unit tests** — discovery walker, symbol provider, shape descriptor builder. Small Smithy fixtures, assert structure of produced descriptors.
2. **Generation golden tests** — `examples/*.smithy` paired with expected `__generated__/` trees. `smithy build` runs against the fixture, output diffed against golden. `--update-goldens` flag updates them.
3. **End-to-end tests** — for one or two non-trivial fixtures, also boot the generated server and exercise wire behavior over HTTP.

### Runtime (TypeScript)

1. **Unit tests** (Vitest) — each middleware stage tested in isolation.
2. **Integration tests** — hand-crafted shape + operation tables mounted into the runtime; full HTTP round-trips. Lets the runtime evolve without the JVM in the loop.
3. **Generated-server tests** — one committed example generated package serves as a sanity check that runtime + real generation output work together.

### TDD discipline

Per the superpowers test-driven-development skill, each task in the implementation plan starts with failing tests before code.

### CI

- **Plugin job** — Gradle, JDK 17, runs unit + golden tests.
- **Runtime job** — pnpm/npm, Node 20+, runs Vitest.
- **End-to-end job** — builds the plugin, regenerates the example, runs the example's tests. Catches version skew between halves.

## Open questions deferred to implementation

- Exact Smithy CLI version pinned for fixtures (decide during plan).
- Choice of regex-to-sample library for `@pattern` (`randexp` is the obvious candidate; verify it's maintained).
- Whether `tsconfig.json` in generated output should `extends` a published base config or be self-contained.
- Snapshot file format versioning strategy.

These do not affect the architecture and will be resolved during planning / implementation.
