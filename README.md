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
.
├── runtime/                  # @smithy-mock-generator/runtime — TS / Vitest / Node 20
├── plugin/                   # smithy-mock-generator-plugin — Kotlin / Gradle / JDK 17
├── examples/
│   ├── user-mock/            # canned end-to-end example (run in CI)
│   └── superposition-mock/   # real-world stress test against juspay/superposition
├── docs/superpowers/         # design spec + implementation plans
├── scripts/install-deps.sh   # bootstrap node + jdk + just for non-Nix users
├── flake.nix                 # Nix dev shell — pins node, jdk, gradle, just
├── justfile                  # task runner; per-subproject justfiles imported via `mod`
├── .envrc                    # direnv hook — auto-activates the dev shell on `cd`
└── .github/workflows/ci.yml  # CI matrix: runtime + plugin + e2e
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

**With Nix** — `flake.nix` pins Node 20, JDK 17, Gradle, and just:

```bash
nix develop                 # drops you in the dev shell
just test                   # full local check: typecheck + runtime + plugin + e2e
just --list                 # top-level recipes
just runtime::test          # subproject-specific (also: `cd runtime && just test`)
just plugin::jar
```

For **automatic activation** on `cd`, install [direnv](https://direnv.net) + [nix-direnv](https://github.com/nix-community/nix-direnv) and run `direnv allow` once — `.envrc` is committed.

Each subproject (`runtime/`, `plugin/`) has its own `justfile` and `README.md` and is independently runnable; the root `justfile` composes them via `mod`.

**Without Nix** — bootstrap node + jdk + just via your OS package manager:

```bash
bash scripts/install-deps.sh        # or: just install-deps  (once `just` is on PATH)
just test
```

The script handles macOS (Homebrew), Debian/Ubuntu (apt + NodeSource), Fedora (dnf), Arch (pacman). On other systems it prints manual install instructions.

Long form (no `just`):

```bash
cd runtime && npm install && npx tsc --noEmit && npx vitest run
cd plugin && ./gradlew test
bash examples/user-mock/e2e/run-e2e.sh
```

CI runs the same matrix (runtime + plugin + e2e) on every push to `main` and every PR. See `.github/workflows/ci.yml`.

## Non-goals (current cut)

- Smithy protocols other than `restJson1` (no `awsJson1_x`, `rpcv2Cbor`)
- Streaming bodies (`@streaming`) and blob `@httpPayload`
- gRPC, MQTT
- Persistence beyond local JSON files (no real database)
- TLS termination (assume reverse proxy)

## License

Apache License 2.0. See [LICENSE](LICENSE).

Copyright 2026 Juspay Technologies Pvt Ltd.
