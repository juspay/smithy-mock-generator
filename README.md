# smithy-mock-generator

Generate a runnable, stateful TypeScript mock server from a [Smithy](https://smithy.io) model. Wire-protocol compatible with `restJson1`. The generated server keeps in-memory CRUD state, validates inputs against shape traits, supports per-request scenarios via headers, and exposes an admin HTTP API for runtime overrides.

```
Smithy model  ──▶  Kotlin plugin  ──▶  TypeScript Node project  ──▶  HTTP mock server
                  (smithy build)        (depends on runtime)         (Fastify, stateful)
```

## Status

| Artifact | What it is | Tag |
|---|---|---|
| [`runtime/`](runtime/) | `@smithy-mock-generator/runtime` — the framework-agnostic Node runtime the generated code links against | [`runtime-v0.0.1`](https://github.com/juspay/smithy-mock-generator/tree/runtime-v0.0.1) |
| [`plugin/`](plugin/) | The Kotlin Smithy plugin that emits TypeScript descriptors + project skeleton | [`plugin-v0.0.0`](https://github.com/juspay/smithy-mock-generator/tree/plugin-v0.0.0) |
| [`examples/user-mock/`](examples/user-mock/) | A runnable end-to-end example tying the two together over HTTP | [`example-v0.0.0`](https://github.com/juspay/smithy-mock-generator/tree/example-v0.0.0) |

CI runs all three pieces — runtime tests, plugin tests, and the user-mock e2e — on every push (`.github/workflows/ci.yml`).

## What you get

A request flowing through the generated server passes through this middleware chain (each stage independently testable in `runtime/`):

1. **route-match** — Fastify dispatches by `@http` binding
2. **auth** — `@auth` per scheme, configurable as `ignore` / `presence` / `value-match`
3. **parse + bind** — decodes `@httpLabel` / `@httpQuery` / `@httpHeader` / `@httpPayload`
4. **validate** — `@required` / `@length` / `@range` / `@pattern` / enum membership (`strict` | `warn` | `off`)
5. **scenario resolver** — `X-Mock-Scenario` header or globally-active scenario
6. **override resolver** — admin-injected or config-file overrides (status, body, error, latency, failure rate)
7. **state engine** — in-memory CRUD store with `@resourceIdentifier`, `@idempotencyToken`, `@paginated` cursor
8. **response synthesizer** — `@examples` first, then deterministic seeded faker
9. **latency injector** — configurable per-operation or per-scenario delay

The state store, scenario manager, override registry, and admin API are all in `runtime/`. The plugin only emits the descriptor tables and project skeleton — runtime upgrades ship as a runtime version bump without re-generating.

## Quick start — try the canned example

```bash
git clone git@github.com:juspay/smithy-mock-generator.git
cd smithy-mock-generator
bash examples/user-mock/e2e/run-e2e.sh
```

This packs the runtime, runs `gradle smithyBuild` against `examples/user-mock/model/main.smithy`, installs the generated package using the locally-packed runtime tarball, boots the server on a random port with admin enabled, runs the HTTP smoke suite (CRUD + validation + admin scenarios), and tears down. ~15s on a warm cache.

## Generate against your own Smithy model

The fastest path is to copy the user-mock example and edit:

```bash
cp -r examples/user-mock examples/my-service
$EDITOR examples/my-service/model/main.smithy        # your model
$EDITOR examples/my-service/smithy-build.json        # service id, packageName, packageVersion
cd examples/my-service && ./gradlew smithyBuild
```

The generator writes a TypeScript Node project under `build/smithyprojections/<rootProject>/source/mock-server/`. `package.json`, `tsconfig.json`, `index.ts`, the descriptor tables, and per-shape TS types are all produced.

To run the generated server, `npm pack` the runtime first (the example repo can't yet pull from npm), drop the resulting tarball next to the generated `package.json` as `runtime.tgz`, then `npm install && npm run build && npm start`. The orchestration script in `examples/user-mock/e2e/run-e2e.sh` shows the full sequence.

## Hit it from a client

After `start-server.mjs` prints the addresses (or after `npm start` boots on `config.server.port`):

```bash
BASE=http://127.0.0.1:8080      # or the random port from start-server.mjs
ADMIN=http://127.0.0.1:8081     # if config.admin.enabled

# CRUD against the generated User resource.
curl -X POST  $BASE/users -H 'content-type: application/json' \
     -d '{"name":"Alice","age":30,"status":"ACTIVE"}'
curl          $BASE/users/<userId>
curl -X PATCH $BASE/users/<userId> -H 'content-type: application/json' \
     -d '{"age":31}'
curl          $BASE/users
curl -X DELETE $BASE/users/<userId>

# Inject a runtime failure via the admin API and trigger it with a header.
curl -X POST "$ADMIN/admin/operations/example%23GetUser/override?scenario=flaky" \
     -H 'content-type: application/json' \
     -d '{"failureRate":1.0,"onFailure":{"status":503,"body":{"code":"Unavailable"}}}'

curl -i $BASE/users/<userId> -H 'x-mock-scenario: flaky'   # → 503

# Snapshot / restore in-memory state.
curl   $ADMIN/admin/state/export > state.json
curl -X POST $ADMIN/admin/state/reset
curl -X POST $ADMIN/admin/state/import?mode=replace \
     -H 'content-type: application/json' --data-binary @state.json
```

## Repo layout

```
runtime/                      # @smithy-mock-generator/runtime — TypeScript / Vitest / Node 20
  src/
    config/      schema.ts (Zod), load.ts (YAML/JSON), watch.ts (chokidar hot reload)
    descriptors/ shape.ts, operation.ts (the types the plugin must emit against)
    errors/      restJson1 envelope, modeled vs synthesized error formatters
    state/       Map-backed store, lifecycle handlers, identifier extraction, idempotency cache, paginate
    scenarios/   scenario manager (header + active resolution)
    overrides/   registry (config seed + runtime), resolver (precedence)
    generator/   seeded RNG, shape-driven faker, @examples picker
    middleware/  auth, parseBind, validate, latency, synthesize
    server/      routes, create (Fastify factory), admin, persistence

plugin/                       # smithy-mock-generator-plugin — Kotlin / Gradle / JDK 17
  src/main/kotlin/com/juspay/smithy/mock/
    config/      PluginConfig (parses smithy-build.json plugin block)
    discovery/   ServiceWalker, OperationClassifier, AuthResolver, PaginatedResolver
    descriptors/ TraitExtractor, ShapeDescriptorBuilder, OperationDescriptorBuilder
    typegen/     SymbolNamer, TsTypeWriter
    emit/        ShapesTsWriter, OperationsTsWriter, IndexTsWriter, package/tsconfig/README/example writers
    validate/    ConfigValidator (build-time validateConfig)
    MockServerPlugin.kt  (SmithyBuildPlugin entrypoint)
  src/main/resources/META-INF/
    services/software.amazon.smithy.build.SmithyBuildPlugin
    smithy/{manifest, mock.smithy}      # ships the @mock#stateful trait

examples/user-mock/           # end-to-end runnable example
  model/main.smithy
  smithy-build.json           # plugin config: runtimeReference, packageName, packageVersion
  build.gradle.kts            # smithy-base + java + composite link to ../../plugin
  e2e/
    test-server.mjs           # node:test HTTP suite (CRUD, validation, scenarios)
    start-server.mjs          # imports the generated createMockServer with admin enabled
    run-e2e.sh                # the orchestration

docs/superpowers/
  specs/2026-05-05-smithy-mock-generator-design.md      # the approved design
  plans/                                                # task-by-task implementation plans
```

## The custom `@mock#stateful` trait

The plugin ships a small Smithy model file containing this trait so users can mark non-resource operations with explicit lifecycle semantics:

```smithy
use mock#stateful

@stateful(resource: "example#Inventory", action: WRITE)
operation RecordSale {
    input := { ... }
    output := {}
}
```

`READ` maps to read-only, `WRITE` to update, `DELETE` to delete. Resource-bound operations (those declared under a `resource { create:, read:, ... }` block) are classified automatically and don't need the trait.

## Build-time config validation

Pass runtime-config files via the plugin's `validateConfig` option to fail the build when the configs reference things the model doesn't know:

```json
{
  "plugins": {
    "mock-server": {
      "service": "com.example#Foo",
      "packageName": "@example/foo-mock",
      "packageVersion": "0.1.0",
      "validateConfig": ["mock-config.yaml"]
    }
  }
}
```

The validator checks that any `error: <shapeId>` reference in the runtime config exists in the operation's `@errors` list. Catches typos before they reach a running server.

## Development

```bash
# Runtime — TypeScript, Vitest, Node 20+
cd runtime
npm install && npx tsc --noEmit && npx vitest run

# Plugin — Kotlin, Gradle, JDK 17+
cd plugin
./gradlew test               # unit + golden tests
./gradlew jar                # publishable artifact

# End-to-end — runs everything together
bash examples/user-mock/e2e/run-e2e.sh
```

CI runs all three on every push to `main` and every PR. See `.github/workflows/ci.yml`.

## Non-goals (current cut)

- Smithy protocols other than `restJson1` (no `awsJson1_x`, `rpcv2Cbor`)
- Streaming bodies (`@streaming`) and blob `@httpPayload`
- gRPC, MQTT
- Persistence beyond local JSON files (no real database)
- TLS termination (assume reverse proxy)

## License

Apache License 2.0. See [LICENSE](LICENSE).

Copyright 2026 Juspay Technologies Pvt Ltd.
