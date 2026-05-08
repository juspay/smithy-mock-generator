# user-mock — end-to-end example

This example exercises the full smithy-mock-generator pipeline:

1. The Smithy model at `model/main.smithy` describes a User resource with full CRUD.
2. Gradle composite-build links to `../../plugin`, so the plugin's `0.0.0` artifact is on the classpath without requiring a Maven publish.
3. `gradle smithyBuild` runs the plugin and emits a TypeScript Node project at `build/smithyprojections/user-mock-example/source/mock-server/`.
4. The generated `package.json` declares `"@smithy-mock-generator/runtime": "file:./runtime.tgz"`. The orchestration script copies the runtime tarball next to the generated `package.json`, so the dependency reference is stable and projection-name independent.
5. `e2e/run-e2e.sh` orchestrates the whole flow and runs HTTP smoke tests against the running server.

## Run

From the repo root:

```bash
bash examples/user-mock/e2e/run-e2e.sh
```

The script:
- `npm pack`s the runtime, producing `runtime/smithy-mock-generator-runtime-<version>.tgz`.
- Runs `gradle smithyBuild` (the composite build pulls the plugin from `../../plugin`).
- Copies the runtime tarball into the generated package directory as `runtime.tgz`.
- `npm install`s the generated package — npm resolves `file:./runtime.tgz` from the same directory.
- Boots the server with admin enabled on a random port.
- Runs `node --test test-server.mjs`.
- Tears the server down.

## Modify

Edit `model/main.smithy`, then re-run the script. To override generation knobs (package name, version, runtime reference), edit `smithy-build.json`.

## Files

- `model/main.smithy` — Smithy 2.0 source model
- `build.gradle.kts`, `settings.gradle.kts` — Gradle composite build
- `smithy-build.json` — plugin config
- `e2e/test-server.mjs` — node:test HTTP suite
- `e2e/start-server.mjs` — wrapper that imports the generated server with admin enabled
- `e2e/run-e2e.sh` — orchestration script

## What gets generated (not committed)

- `build/smithyprojections/user-mock-example/source/mock-server/` — the generated TS package
- `build/smithyprojections/user-mock-example/source/mock-server/runtime.tgz` — runtime tarball copied into place by `run-e2e.sh`
- `runtime/smithy-mock-generator-runtime-<version>.tgz` — `npm pack` output (gitignored)
