# Smithy Mock Generator — End-to-End Example + CI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A runnable end-to-end example under `examples/user-mock/` that uses the Kotlin plugin (plan 2, tag `plugin-v0.0.0`) to generate a TypeScript mock server, installs the runtime (plan 1, tag `v0.0.0`) via a locally-packed tarball, and exercises the result over HTTP — plus a GitHub Actions CI matrix that builds runtime + plugin + e2e on every push.

**Architecture:** Three Gradle subprojects linked via composite build: the plugin produces the descriptor table emitter; the example applies the Smithy Gradle plugin (`smithy-base`) and declares `smithyBuild(":plugin")` so `gradle smithyBuild` regenerates the TS package against `examples/user-mock/model/main.smithy`. A shell orchestration script (`run-e2e.sh`) runs `npm pack` on the runtime, builds the plugin, runs `gradle smithyBuild`, **copies the runtime tarball next to the generated `package.json` as `runtime.tgz`**, installs, builds, boots the server on a random port, and runs a `node:test` HTTP smoke suite. A small plugin tweak (Task 1) adds an optional `runtimeReference` config field so the example sets it to the stable `file:./runtime.tgz` — no `../` path counting, the dependency lives in the same directory as the `package.json` that references it.

**Tech Stack:** Smithy Gradle plugin 1.0.x (`software.amazon.smithy.gradle.smithy-base`), Gradle 8.9 (Kotlin DSL, composite build), Node 20+ (`node:test` built-in test runner), GitHub Actions on ubuntu-latest with JDK 17 and Node 20.

---

## Repository orientation

This plan adds:

- `examples/user-mock/` — Smithy model + Gradle build + e2e harness
- `.github/workflows/ci.yml` — runtime, plugin, e2e jobs

It modifies:

- `plugin/src/main/kotlin/com/juspay/smithy/mock/config/PluginConfig.kt` — add `runtimeReference` field
- `plugin/src/main/kotlin/com/juspay/smithy/mock/emit/PackageJsonWriter.kt` — emit `runtimeReference` value when set
- `plugin/src/test/kotlin/com/juspay/smithy/mock/config/PluginConfigTest.kt` — cover the new field
- `plugin/src/test/kotlin/com/juspay/smithy/mock/emit/StaticFilesTest.kt` — cover the override path
- `plugin/src/test/resources/golden/user-crud/package.json` — golden refresh because the default behavior is unchanged but the field travels through

The runtime (`runtime/`) is unchanged. The plugin's existing 55 tests must still pass; this plan adds 2-3 new tests around `runtimeReference`.

---

## Task 1: Plugin — optional `runtimeReference` config field

**Files:**
- Modify: `plugin/src/main/kotlin/com/juspay/smithy/mock/config/PluginConfig.kt`
- Modify: `plugin/src/main/kotlin/com/juspay/smithy/mock/emit/PackageJsonWriter.kt`
- Modify: `plugin/src/test/kotlin/com/juspay/smithy/mock/config/PluginConfigTest.kt`
- Modify: `plugin/src/test/kotlin/com/juspay/smithy/mock/emit/StaticFilesTest.kt`

The plugin emits `"@smithy-mock-generator/runtime": "^0.0.0"` in the generated `package.json`. The example needs to override this to point at the locally-packed tarball (`file:../../../runtime/smithy-mock-generator-runtime-0.0.0.tgz`). Add an optional `runtimeReference` field; default `^0.0.0`; allow override.

- [ ] **Step 1: Add a config-test case for the new field**

Append to `plugin/src/test/kotlin/com/juspay/smithy/mock/config/PluginConfigTest.kt` (inside the `class PluginConfigTest`):

```kotlin
    @Test
    fun `runtimeReference defaults to ^0_0_0 when omitted`() {
        val node = software.amazon.smithy.model.node.Node.parse(
            """{ "packageName": "@x/y", "packageVersion": "0.1.0" }"""
        ).expectObjectNode()
        val cfg = PluginConfig.from(node)
        assertThat(cfg.runtimeReference).isEqualTo("^0.0.0")
    }

    @Test
    fun `runtimeReference reads explicit value when provided`() {
        val node = software.amazon.smithy.model.node.Node.parse(
            """{ "packageName": "@x/y", "packageVersion": "0.1.0", "runtimeReference": "file:../runtime.tgz" }"""
        ).expectObjectNode()
        val cfg = PluginConfig.from(node)
        assertThat(cfg.runtimeReference).isEqualTo("file:../runtime.tgz")
    }
```

- [ ] **Step 2: Append an emitter test that reads `runtimeReference` from PluginConfig**

Append to `plugin/src/test/kotlin/com/juspay/smithy/mock/emit/StaticFilesTest.kt`:

```kotlin
    @Test
    fun `package_json honors runtimeReference override`() {
        val custom = PluginConfig(
            service = "example#Svc",
            packageName = "@scope/foo-mock",
            packageVersion = "1.2.3",
            validateConfig = emptyList(),
            runtimeReference = "file:./runtime.tgz",
        )
        val out = PackageJsonWriter().render(custom)
        assertThat(out).contains("\"@smithy-mock-generator/runtime\": \"file:./runtime.tgz\"")
    }
```

- [ ] **Step 3: Run tests — expect FAIL**

```bash
cd plugin && ./gradlew --no-daemon test --tests PluginConfigTest --tests StaticFilesTest
```

Expected: 4 of the new/related tests fail because `runtimeReference` doesn't exist yet.

- [ ] **Step 4: Add `runtimeReference` to `PluginConfig`**

Replace the data-class declaration in `plugin/src/main/kotlin/com/juspay/smithy/mock/config/PluginConfig.kt` so it reads:

```kotlin
package com.juspay.smithy.mock.config

import software.amazon.smithy.model.node.ObjectNode

data class PluginConfig(
    val service: String?,
    val packageName: String,
    val packageVersion: String,
    val validateConfig: List<String>,
    val runtimeReference: String = "^0.0.0",
) {
    companion object {
        fun from(node: ObjectNode): PluginConfig {
            val packageName = node.getStringMember("packageName")
                .orElseThrow { IllegalArgumentException("plugin config: 'packageName' is required") }
                .value
            val packageVersion = node.getStringMember("packageVersion")
                .orElseThrow { IllegalArgumentException("plugin config: 'packageVersion' is required") }
                .value
            val service = node.getStringMember("service").map { it.value }.orElse(null)
            val validateConfig = node.getArrayMember("validateConfig")
                .map { arr -> arr.elements.map { it.expectStringNode().value } }
                .orElse(emptyList())
            val runtimeReference = node.getStringMember("runtimeReference")
                .map { it.value }
                .orElse("^0.0.0")

            return PluginConfig(
                service = service,
                packageName = packageName,
                packageVersion = packageVersion,
                validateConfig = validateConfig,
                runtimeReference = runtimeReference,
            )
        }
    }
}
```

- [ ] **Step 5: Wire `PackageJsonWriter` to emit the configured reference**

Replace `plugin/src/main/kotlin/com/juspay/smithy/mock/emit/PackageJsonWriter.kt` with:

```kotlin
package com.juspay.smithy.mock.emit

import com.juspay.smithy.mock.config.PluginConfig

class PackageJsonWriter {
    fun render(cfg: PluginConfig): String = """
        {
          "name": "${cfg.packageName}",
          "version": "${cfg.packageVersion}",
          "description": "Generated mock server",
          "main": "dist/index.js",
          "types": "dist/index.d.ts",
          "scripts": {
            "build": "tsc",
            "start": "node dist/index.js"
          },
          "dependencies": {
            "@smithy-mock-generator/runtime": "${cfg.runtimeReference}",
            "fastify": "^4.28.0"
          },
          "devDependencies": {
            "typescript": "^5.5.0",
            "@types/node": "^20.14.0"
          },
          "engines": {
            "node": ">=20"
          }
        }
    """.trimIndent() + "\n"
}
```

- [ ] **Step 6: Run tests — expect PASS**

```bash
cd plugin && ./gradlew --no-daemon test
```

Expected: 57 tests (55 prior + 2 config + 1 emitter — the override branch). The `UserCrudGoldenTest` continues to pass because the default `^0.0.0` is preserved.

- [ ] **Step 7: Commit**

```bash
git add plugin/src
git commit -m "feat(plugin): optional runtimeReference config overrides generated runtime dep" \
  -m "Adds a runtimeReference field to PluginConfig (default '^0.0.0'). Plumbs through PackageJsonWriter so the example can swap in a file: tarball reference at generation time, avoiding post-hoc package.json edits. Default behavior unchanged: the user-crud golden still emits ^0.0.0." \
  -m "Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

## Task 2: Example scaffold — Smithy model + Gradle composite build

**Files:**
- Create: `examples/user-mock/model/main.smithy`
- Create: `examples/user-mock/settings.gradle.kts`
- Create: `examples/user-mock/build.gradle.kts`
- Create: `examples/user-mock/.gitignore`
- Create: `examples/user-mock/gradle.properties`

The example uses Gradle composite build: its own settings file `includeBuild("../../plugin")` so the plugin's `0.0.0` artifact is on the classpath without manual Maven publication.

- [ ] **Step 1: Generate the example's Gradle wrapper**

```bash
mkdir -p examples/user-mock
cd examples/user-mock
gradle wrapper --gradle-version 8.9
cd ../..
```

Expected: `examples/user-mock/gradlew`, `gradlew.bat`, and `gradle/wrapper/{gradle-wrapper.jar,gradle-wrapper.properties}` exist.

- [ ] **Step 2: Write `examples/user-mock/.gitignore`**

```
.gradle/
.kotlin/
build/
out/
*.iml
.idea/
node_modules/
```

- [ ] **Step 3: Write `examples/user-mock/gradle.properties`**

```
org.gradle.jvmargs=-Xmx2g -Dfile.encoding=UTF-8
```

- [ ] **Step 4: Write `examples/user-mock/settings.gradle.kts`**

```kotlin
rootProject.name = "user-mock-example"

includeBuild("../../plugin")

pluginManagement {
    repositories {
        mavenCentral()
        gradlePluginPortal()
    }
}
```

- [ ] **Step 5: Write `examples/user-mock/build.gradle.kts`**

```kotlin
plugins {
    id("software.amazon.smithy.gradle.smithy-base") version "1.0.0"
}

repositories {
    mavenCentral()
}

dependencies {
    smithyBuild("com.juspay.smithy:smithy-mock-generator-plugin:0.0.0")
}
```

- [ ] **Step 6: Write the Smithy model — `examples/user-mock/model/main.smithy`**

Reuse the User CRUD model from plan 2's golden fixture (`plugin/src/test/resources/fixtures/user-crud/model.smithy`):

```
$version: "2.0"

namespace example

service Svc {
    version: "2026-05-08",
    resources: [User],
}

resource User {
    identifiers: { userId: String },
    create: CreateUser,
    read: GetUser,
    update: UpdateUser,
    delete: DeleteUser,
    list: ListUsers,
}

@http(method: "POST", uri: "/users", code: 200)
operation CreateUser {
    input := {
        @required @length(min: 1, max: 50)
        name: String,

        @range(min: 0, max: 150)
        age: Integer,

        status: UserStatus,
    },
    output := { user: UserData }
    errors: [Conflict]
}

@readonly
@http(method: "GET", uri: "/users/{userId}", code: 200)
operation GetUser {
    input := {
        @required @httpLabel @resourceIdentifier("userId")
        userId: String,
    },
    output := { user: UserData }
    errors: [NotFound]
}

@http(method: "PATCH", uri: "/users/{userId}", code: 200)
operation UpdateUser {
    input := {
        @required @httpLabel @resourceIdentifier("userId")
        userId: String,
        name: String,
        age: Integer,
        status: UserStatus,
    },
    output := { user: UserData }
    errors: [NotFound]
}

@idempotent
@http(method: "DELETE", uri: "/users/{userId}", code: 204)
operation DeleteUser {
    input := {
        @required @httpLabel @resourceIdentifier("userId")
        userId: String,
    },
    output := {}
    errors: [NotFound]
}

@readonly
@paginated(inputToken: "nextToken", outputToken: "nextToken", pageSize: "maxResults", items: "users")
@http(method: "GET", uri: "/users", code: 200)
operation ListUsers {
    input := {
        @httpQuery("maxResults") maxResults: Integer,
        @httpQuery("nextToken") nextToken: String,
    },
    output := {
        users: UserList,
        nextToken: String,
    }
}

structure UserData {
    @required userId: String,
    @required @length(min: 1, max: 50) name: String,
    @range(min: 0, max: 150) age: Integer,
    status: UserStatus,
}

list UserList { member: UserData }

enum UserStatus { ACTIVE, INACTIVE }

@error("client")
@httpError(404)
structure NotFound { @required message: String }

@error("client")
@httpError(409)
structure Conflict { @required message: String }
```

- [ ] **Step 7: Smoke that the Gradle config resolves**

```bash
cd examples/user-mock && ./gradlew --no-daemon tasks --group="smithy build" --no-configuration-cache
```

Expected: BUILD SUCCESSFUL. The `smithyBuild` task is listed.

If `smithyBuild` is not listed: the smithy gradle plugin version pin may be wrong. Try `1.0.0`, `1.1.0`, `1.2.0` from `https://plugins.gradle.org/plugin/software.amazon.smithy.gradle.smithy-base` (the latest line for "smithy-base"). Update the version in `build.gradle.kts` and rerun.

- [ ] **Step 8: Commit**

```bash
git add examples/user-mock/.gitignore examples/user-mock/gradle.properties examples/user-mock/settings.gradle.kts examples/user-mock/build.gradle.kts examples/user-mock/model/main.smithy examples/user-mock/gradlew examples/user-mock/gradlew.bat examples/user-mock/gradle/
git commit -m "chore(example): scaffold user-mock Smithy + Gradle composite build" \
  -m "Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

## Task 3: Example smithy-build.json with `runtimeReference` override

**Files:**
- Create: `examples/user-mock/smithy-build.json`
- Modify: `runtime/.gitignore`

The plugin emits `package.json` with `"@smithy-mock-generator/runtime": "<runtimeReference>"`. We set the value to `file:./runtime.tgz`, which means npm looks for `runtime.tgz` IN THE SAME DIRECTORY as the `package.json`. The orchestration script (Task 7) `cp`s the runtime tarball into the generated dir before `npm install`. No `../` path counting, no fragility against projection-name changes.

- [ ] **Step 1: Write `examples/user-mock/smithy-build.json`**

```json
{
  "version": "1.0",
  "sources": ["model"],
  "plugins": {
    "mock-server": {
      "service": "example#Svc",
      "packageName": "@example/user-mock",
      "packageVersion": "0.0.1",
      "runtimeReference": "file:./runtime.tgz"
    }
  }
}
```

- [ ] **Step 2: First generation, verify the reference appears verbatim**

```bash
cd examples/user-mock && ./gradlew --no-daemon smithyBuild
```

Expected: BUILD SUCCESSFUL. Output appears at `examples/user-mock/build/smithyprojections/user-mock-example/source/mock-server/`.

Verify the dependency line:

```bash
grep '"@smithy-mock-generator/runtime"' examples/user-mock/build/smithyprojections/user-mock-example/source/mock-server/package.json
```

Expected output (literal): `"@smithy-mock-generator/runtime": "file:./runtime.tgz",`

If the line shows `^0.0.0` instead, Task 1's `runtimeReference` plumbing didn't make it through `PluginConfig.from(node)` or `PackageJsonWriter.render(cfg)`. Don't proceed until this line is correct.

- [ ] **Step 3: Add the tarball to runtime's `.gitignore`**

The runtime tarball produced by `npm pack` is a build artifact and must not be committed. Append to `runtime/.gitignore`:

```
*.tgz
```

- [ ] **Step 4: Commit**

```bash
git add examples/user-mock/smithy-build.json runtime/.gitignore
git commit -m "feat(example): smithy-build.json sets runtimeReference to file:./runtime.tgz" \
  -m "The orchestration script copies the runtime tarball into the generated package directory, so the dependency reference is stable and projection-name independent." \
  -m "Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

## Task 4: e2e harness — package.json + Node test runner scaffold

**Files:**
- Create: `examples/user-mock/e2e/package.json`
- Create: `examples/user-mock/e2e/test-server.mjs` (stub)
- Create: `examples/user-mock/e2e/.gitignore`

Use Node 20+ built-in `node:test` and `fetch`. No vitest, no extra deps in the e2e harness. The harness LIVES at `examples/user-mock/e2e/`; it uses the generated package directly via path resolution after the orchestration script installs it.

- [ ] **Step 1: Write `examples/user-mock/e2e/package.json`**

```json
{
  "name": "@example/user-mock-e2e",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "node --test test-server.mjs"
  },
  "engines": {
    "node": ">=20"
  }
}
```

- [ ] **Step 2: Write `examples/user-mock/e2e/.gitignore`**

```
node_modules/
```

- [ ] **Step 3: Write a minimal stub `examples/user-mock/e2e/test-server.mjs`**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';

const baseUrl = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:8080';
const adminUrl = process.env.E2E_ADMIN_URL ?? null;

test('server responds to a basic request', async () => {
  // Stub: replaced in Task 5 with real CRUD round-trip.
  assert.ok(baseUrl.startsWith('http://'), 'base url is set');
});
```

- [ ] **Step 4: Smoke run**

```bash
cd examples/user-mock/e2e && node --test test-server.mjs
```

Expected: 1 test passes. (The stub doesn't actually hit the server.)

- [ ] **Step 5: Commit**

```bash
git add examples/user-mock/e2e/
git commit -m "feat(example): e2e harness scaffold using Node built-in test runner" \
  -m "Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

## Task 5: e2e tests — CRUD round-trip

**Files:**
- Modify: `examples/user-mock/e2e/test-server.mjs`

Replace the stub with a real CRUD round-trip. The orchestration script (Task 7) sets `E2E_BASE_URL` to the running server's address before invoking `node --test`.

- [ ] **Step 1: Replace `examples/user-mock/e2e/test-server.mjs`**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';

const baseUrl = process.env.E2E_BASE_URL;
if (!baseUrl) throw new Error('E2E_BASE_URL not set; run via run-e2e.sh');

async function postJson(path, body) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: res.status !== 204 ? await res.json() : null };
}

async function getJson(path, init = {}) {
  const res = await fetch(`${baseUrl}${path}`, init);
  return { status: res.status, body: res.status !== 204 ? await res.json() : null };
}

test('CRUD round-trip on User resource', async () => {
  const create = await postJson('/users', { name: 'Alice', age: 30, status: 'ACTIVE' });
  assert.equal(create.status, 200, `expected 200, got ${create.status}`);
  const userId = create.body.user.userId;
  assert.ok(userId, 'created user has a userId');

  const got = await getJson(`/users/${userId}`);
  assert.equal(got.status, 200);
  assert.equal(got.body.user.name, 'Alice');

  const patch = await fetch(`${baseUrl}/users/${userId}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ age: 31 }),
  });
  assert.equal(patch.status, 200);

  const list = await getJson('/users');
  assert.equal(list.status, 200);
  assert.equal(list.body.users.length, 1);

  const del = await fetch(`${baseUrl}/users/${userId}`, { method: 'DELETE' });
  assert.ok([200, 204].includes(del.status));

  const after = await getJson(`/users/${userId}`);
  assert.equal(after.status, 404);
  assert.match(after.body.message ?? '', /not found/i);
});

test('validation error returns 400 with field list', async () => {
  const res = await postJson('/users', {});  // missing required name
  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'ValidationException');
  assert.ok(res.body.fieldList.some(f => f.path === 'name'));
});
```

- [ ] **Step 2: Smoke parse**

```bash
cd examples/user-mock/e2e && node --check test-server.mjs
```

Expected: silent success (syntax valid).

- [ ] **Step 3: Commit**

```bash
git add examples/user-mock/e2e/test-server.mjs
git commit -m "test(example): e2e CRUD round-trip + validation failure cases" \
  -m "Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

## Task 6: e2e tests — scenarios + admin override

**Files:**
- Modify: `examples/user-mock/e2e/test-server.mjs`
- Create: `examples/user-mock/scenarios.yaml` — runtime config that defines scenarios

The orchestration script will pass this config file path to the running server via the `MOCK_CONFIG_PATH` environment variable (Note: the runtime currently reads its config via the `createMockServer({ config })` argument; the generated `index.ts` doesn't yet load a yaml file. The generator's `index.ts` shim does NOT currently parse a yaml file — see plan 1's `IndexTsWriter`. We accept this gap by passing the config inline through a small wrapper script created in Task 7.)

For now, write the YAML file and tests; the orchestration script will use the admin API to register the scenario at runtime instead of relying on a config-file load path.

- [ ] **Step 1: Write `examples/user-mock/scenarios.yaml`**

```yaml
# Used by the e2e orchestration script as documentation. The actual scenarios
# are installed via the admin API at test time; the runtime supports both.
scenarios:
  flaky:
    defaults: { latencyMs: 0 }
    operations:
      example#GetUser:
        failureRate: 1.0
        onFailure: { status: 503, body: { code: "Unavailable" } }
  user-not-found:
    operations:
      example#GetUser:
        error: example#NotFound
```

- [ ] **Step 2: Append scenario + admin tests to `examples/user-mock/e2e/test-server.mjs`**

Append below the existing tests (before the EOF):

```js
const adminUrl = process.env.E2E_ADMIN_URL;

test('admin: install scenario, then X-Mock-Scenario header drives behavior', async (t) => {
  if (!adminUrl) {
    t.skip('admin port not provided; skipping admin scenario test');
    return;
  }

  // Install a scenario via the admin override API so the test does not depend
  // on whether the generated server is reading a yaml config.
  const installFlaky = await fetch(`${adminUrl}/admin/operations/example%23GetUser/override?scenario=flaky`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      failureRate: 1.0,
      onFailure: { status: 503, body: { code: 'Unavailable' } },
    }),
  });
  assert.equal(installFlaky.status, 204, 'install flaky override');

  const installNotFound = await fetch(`${adminUrl}/admin/operations/example%23GetUser/override?scenario=user-not-found`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ error: 'example#NotFound' }),
  });
  assert.equal(installNotFound.status, 204, 'install user-not-found override');

  // Seed a user for the tests below.
  const create = await fetch(`${baseUrl}/users`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Bob', age: 22, status: 'ACTIVE' }),
  });
  assert.equal(create.status, 200);
  const seeded = await create.json();
  const userId = seeded.user.userId;

  // Default flow returns 200.
  const baseline = await fetch(`${baseUrl}/users/${userId}`);
  assert.equal(baseline.status, 200);

  // Flaky scenario forces 503.
  const flaky = await fetch(`${baseUrl}/users/${userId}`, {
    headers: { 'x-mock-scenario': 'flaky' },
  });
  assert.equal(flaky.status, 503);
  const flakyBody = await flaky.json();
  assert.equal(flakyBody.code, 'Unavailable');

  // user-not-found scenario routes through the modeled NotFound error.
  const missing = await fetch(`${baseUrl}/users/${userId}`, {
    headers: { 'x-mock-scenario': 'user-not-found' },
  });
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get('x-amzn-errortype'), 'NotFound');
});
```

- [ ] **Step 3: Smoke parse**

```bash
cd examples/user-mock/e2e && node --check test-server.mjs
```

Expected: silent success.

- [ ] **Step 4: Commit**

```bash
git add examples/user-mock/e2e/test-server.mjs examples/user-mock/scenarios.yaml
git commit -m "test(example): e2e scenarios + admin API exercise" \
  -m "Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

## Task 7: Orchestration script — run-e2e.sh

**Files:**
- Create: `examples/user-mock/e2e/run-e2e.sh`
- Create: `examples/user-mock/e2e/start-server.mjs`

The orchestration script: pack runtime → build plugin (composite) → smithy build → install → build → start server with admin enabled → run tests → tear down.

The runtime tarball reference embedded in the generated `package.json` is `file:../../../../../../../runtime/smithy-mock-generator-runtime-0.0.0.tgz`. The script must produce that tarball BEFORE running smithy build so npm install resolves.

- [ ] **Step 1: Write `examples/user-mock/e2e/start-server.mjs`**

The generated `index.ts` shim doesn't accept a config; it boots with all defaults. We need admin enabled and a random port. Use a wrapper script that imports the generated `createMockServer` and listens with the right config. The wrapper writes `address.json` so the orchestration script can read the assigned ports.

```js
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const generated = join(__dirname, '..', 'build', 'smithyprojections', 'user-mock-example', 'source', 'mock-server', 'dist', 'index.js');

const { createMockServer } = await import(generated);

const server = createMockServer({
  server: { port: 0, host: '127.0.0.1', hotReload: false },
  admin: { enabled: true, port: 0, host: '127.0.0.1' },
  validation: 'strict',
  defaults: { latencyMs: 0, failureRate: 0 },
  operations: {},
  scenarios: {},
  state: { randomSeed: 1 },
  auth: {},
});

// server.listen() wraps fastify.listen() and returns { host, port } directly.
const main = await server.listen(0, '127.0.0.1');
const admin = server.listenAdmin
  ? await server.listenAdmin(0, '127.0.0.1')
  : null;

const out = {
  baseUrl: `http://${main.host}:${main.port}`,
  adminUrl: admin ? `http://${admin.host}:${admin.port}` : null,
};
writeFileSync(join(__dirname, 'address.json'), JSON.stringify(out, null, 2));
console.log(`server: ${out.baseUrl}  admin: ${out.adminUrl ?? '(disabled)'}`);

process.on('SIGTERM', async () => { await server.close(); process.exit(0); });
process.on('SIGINT', async () => { await server.close(); process.exit(0); });
```

- [ ] **Step 2: Write `examples/user-mock/e2e/run-e2e.sh`**

```bash
#!/usr/bin/env bash
# End-to-end pipeline:
# 1) pack runtime → 2) smithy build → 3) drop tarball next to generated package.json
# 4) install + build generated → 5) start server in background → 6) run node:test → 7) tear down

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
EXAMPLE_DIR="$REPO_ROOT/examples/user-mock"
GEN_DIR="$EXAMPLE_DIR/build/smithyprojections/user-mock-example/source/mock-server"
E2E_DIR="$EXAMPLE_DIR/e2e"
RUNTIME_DIR="$REPO_ROOT/runtime"

echo "=== 1. Pack runtime ==="
cd "$RUNTIME_DIR"
npm install --silent
npm run build --silent
RUNTIME_TGZ="$(npm pack --silent)"
test -f "$RUNTIME_DIR/$RUNTIME_TGZ"

echo "=== 2. Generate via smithy build (composite picks up :plugin) ==="
cd "$EXAMPLE_DIR"
./gradlew --no-daemon -q smithyBuild
test -f "$GEN_DIR/package.json"
test -f "$GEN_DIR/src/index.ts"

echo "=== 3. Drop runtime.tgz next to the generated package.json ==="
cp "$RUNTIME_DIR/$RUNTIME_TGZ" "$GEN_DIR/runtime.tgz"

echo "=== 4. Install + build generated package ==="
cd "$GEN_DIR"
npm install --silent
npm run build --silent
test -f "$GEN_DIR/dist/index.js"

echo "=== 5. Start server in background ==="
cd "$E2E_DIR"
rm -f address.json
node start-server.mjs &
SERVER_PID=$!
trap "kill $SERVER_PID 2>/dev/null || true; wait $SERVER_PID 2>/dev/null || true" EXIT

# Wait up to 10s for address.json to appear.
for i in $(seq 1 100); do
  if [ -f "$E2E_DIR/address.json" ]; then break; fi
  sleep 0.1
done
test -f "$E2E_DIR/address.json"

BASE_URL="$(node -e "console.log(JSON.parse(require('fs').readFileSync('address.json','utf8')).baseUrl)")"
ADMIN_URL="$(node -e "const a=JSON.parse(require('fs').readFileSync('address.json','utf8')).adminUrl; console.log(a||'')")"

echo "=== 6. Run e2e tests ==="
echo "    base=$BASE_URL"
echo "    admin=$ADMIN_URL"
E2E_BASE_URL="$BASE_URL" E2E_ADMIN_URL="$ADMIN_URL" node --test test-server.mjs

echo "=== 7. Done ==="
```

Make it executable:

```bash
chmod +x examples/user-mock/e2e/run-e2e.sh
```

- [ ] **Step 3: First end-to-end run**

```bash
bash examples/user-mock/e2e/run-e2e.sh
```

Expected: BUILD SUCCESSFUL through every step; the node:test summary at the end shows 3 tests passing (CRUD, validation, admin scenarios).

If `npm install` fails on the generated package with "Could not resolve runtime.tgz": Step 3 of the script didn't put the tarball in `$GEN_DIR/runtime.tgz`. Verify with `ls "$GEN_DIR/runtime.tgz"`. The flow is `gradle smithyBuild → cp tarball → npm install` — if you re-run `gradle smithyBuild` after Step 3, it may wipe the tarball; rerun the full script.

If `start-server.mjs` fails with "createMockServer is not a function": the generated `index.ts` exports `createMockServer`. Verify by `cat $GEN_DIR/dist/index.js` — should show the export.

If the admin scenario test cannot reach the admin server: confirm `start-server.mjs` printed a non-null admin URL and that `address.json` reflects it. The runtime's `listenAdmin` returns `{ host, port }` only when `config.admin.enabled = true`.

- [ ] **Step 4: Commit**

```bash
git add examples/user-mock/e2e/run-e2e.sh examples/user-mock/e2e/start-server.mjs
git commit -m "feat(example): e2e orchestration packs runtime, builds, runs HTTP smoke" \
  -m "Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

## Task 8: Example README

**Files:**
- Create: `examples/user-mock/README.md`

- [ ] **Step 1: Write `examples/user-mock/README.md`**

```markdown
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
```

- [ ] **Step 2: Commit**

```bash
git add examples/user-mock/README.md
git commit -m "docs(example): README for the user-mock end-to-end example" \
  -m "Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

## Task 9: CI workflow — runtime + plugin jobs

**Files:**
- Create: `.github/workflows/ci.yml`

- [ ] **Step 1: Write `.github/workflows/ci.yml` with the two parallel jobs**

```yaml
name: ci

on:
  push:
    branches: [main]
    tags: ['*']
  pull_request:
    branches: [main]

jobs:
  runtime:
    name: runtime (Node 20)
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: runtime
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
          cache-dependency-path: runtime/package-lock.json
      - run: npm ci
      - run: npx tsc --noEmit
      - run: npx vitest run --reporter=basic

  plugin:
    name: plugin (JDK 17)
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: plugin
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: 17
      - uses: gradle/actions/setup-gradle@v4
      - run: ./gradlew --no-daemon test jar
```

- [ ] **Step 2: Commit**

```bash
git add .github/workflows/ci.yml
git commit -m "ci: runtime + plugin jobs" \
  -m "Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

## Task 10: CI workflow — e2e job

**Files:**
- Modify: `.github/workflows/ci.yml`

- [ ] **Step 1: Append the e2e job to `.github/workflows/ci.yml`**

```yaml
  e2e:
    name: e2e (user-mock)
    runs-on: ubuntu-latest
    needs: [runtime, plugin]
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
          cache-dependency-path: runtime/package-lock.json
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: 17
      - uses: gradle/actions/setup-gradle@v4
      - run: bash examples/user-mock/e2e/run-e2e.sh
```

- [ ] **Step 2: Commit**

```bash
git add .github/workflows/ci.yml
git commit -m "ci: e2e job runs the user-mock orchestration on every push" \
  -m "Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>"
```

---

## Task 11: Final verification

- [ ] **Step 1: Clean rebuild from a fresh state**

```bash
cd plugin && ./gradlew --no-daemon clean
cd ../examples/user-mock && ./gradlew --no-daemon clean
rm -rf runtime/smithy-mock-generator-runtime-0.0.0.tgz runtime/dist runtime/node_modules
rm -rf examples/user-mock/build examples/user-mock/e2e/node_modules examples/user-mock/e2e/address.json
cd ..
```

- [ ] **Step 2: Run runtime suite**

```bash
cd runtime && npm install && npx tsc --noEmit && npx vitest run --reporter=basic
```

Expected: 119/120 tests pass (the watch.test.ts known flake may or may not fire). Typecheck clean.

- [ ] **Step 3: Run plugin suite**

```bash
cd plugin && ./gradlew --no-daemon test
```

Expected: 57 tests pass.

- [ ] **Step 4: Run end-to-end**

```bash
cd /Users/natarajankannan/src/smithy-mock-generator
bash examples/user-mock/e2e/run-e2e.sh
```

Expected: every step completes with BUILD SUCCESSFUL. node:test reports 3 passing tests.

- [ ] **Step 5: CI dry-run via `act` (optional)**

If `act` is installed, run the full workflow locally:

```bash
act push -j runtime -j plugin -j e2e
```

If `act` is not installed, this step is skipped — CI will validate on the next push.

- [ ] **Step 6: Push**

```bash
git push origin main
```

---

## Summary of plan

This plan delivers `examples/user-mock/` — a runnable, CI-validated end-to-end demonstration that ties runtime + plugin together. The plugin's optional `runtimeReference` field (Task 1) lets the example reference a locally-packed runtime tarball without touching the runtime's npm registry status. A small shell orchestration script (Task 7) chains pack → build → install → boot → test → kill, and the same script runs in CI (Task 10).

Once this plan completes, the project has three independently-tagged, independently-verifiable artifacts (`v0.0.0` runtime, `plugin-v0.0.0`, and a working e2e example), with CI catching version skew between them on every push.
