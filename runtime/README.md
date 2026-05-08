# @smithy-mock-generator/runtime

The framework-agnostic Node runtime that generated mock servers depend on. The plugin (`../plugin/`) emits descriptor tables that this package consumes at startup; everything else — middleware chain, state store, scenario manager, override registry, admin API, data generator — lives here.

See the top-level [README](../README.md) for project context and the design doc at [`docs/superpowers/specs/2026-05-05-smithy-mock-generator-design.md`](../docs/superpowers/specs/2026-05-05-smithy-mock-generator-design.md) for architecture rationale.

## Layout

```
runtime/
├── src/
│   ├── config/         # MockConfig schema (Zod), YAML/JSON loader, chokidar hot reload
│   ├── descriptors/    # ShapeDescriptor + OperationDescriptor types — the contract the plugin emits to
│   ├── errors/         # restJson1 envelope; modeled vs synthesized error formatters
│   ├── state/          # CRUD store, lifecycle handlers, identifier extraction, idempotency cache, paginate
│   ├── scenarios/      # ScenarioManager — header + active-scenario resolution
│   ├── overrides/      # registry (config seed + admin runtime overrides), resolver (precedence)
│   ├── generator/      # seeded RNG, shape-driven faker, @examples picker
│   ├── middleware/     # auth, parseBind, validate, latency, synthesize
│   ├── server/         # routes, create (Fastify factory), admin, persistence
│   ├── util/           # canonical JSON for stable RNG seeding
│   └── index.ts        # public surface
└── test/               # Vitest unit tests (mirrors src/) + integration/ (full HTTP)
```

## Tasks

```bash
just            # list recipes
just test       # full Vitest suite (and tsc --noEmit)
just typecheck  # tsc --noEmit only
just build      # compile to dist/
just pack       # produce a tarball — used by the e2e example to install locally
just clean      # wipe dist + node_modules + tarballs
```

Or directly: `npm install && npx vitest run`. From the repo root, `just runtime::test`.

## Public API

```ts
import { createMockServer } from '@smithy-mock-generator/runtime';

const server = createMockServer({ shapes, operations, config, configPath });
const { host, port } = await server.listen(0, '127.0.0.1');
// optionally: await server.listenAdmin(0, '127.0.0.1');
// later: await server.close();
```

The package re-exports the descriptor and config types code-gen consumers need: `ShapeDescriptor`, `OperationDescriptor`, `MockConfig`, `MockServerOptions`, `MockServer`, plus the trait-shape types under `descriptors/shape.ts` and `descriptors/operation.ts`.
