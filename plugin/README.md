# smithy-mock-generator-plugin

A Kotlin Smithy build plugin (registered via the `SmithyBuildPlugin` SPI) that walks a Smithy 2.0 service shape and emits a runnable TypeScript Node project consuming `@smithy-mock-generator/runtime`.

Distributed as a Maven/Gradle artifact: `com.juspay.smithy:smithy-mock-generator-plugin:0.0.0`. Add it to your project's `smithy-build.json` `maven.dependencies` and configure under the `mock-server` plugin block.

See the top-level [README](../README.md) for project context and the design doc at [`docs/superpowers/specs/2026-05-05-smithy-mock-generator-design.md`](../docs/superpowers/specs/2026-05-05-smithy-mock-generator-design.md) for architecture rationale.

## Layout

```
plugin/
└── src/
    ├── main/
    │   ├── kotlin/com/juspay/smithy/mock/
    │   │   ├── MockServerPlugin.kt   # SmithyBuildPlugin entrypoint; orchestrates the three phases
    │   │   ├── config/               # PluginConfig — parses the smithy-build.json plugin block
    │   │   ├── discovery/            # ServiceWalker, OperationClassifier, AuthResolver, PaginatedResolver
    │   │   ├── descriptors/          # TraitExtractor, ShapeDescriptorBuilder, OperationDescriptorBuilder
    │   │   ├── typegen/              # SymbolNamer (collision-aware), TsTypeWriter (per-shape .ts)
    │   │   ├── emit/                 # Shapes/Operations/Index/PackageJson/TsConfig/Readme/ExampleConfig writers + JsonLiteral
    │   │   └── validate/             # ConfigValidator — build-time validateConfig
    │   └── resources/META-INF/
    │       ├── services/software.amazon.smithy.build.SmithyBuildPlugin    # ServiceLoader registration
    │       └── smithy/{manifest, mock.smithy}                              # ships the @mock#stateful trait
    └── test/
        ├── kotlin/com/juspay/smithy/mock/                                  # JUnit + AssertJ unit tests
        └── resources/
            ├── fixtures/user-crud/                                          # input model + plugin-config.json
            └── golden/user-crud/                                            # expected output tree
```

The plugin runs three phases per `execute()`:

1. **Discovery** — find the configured service shape, walk transitively for operations and resources, classify each operation's lifecycle (`create`/`read`/`update`/`delete`/`list`/`put`) by Smithy resource binding or the `@mock#stateful` trait.
2. **Descriptor extraction** — build a JSON-serialisable shape descriptor table and per-operation descriptors that mirror the runtime's TypeScript types. Resource shapes are emitted as synthesized structures carrying their `@resourceIdentifier`-tagged members.
3. **Emission** — write `src/shapes.ts`, per-operation files under `src/operations/`, per-shape TS types under `src/types/`, `src/index.ts`, `package.json`, `tsconfig.json`, `README.md`, `mock-config.example.yaml`.

## Tasks

```bash
just            # list recipes
just test       # unit + golden tests
just jar        # publishable JAR at build/libs/
just clean      # ./gradlew clean
```

Or directly: `./gradlew test`. From the repo root, `just plugin::test`.

## Plugin config

In your project's `smithy-build.json`:

```json
{
  "plugins": {
    "mock-server": {
      "service": "com.example#Foo",
      "packageName": "@example/foo-mock",
      "packageVersion": "0.1.0",
      "runtimeReference": "^0.0.1",
      "validateConfig": ["mock-config.yaml"]
    }
  }
}
```

| Field | Required | Notes |
|---|---|---|
| `service` | when the model has >1 service | Smithy shape id of the service to generate from |
| `packageName` | yes | Goes into the generated `package.json`'s `name` |
| `packageVersion` | yes | Goes into the generated `package.json`'s `version` |
| `runtimeReference` | no | Dependency string for `@smithy-mock-generator/runtime` (default `^0.0.0`); set to `file:./runtime.tgz` for local-tarball installs |
| `validateConfig` | no | List of YAML/JSON config files; build fails if they reference operations or error shapes the model doesn't declare |

## Custom `@mock#stateful` trait

The plugin ships a tiny Smithy model file inside its JAR so users can mark non-resource operations with explicit lifecycle semantics:

```smithy
use mock#stateful

@stateful(resource: "example#Inventory", action: WRITE)
operation RecordSale {
    input := { ... }
    output := {}
}
```

`READ` maps to the read lifecycle, `WRITE` to update, `DELETE` to delete. Resource-bound operations (declared under a `resource { create:, read:, ... }` block) are classified automatically — no trait needed.

## Golden tests

`src/test/resources/fixtures/user-crud/` contains a Smithy model + `plugin-config.json`. Running `./gradlew test` regenerates the output and diffs it against `src/test/resources/golden/user-crud/`. To refresh the golden after an intentional change:

```bash
./gradlew test --tests UserCrudGoldenTest -Dsmg.updateGoldens=true
```
