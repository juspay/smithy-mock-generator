# superposition-mock — real-world stress test

A second example that proves the generator works against a non-trivial production Smithy 2.0 model: [juspay/superposition](https://github.com/juspay/superposition), a context-based configuration management system.

The model is large and uses many features the simpler `user-mock` example doesn't exercise:

- 17 resource shapes, 85 operations
- `aws.protocols#restJson1` (vs the implicit restJson1 in user-mock)
- Service-level `@httpBearerAuth` + `@httpBasicAuth`
- `@mixin` and `for X with [Mixin]` structure shorthand
- `Document` for opaque JSON payloads
- Resource `properties` (Smithy 2.0 forward-compat)
- `collectionOperations` and additional `operations` on resources
- `@notProperty` markers
- Inline `input := for X with [...] { ... }` syntax

Treat this as an integration test, not a CI gate — the example depends on a sibling clone of `juspay/superposition`.

## Setup

Clone superposition next to this repo:

```bash
cd ..   # parent of smithy-mock-generator/
git clone https://github.com/juspay/superposition.git
ls
# → smithy-mock-generator/  superposition/
```

The smithy-build.json's `sources` field references `../../../superposition/smithy/models/` relative to this directory.

## Generate

```bash
cd examples/superposition-mock
./gradlew --no-daemon smithyBuild
```

Generates:
- 85 per-operation TS files under `build/.../mock-server/src/operations/`
- 211 TS type files
- 234 shape descriptors in `shapes.ts`
- The full `package.json`, `tsconfig.json`, etc.

## Build + run

```bash
# 1. Pack the runtime (from the repo root) and drop the tarball next to the generated package.
cd ../../runtime && npm pack && cd -
cp ../../runtime/smithy-mock-generator-runtime-*.tgz \
   build/smithyprojections/superposition-mock-example/source/mock-server/runtime.tgz

# 2. Install + build the generated TS.
cd build/smithyprojections/superposition-mock-example/source/mock-server
rm -rf node_modules package-lock.json    # bust npm's cache for file: deps
npm install && npm run build

# 3. Boot the server (admin enabled, both ports random).
cd ../../../../../    # back to examples/superposition-mock/
node start-server.mjs
# server: http://127.0.0.1:54480  admin: http://127.0.0.1:54481
```

## Probe a few endpoints

```bash
BASE=http://127.0.0.1:54480     # use the address printed by start-server.mjs

# Empty list of organisations.
curl "$BASE/superposition/organisations" -H 'x-org-id: org1'
# → {"items":[]}

# Synthesize a paginated experiments list (faker generates everything).
curl -X POST "$BASE/experiments/list" \
  -H 'content-type: application/json' \
  -H 'x-workspace: w1' -H 'x-org-id: org1' -d '{}'
# → {"total_pages":441,"total_items":118,"data":[{...synthetic experiments...}]}

# Validation: missing required fields surface as a 400 ValidationException
# with x-amzn-errortype header and a fieldList.
curl -i -X POST "$BASE/dimension" \
  -H 'content-type: application/json' \
  -H 'x-workspace: w1' -H 'x-org-id: org1' -d '{}'
```

## Known quirks observed against this model

- **Create operations whose output structure is NOT a wrapper** (e.g. `CreateContext`'s output is `ContextResponse` directly, not `{ context: ContextResponse }`) get the input echoed back rather than a fully-synthesized `ContextResponse`. The generic state engine doesn't know how to fill in the resource-side fields the model declares (`id`, `created_at`, etc.) on the create path. List-style ops fall through to the faker and produce realistic-looking records.
- The `auth` config in `start-server.mjs` is set to `mode: 'ignore'` for both bearer and basic so the example doesn't need real credentials. Switch to `presence` or `value-match` to exercise the auth middleware.
- Routes use the namespace's URI prefix (e.g. `/superposition/organisations`, `POST /experiments/list`); the model defines them this way.

## Files

- `model/main.smithy` — N/A; this example doesn't ship its own model. It generates from `../../../superposition/smithy/models/`.
- `smithy-build.json` — plugin config pointing at the external sources
- `build.gradle.kts`, `settings.gradle.kts` — Gradle composite + the `smithy-aws-traits` dep needed by superposition's `aws.protocols#restJson1`
- `start-server.mjs` — wrapper that imports the generated `createMockServer` with admin enabled
