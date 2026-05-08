# Smithy Mock Generator — Plugin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Kotlin Smithy plugin that, given a Smithy model, emits a runnable TypeScript Node project under `build/smithyprojections/<projection>/<service>/mock-server/`, depending on `@smithy-mock-generator/runtime` (already shipped in plan 1).

**Architecture:** Three-phase pipeline inside a `SmithyBuildPlugin`: (1) Discovery walks the target service collecting operations and classifying lifecycles; (2) Descriptor extraction produces JSON-serializable shape and operation descriptor tables; (3) Emission writes the descriptor tables, per-shape TS types, per-operation files, and the supporting project skeleton (`package.json`, `tsconfig.json`, `index.ts`, `README.md`, `mock-config.example.yaml`). A custom `@mock#stateful` trait is shipped inside the plugin JAR to let users mark non-resource operations. Correctness is gated by **golden tests** that diff generator output against checked-in fixture trees.

**Tech Stack:** Kotlin 2.0, Gradle 8 (Kotlin DSL), JDK 17, Smithy 1.50.x (`software.amazon.smithy:smithy-build`, `smithy-model`, `smithy-codegen-core`), JUnit 5 + AssertJ for tests, jackson-databind for the build-time YAML/JSON config validator. The plugin produces output consumed by the `@smithy-mock-generator/runtime` package created in plan 1 (now tagged `v0.0.0`).

---

## Repository orientation

Work happens under `plugin/` at the repo root. The runtime (under `runtime/`) is already complete and tagged `v0.0.0` — do not modify it from this plan. Generated output should depend on `"@smithy-mock-generator/runtime": "^0.0.0"`.

The runtime's public API (verified in `runtime/src/index.ts`) the generator must target:

```ts
createMockServer(opts: {
  shapes: ShapeTable;          // Record<ShapeId, ShapeDescriptor>
  operations: OperationDescriptor[];
  config: MockConfig;
  configPath?: string;
}): MockServer;
```

The descriptor type shapes are defined in `runtime/src/descriptors/shape.ts` and `runtime/src/descriptors/operation.ts`. Read these BEFORE writing emission code — the generated TypeScript MUST satisfy these types exactly:

- `ShapeDescriptor` — discriminated union by `kind`: `'string' | 'integer' | 'long' | 'float' | 'double' | 'boolean' | 'timestamp' | 'blob' | 'enum' | 'list' | 'map' | 'structure' | 'union'`.
- `MemberDescriptor` — `{ target: ShapeId; traits: MemberTraits }`.
- `MemberTraits` — optional fields: `required`, `length: { min?, max? }`, `range: { min?, max? }`, `pattern`, `idempotencyToken`, `httpLabel`, `httpQuery`, `httpHeader`, `httpPayload`, `resourceIdentifier`, plus boolean `error: 'client' | 'server'` (rare on members; mostly structure-level).
- `StructureDescriptor.errorTrait` — `{ type: 'client' | 'server'; httpCode?: number }` for shapes marked `@error`.
- `OperationDescriptor` — `{ id; input; output; errors; http: { method; uri; code }; resource?; lifecycle?: 'create'|'read'|'update'|'delete'|'list'|'put'; paginated?; auth?; examples? }`.

When this plan says "the descriptor types", it always means those.

---

## Task 1: Scaffold the plugin Gradle project

**Files:**
- Create: `plugin/build.gradle.kts`
- Create: `plugin/settings.gradle.kts`
- Create: `plugin/gradle.properties`
- Create: `plugin/.gitignore`
- Create: `plugin/src/main/kotlin/com/juspay/smithy/mock/.gitkeep`
- Create: `plugin/src/test/kotlin/com/juspay/smithy/mock/.gitkeep`

- [ ] **Step 1: Generate the Gradle wrapper**

Run from the repo root:

```bash
cd plugin
gradle wrapper --gradle-version 8.9
cd ..
```

Expected: `plugin/gradlew`, `plugin/gradlew.bat`, `plugin/gradle/wrapper/gradle-wrapper.jar`, `plugin/gradle/wrapper/gradle-wrapper.properties`.

If `gradle` is not on PATH, install it (`brew install gradle` on macOS) and retry.

- [ ] **Step 2: Write `plugin/settings.gradle.kts`**

```kotlin
rootProject.name = "smithy-mock-generator-plugin"
```

- [ ] **Step 3: Write `plugin/gradle.properties`**

```
org.gradle.jvmargs=-Xmx2g -Dfile.encoding=UTF-8
kotlin.code.style=official
```

- [ ] **Step 4: Write `plugin/build.gradle.kts`**

```kotlin
plugins {
    kotlin("jvm") version "2.0.20"
    `java-library`
    `maven-publish`
}

group = "com.juspay.smithy"
version = "0.0.0"

repositories {
    mavenCentral()
}

java {
    toolchain {
        languageVersion = JavaLanguageVersion.of(17)
    }
}

kotlin {
    jvmToolchain(17)
}

dependencies {
    implementation("software.amazon.smithy:smithy-build:1.50.0")
    implementation("software.amazon.smithy:smithy-model:1.50.0")
    implementation("software.amazon.smithy:smithy-codegen-core:1.50.0")
    implementation("com.fasterxml.jackson.core:jackson-databind:2.17.2")
    implementation("com.fasterxml.jackson.dataformat:jackson-dataformat-yaml:2.17.2")

    testImplementation("org.junit.jupiter:junit-jupiter:5.10.3")
    testImplementation("org.assertj:assertj-core:3.26.3")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher:1.10.3")
}

tasks.test {
    useJUnitPlatform()
    testLogging {
        events("passed", "failed", "skipped")
        exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL
    }
}

publishing {
    publications {
        register<MavenPublication>("maven") {
            from(components["java"])
        }
    }
}
```

- [ ] **Step 5: Write `plugin/.gitignore`**

```
.gradle/
build/
out/
*.iml
.idea/
```

- [ ] **Step 6: Create empty source dirs (gitkeep)**

```bash
mkdir -p plugin/src/main/kotlin/com/juspay/smithy/mock
mkdir -p plugin/src/test/kotlin/com/juspay/smithy/mock
mkdir -p plugin/src/main/resources/META-INF/smithy
mkdir -p plugin/src/main/resources/META-INF/services
mkdir -p plugin/src/test/resources
touch plugin/src/main/kotlin/com/juspay/smithy/mock/.gitkeep
touch plugin/src/test/kotlin/com/juspay/smithy/mock/.gitkeep
```

- [ ] **Step 7: Smoke build**

```bash
cd plugin && ./gradlew --no-daemon build
```

Expected: `BUILD SUCCESSFUL`. No source files yet, so `jar` is empty but valid.

- [ ] **Step 8: Commit**

```bash
git add plugin/
git commit -m "chore(plugin): scaffold Gradle Kotlin plugin project"
```

---

## Task 2: Plugin entrypoint + service-loader registration

**Files:**
- Create: `plugin/src/main/kotlin/com/juspay/smithy/mock/MockServerPlugin.kt`
- Create: `plugin/src/main/resources/META-INF/services/software.amazon.smithy.build.SmithyBuildPlugin`
- Create: `plugin/src/test/kotlin/com/juspay/smithy/mock/MockServerPluginSmokeTest.kt`

- [ ] **Step 1: Write the failing test**

`plugin/src/test/kotlin/com/juspay/smithy/mock/MockServerPluginSmokeTest.kt`:

```kotlin
package com.juspay.smithy.mock

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import software.amazon.smithy.build.SmithyBuildPlugin
import java.util.ServiceLoader

class MockServerPluginSmokeTest {
    @Test
    fun `plugin is registered via service loader`() {
        val plugins = ServiceLoader.load(SmithyBuildPlugin::class.java).toList()
        assertThat(plugins.any { it is MockServerPlugin }).isTrue()
    }

    @Test
    fun `plugin reports its name`() {
        val plugin = MockServerPlugin()
        assertThat(plugin.name).isEqualTo("mock-server")
    }
}
```

- [ ] **Step 2: Run test — expected FAIL**

```bash
cd plugin && ./gradlew --no-daemon test
```

Expected: compilation failure, "MockServerPlugin not found".

- [ ] **Step 3: Write `MockServerPlugin.kt`**

```kotlin
package com.juspay.smithy.mock

import software.amazon.smithy.build.PluginContext
import software.amazon.smithy.build.SmithyBuildPlugin

class MockServerPlugin : SmithyBuildPlugin {
    override fun getName(): String = "mock-server"

    override fun execute(context: PluginContext) {
        // Phases will be wired in subsequent tasks.
        // For now just touch the output directory so smithy-build is happy.
        context.fileManifest.writeFile("PLUGIN_PLACEHOLDER", "")
    }
}
```

- [ ] **Step 4: Register via service loader**

`plugin/src/main/resources/META-INF/services/software.amazon.smithy.build.SmithyBuildPlugin`:

```
com.juspay.smithy.mock.MockServerPlugin
```

(File contains exactly that one line, no trailing whitespace.)

- [ ] **Step 5: Run test — expected PASS**

```bash
cd plugin && ./gradlew --no-daemon test
```

Expected: 2 tests pass.

- [ ] **Step 6: Commit**

```bash
git add plugin/src
git commit -m "feat(plugin): SmithyBuildPlugin entrypoint registered via service loader"
```

---

## Task 3: Custom `@mock#stateful` trait

**Files:**
- Create: `plugin/src/main/resources/META-INF/smithy/manifest`
- Create: `plugin/src/main/resources/META-INF/smithy/mock.smithy`
- Create: `plugin/src/test/kotlin/com/juspay/smithy/mock/StatefulTraitTest.kt`

- [ ] **Step 1: Write the failing test**

`plugin/src/test/kotlin/com/juspay/smithy/mock/StatefulTraitTest.kt`:

```kotlin
package com.juspay.smithy.mock

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import software.amazon.smithy.model.Model
import software.amazon.smithy.model.shapes.ShapeId

class StatefulTraitTest {
    @Test
    fun `model that uses mock#stateful trait loads without errors`() {
        val src = """
            ${"$"}version: "2.0"
            namespace example

            use mock#stateful

            @stateful(resource: "example#Item", action: WRITE)
            operation Touch {
                input := { id: String }
                output := { id: String }
            }
        """.trimIndent()

        val model = Model.assembler()
            .discoverModels(this::class.java.classLoader)
            .addUnparsedModel("example.smithy", src)
            .assemble()
            .unwrap()

        val touch = model.expectShape(ShapeId.from("example#Touch"))
        val trait = touch.findTrait(ShapeId.from("mock#stateful"))
        assertThat(trait).isPresent
    }
}
```

- [ ] **Step 2: Run test — expected FAIL**

```bash
cd plugin && ./gradlew --no-daemon test --tests StatefulTraitTest
```

Expected: model assembly fails because `mock#stateful` is not on the classpath.

- [ ] **Step 3: Write the trait model**

`plugin/src/main/resources/META-INF/smithy/mock.smithy`:

```
$version: "2.0"

namespace mock

@trait(selector: "operation")
structure stateful {
    @required
    resource: String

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

- [ ] **Step 4: Register the model in the manifest**

`plugin/src/main/resources/META-INF/smithy/manifest`:

```
mock.smithy
```

(Single line, no trailing whitespace.)

- [ ] **Step 5: Run test — expected PASS**

```bash
cd plugin && ./gradlew --no-daemon test --tests StatefulTraitTest
```

Expected: 1 test passes.

- [ ] **Step 6: Commit**

```bash
git add plugin/src
git commit -m "feat(plugin): @mock#stateful trait shipped in plugin JAR"
```

---

## Task 4: Plugin config schema

**Files:**
- Create: `plugin/src/main/kotlin/com/juspay/smithy/mock/config/PluginConfig.kt`
- Create: `plugin/src/test/kotlin/com/juspay/smithy/mock/config/PluginConfigTest.kt`

The plugin block in `smithy-build.json` arrives as a Smithy `ObjectNode`. Parse it into a typed `PluginConfig` data class, with validation.

- [ ] **Step 1: Write the failing tests**

`plugin/src/test/kotlin/com/juspay/smithy/mock/config/PluginConfigTest.kt`:

```kotlin
package com.juspay.smithy.mock.config

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import software.amazon.smithy.model.node.Node

class PluginConfigTest {
    @Test
    fun `parses minimal valid config`() {
        val node = Node.parse(
            """{ "service": "com.example#Foo", "packageName": "@scope/foo-mock", "packageVersion": "1.2.3" }"""
        ).expectObjectNode()

        val cfg = PluginConfig.from(node)
        assertThat(cfg.service).isEqualTo("com.example#Foo")
        assertThat(cfg.packageName).isEqualTo("@scope/foo-mock")
        assertThat(cfg.packageVersion).isEqualTo("1.2.3")
        assertThat(cfg.validateConfig).isEmpty()
    }

    @Test
    fun `parses validateConfig list`() {
        val node = Node.parse(
            """{ "packageName": "@x/y", "packageVersion": "0.1.0", "validateConfig": ["a.yaml", "b.yaml"] }"""
        ).expectObjectNode()

        val cfg = PluginConfig.from(node)
        assertThat(cfg.validateConfig).containsExactly("a.yaml", "b.yaml")
    }

    @Test
    fun `service is optional`() {
        val node = Node.parse("""{ "packageName": "@x/y", "packageVersion": "0.1.0" }""").expectObjectNode()
        val cfg = PluginConfig.from(node)
        assertThat(cfg.service).isNull()
    }

    @Test
    fun `missing packageName fails with clear error`() {
        val node = Node.parse("""{ "packageVersion": "0.1.0" }""").expectObjectNode()
        assertThatThrownBy { PluginConfig.from(node) }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("packageName")
    }

    @Test
    fun `missing packageVersion fails with clear error`() {
        val node = Node.parse("""{ "packageName": "@x/y" }""").expectObjectNode()
        assertThatThrownBy { PluginConfig.from(node) }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("packageVersion")
    }
}
```

- [ ] **Step 2: Run tests — expected FAIL** (compilation, no `PluginConfig`).

```bash
cd plugin && ./gradlew --no-daemon test --tests PluginConfigTest
```

- [ ] **Step 3: Implement `PluginConfig.kt`**

`plugin/src/main/kotlin/com/juspay/smithy/mock/config/PluginConfig.kt`:

```kotlin
package com.juspay.smithy.mock.config

import software.amazon.smithy.model.node.ObjectNode

data class PluginConfig(
    val service: String?,
    val packageName: String,
    val packageVersion: String,
    val validateConfig: List<String>,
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

            return PluginConfig(
                service = service,
                packageName = packageName,
                packageVersion = packageVersion,
                validateConfig = validateConfig,
            )
        }
    }
}
```

- [ ] **Step 4: Run tests — expected PASS**

```bash
cd plugin && ./gradlew --no-daemon test --tests PluginConfigTest
```

Expected: 5 tests pass.

- [ ] **Step 5: Commit**

```bash
git add plugin/src
git commit -m "feat(plugin): typed plugin config parser"
```

---

## Task 5: Service walker + operation discovery

**Files:**
- Create: `plugin/src/main/kotlin/com/juspay/smithy/mock/discovery/ServiceWalker.kt`
- Create: `plugin/src/test/kotlin/com/juspay/smithy/mock/discovery/ServiceWalkerTest.kt`

Given a `Model` and a target service shape id (or null when the model has exactly one service), return the `ServiceShape` and the sorted list of `OperationShape`s transitively bound to it.

- [ ] **Step 1: Write failing test**

`plugin/src/test/kotlin/com/juspay/smithy/mock/discovery/ServiceWalkerTest.kt`:

```kotlin
package com.juspay.smithy.mock.discovery

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import software.amazon.smithy.model.Model

class ServiceWalkerTest {
    private fun model(src: String): Model = Model.assembler()
        .discoverModels(this::class.java.classLoader)
        .addUnparsedModel("test.smithy", src)
        .assemble()
        .unwrap()

    @Test
    fun `picks the only service when none specified`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            service Svc { operations: [Op] }
            operation Op { input := {}, output := {} }
        """.trimIndent())

        val r = ServiceWalker.walk(m, requestedService = null)
        assertThat(r.service.id.toString()).isEqualTo("example#Svc")
        assertThat(r.operations.map { it.id.toString() }).containsExactly("example#Op")
    }

    @Test
    fun `requires service when model has multiple`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            service A { operations: [O] }
            service B { operations: [O] }
            operation O { input := {}, output := {} }
        """.trimIndent())

        assertThatThrownBy { ServiceWalker.walk(m, requestedService = null) }
            .hasMessageContaining("multiple services")
    }

    @Test
    fun `picks the requested service by id`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            service A { operations: [Oa] }
            service B { operations: [Ob] }
            operation Oa { input := {}, output := {} }
            operation Ob { input := {}, output := {} }
        """.trimIndent())

        val r = ServiceWalker.walk(m, requestedService = "example#B")
        assertThat(r.operations.map { it.id.toString() }).containsExactly("example#Ob")
    }

    @Test
    fun `collects operations bound through resources`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            service Svc { resources: [User] }
            resource User {
                identifiers: { userId: String },
                read: GetUser,
                list: ListUsers,
            }
            @readonly
            operation GetUser { input := { @required userId: String }, output := { user: UserData } }
            @readonly
            operation ListUsers { input := {}, output := { users: UserList } }
            structure UserData { userId: String, name: String }
            list UserList { member: UserData }
        """.trimIndent())

        val r = ServiceWalker.walk(m, requestedService = null)
        assertThat(r.operations.map { it.id.toString() })
            .containsExactlyInAnyOrder("example#GetUser", "example#ListUsers")
    }
}
```

- [ ] **Step 2: Run test — expected FAIL**

```bash
cd plugin && ./gradlew --no-daemon test --tests ServiceWalkerTest
```

- [ ] **Step 3: Implement `ServiceWalker.kt`**

`plugin/src/main/kotlin/com/juspay/smithy/mock/discovery/ServiceWalker.kt`:

```kotlin
package com.juspay.smithy.mock.discovery

import software.amazon.smithy.model.Model
import software.amazon.smithy.model.knowledge.TopDownIndex
import software.amazon.smithy.model.shapes.OperationShape
import software.amazon.smithy.model.shapes.ServiceShape
import software.amazon.smithy.model.shapes.ShapeId

data class ServiceDiscovery(
    val service: ServiceShape,
    val operations: List<OperationShape>,
)

object ServiceWalker {
    fun walk(model: Model, requestedService: String?): ServiceDiscovery {
        val services = model.serviceShapes.toList()
        val service = when {
            requestedService != null -> {
                val id = ShapeId.from(requestedService)
                services.firstOrNull { it.id == id }
                    ?: error("service '$requestedService' not found in model")
            }
            services.size == 1 -> services.single()
            services.isEmpty() -> error("model has no service shapes")
            else -> error("model has multiple services (${services.joinToString { it.id.toString() }}); set 'service' in plugin config")
        }
        val ops = TopDownIndex.of(model)
            .getContainedOperations(service)
            .sortedBy { it.id.toString() }
        return ServiceDiscovery(service, ops)
    }
}
```

- [ ] **Step 4: Run tests — expected PASS**

```bash
cd plugin && ./gradlew --no-daemon test --tests ServiceWalkerTest
```

Expected: 4 tests pass.

- [ ] **Step 5: Commit**

```bash
git add plugin/src
git commit -m "feat(plugin): service walker discovers bound operations"
```

---

## Task 6: Operation classification (lifecycle + stateful)

**Files:**
- Create: `plugin/src/main/kotlin/com/juspay/smithy/mock/discovery/OperationClassifier.kt`
- Create: `plugin/src/test/kotlin/com/juspay/smithy/mock/discovery/OperationClassifierTest.kt`

For each operation, decide:
- `lifecycle`: one of `create | read | update | delete | list | put | null`
- `resource`: shape id of the resource it operates on (or null)
- The classifier checks resource bindings first, then falls back to the `@mock#stateful` trait.

- [ ] **Step 1: Write the failing tests**

`plugin/src/test/kotlin/com/juspay/smithy/mock/discovery/OperationClassifierTest.kt`:

```kotlin
package com.juspay.smithy.mock.discovery

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import software.amazon.smithy.model.Model
import software.amazon.smithy.model.shapes.ShapeId

class OperationClassifierTest {
    private fun model(src: String): Model = Model.assembler()
        .discoverModels(this::class.java.classLoader)
        .addUnparsedModel("t.smithy", src)
        .assemble()
        .unwrap()

    private val src = """
        ${"$"}version: "2.0"
        namespace example
        use mock#stateful

        service Svc { resources: [User], operations: [Touch, Stateless] }

        resource User {
            identifiers: { userId: String },
            create: CreateUser,
            read: GetUser,
            update: UpdateUser,
            delete: DeleteUser,
            list: ListUsers,
            put: PutUser,
        }

        operation CreateUser { input := { name: String }, output := { user: UserData } }
        @readonly operation GetUser { input := { @required userId: String }, output := { user: UserData } }
        operation UpdateUser { input := { @required userId: String }, output := { user: UserData } }
        @idempotent operation PutUser { input := { @required userId: String }, output := { user: UserData } }
        operation DeleteUser { input := { @required userId: String }, output := {} }
        @readonly operation ListUsers { input := {}, output := { users: UserList } }

        @stateful(resource: "example#User", action: WRITE)
        operation Touch { input := { @required userId: String }, output := {} }

        operation Stateless { input := {}, output := {} }

        structure UserData { userId: String, name: String }
        list UserList { member: UserData }
    """.trimIndent()

    @Test
    fun `classifies all six lifecycle slots`() {
        val m = model(src)
        val cls = OperationClassifier(m)
        fun lc(name: String) = cls.classify(m.expectShape(ShapeId.from("example#$name")).asOperationShape().get()).lifecycle

        assertThat(lc("CreateUser")).isEqualTo(Lifecycle.CREATE)
        assertThat(lc("GetUser")).isEqualTo(Lifecycle.READ)
        assertThat(lc("UpdateUser")).isEqualTo(Lifecycle.UPDATE)
        assertThat(lc("DeleteUser")).isEqualTo(Lifecycle.DELETE)
        assertThat(lc("ListUsers")).isEqualTo(Lifecycle.LIST)
        assertThat(lc("PutUser")).isEqualTo(Lifecycle.PUT)
    }

    @Test
    fun `lifecycle ops report their resource shape id`() {
        val m = model(src)
        val cls = OperationClassifier(m)
        val r = cls.classify(m.expectShape(ShapeId.from("example#GetUser")).asOperationShape().get())
        assertThat(r.resource).isEqualTo("example#User")
    }

    @Test
    fun `mock#stateful trait yields a synthetic lifecycle from action`() {
        val m = model(src)
        val cls = OperationClassifier(m)
        val r = cls.classify(m.expectShape(ShapeId.from("example#Touch")).asOperationShape().get())
        // WRITE maps to UPDATE (closest semantic match: mutates state, no creation/deletion).
        assertThat(r.lifecycle).isEqualTo(Lifecycle.UPDATE)
        assertThat(r.resource).isEqualTo("example#User")
    }

    @Test
    fun `stateless op gets null lifecycle`() {
        val m = model(src)
        val cls = OperationClassifier(m)
        val r = cls.classify(m.expectShape(ShapeId.from("example#Stateless")).asOperationShape().get())
        assertThat(r.lifecycle).isNull()
        assertThat(r.resource).isNull()
    }
}
```

- [ ] **Step 2: Run — expected FAIL** (compilation, no `OperationClassifier` / `Lifecycle`).

- [ ] **Step 3: Implement `OperationClassifier.kt`**

`plugin/src/main/kotlin/com/juspay/smithy/mock/discovery/OperationClassifier.kt`:

```kotlin
package com.juspay.smithy.mock.discovery

import software.amazon.smithy.model.Model
import software.amazon.smithy.model.shapes.OperationShape
import software.amazon.smithy.model.shapes.ResourceShape
import software.amazon.smithy.model.shapes.ShapeId

enum class Lifecycle { CREATE, READ, UPDATE, DELETE, LIST, PUT }

data class Classification(
    val lifecycle: Lifecycle?,
    val resource: String?,
)

class OperationClassifier(private val model: Model) {
    private val lifecycleByOp: Map<ShapeId, Pair<Lifecycle, String>> by lazy {
        val acc = mutableMapOf<ShapeId, Pair<Lifecycle, String>>()
        model.resourceShapes.forEach { res -> bindResource(res, acc) }
        acc
    }

    fun classify(op: OperationShape): Classification {
        lifecycleByOp[op.id]?.let { (lc, res) -> return Classification(lc, res) }
        // Fallback: @mock#stateful
        val stateful = op.findTrait(STATEFUL_ID).orElse(null) ?: return Classification(null, null)
        val obj = stateful.toNode().expectObjectNode()
        val resource = obj.getStringMember("resource").get().value
        val action = obj.getStringMember("action").get().value
        val lc = when (action) {
            "READ" -> Lifecycle.READ
            "WRITE" -> Lifecycle.UPDATE
            "DELETE" -> Lifecycle.DELETE
            else -> error("unknown stateful action: $action")
        }
        return Classification(lc, resource)
    }

    private fun bindResource(res: ResourceShape, acc: MutableMap<ShapeId, Pair<Lifecycle, String>>) {
        res.create.ifPresent { acc[it] = Lifecycle.CREATE to res.id.toString() }
        res.read.ifPresent { acc[it] = Lifecycle.READ to res.id.toString() }
        res.update.ifPresent { acc[it] = Lifecycle.UPDATE to res.id.toString() }
        res.delete.ifPresent { acc[it] = Lifecycle.DELETE to res.id.toString() }
        res.list.ifPresent { acc[it] = Lifecycle.LIST to res.id.toString() }
        res.put.ifPresent { acc[it] = Lifecycle.PUT to res.id.toString() }
    }

    companion object {
        val STATEFUL_ID: ShapeId = ShapeId.from("mock#stateful")
    }
}
```

- [ ] **Step 4: Run — expected PASS** (4 tests).

- [ ] **Step 5: Commit**

```bash
git add plugin/src
git commit -m "feat(plugin): operation lifecycle + @mock#stateful classifier"
```

---

## Task 7: Auth + paginated resolution

**Files:**
- Create: `plugin/src/main/kotlin/com/juspay/smithy/mock/discovery/AuthResolver.kt`
- Create: `plugin/src/main/kotlin/com/juspay/smithy/mock/discovery/PaginatedResolver.kt`
- Create: `plugin/src/test/kotlin/com/juspay/smithy/mock/discovery/AuthResolverTest.kt`
- Create: `plugin/src/test/kotlin/com/juspay/smithy/mock/discovery/PaginatedResolverTest.kt`

- [ ] **Step 1: Failing tests for AuthResolver**

`plugin/src/test/kotlin/com/juspay/smithy/mock/discovery/AuthResolverTest.kt`:

```kotlin
package com.juspay.smithy.mock.discovery

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import software.amazon.smithy.model.Model
import software.amazon.smithy.model.shapes.ShapeId

class AuthResolverTest {
    private fun model(src: String): Model = Model.assembler()
        .discoverModels(this::class.java.classLoader)
        .addUnparsedModel("t.smithy", src)
        .assemble()
        .unwrap()

    @Test
    fun `service-level auth applies to operations without override`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            @httpBearerAuth
            @auth([httpBearerAuth])
            service Svc { operations: [Op] }
            operation Op { input := {}, output := {} }
        """.trimIndent())

        val svc = m.expectShape(ShapeId.from("example#Svc")).asServiceShape().get()
        val op = m.expectShape(ShapeId.from("example#Op")).asOperationShape().get()

        val req = AuthResolver.resolve(m, svc, op)
        assertThat(req?.schemes).containsExactly("smithy.api#httpBearerAuth")
        assertThat(req?.optional).isFalse()
    }

    @Test
    fun `operation-level @auth overrides service-level`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            @httpBearerAuth
            @httpApiKeyAuth(name: "x-api-key", in: "header")
            @auth([httpBearerAuth])
            service Svc { operations: [Op] }
            @auth([httpApiKeyAuth])
            operation Op { input := {}, output := {} }
        """.trimIndent())

        val svc = m.expectShape(ShapeId.from("example#Svc")).asServiceShape().get()
        val op = m.expectShape(ShapeId.from("example#Op")).asOperationShape().get()

        val req = AuthResolver.resolve(m, svc, op)
        assertThat(req?.schemes).containsExactly("smithy.api#httpApiKeyAuth")
    }

    @Test
    fun `optional auth marks the requirement optional`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            @httpBearerAuth
            @auth([httpBearerAuth])
            service Svc { operations: [Op] }
            @optionalAuth
            operation Op { input := {}, output := {} }
        """.trimIndent())

        val svc = m.expectShape(ShapeId.from("example#Svc")).asServiceShape().get()
        val op = m.expectShape(ShapeId.from("example#Op")).asOperationShape().get()
        val req = AuthResolver.resolve(m, svc, op)
        assertThat(req?.optional).isTrue()
    }

    @Test
    fun `no auth schemes returns null`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            service Svc { operations: [Op] }
            operation Op { input := {}, output := {} }
        """.trimIndent())

        val svc = m.expectShape(ShapeId.from("example#Svc")).asServiceShape().get()
        val op = m.expectShape(ShapeId.from("example#Op")).asOperationShape().get()
        assertThat(AuthResolver.resolve(m, svc, op)).isNull()
    }
}
```

- [ ] **Step 2: Failing tests for PaginatedResolver**

`plugin/src/test/kotlin/com/juspay/smithy/mock/discovery/PaginatedResolverTest.kt`:

```kotlin
package com.juspay.smithy.mock.discovery

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import software.amazon.smithy.model.Model
import software.amazon.smithy.model.shapes.ShapeId

class PaginatedResolverTest {
    private fun model(src: String): Model = Model.assembler()
        .discoverModels(this::class.java.classLoader)
        .addUnparsedModel("t.smithy", src)
        .assemble()
        .unwrap()

    @Test
    fun `extracts paginated config from operation`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            service Svc { operations: [List] }
            @readonly
            @paginated(inputToken: "nextToken", outputToken: "nextToken", pageSize: "max", items: "items")
            operation List { input := { nextToken: String, max: Integer }, output := { items: ItemList, nextToken: String } }
            list ItemList { member: String }
        """.trimIndent())

        val svc = m.expectShape(ShapeId.from("example#Svc")).asServiceShape().get()
        val op = m.expectShape(ShapeId.from("example#List")).asOperationShape().get()

        val cfg = PaginatedResolver.resolve(svc, op)
        assertThat(cfg).isNotNull
        assertThat(cfg!!.inputToken).isEqualTo("nextToken")
        assertThat(cfg.outputToken).isEqualTo("nextToken")
        assertThat(cfg.pageSize).isEqualTo("max")
        assertThat(cfg.items).isEqualTo("items")
    }

    @Test
    fun `non-paginated op returns null`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            service Svc { operations: [Op] }
            operation Op { input := {}, output := {} }
        """.trimIndent())

        val svc = m.expectShape(ShapeId.from("example#Svc")).asServiceShape().get()
        val op = m.expectShape(ShapeId.from("example#Op")).asOperationShape().get()
        assertThat(PaginatedResolver.resolve(svc, op)).isNull()
    }
}
```

- [ ] **Step 3: Run — expected FAIL**

- [ ] **Step 4: Implement `AuthResolver.kt`**

`plugin/src/main/kotlin/com/juspay/smithy/mock/discovery/AuthResolver.kt`:

```kotlin
package com.juspay.smithy.mock.discovery

import software.amazon.smithy.model.Model
import software.amazon.smithy.model.knowledge.ServiceIndex
import software.amazon.smithy.model.shapes.OperationShape
import software.amazon.smithy.model.shapes.ServiceShape
import software.amazon.smithy.model.traits.OptionalAuthTrait

data class AuthRequirement(val schemes: List<String>, val optional: Boolean)

object AuthResolver {
    fun resolve(model: Model, service: ServiceShape, op: OperationShape): AuthRequirement? {
        val index = ServiceIndex.of(model)
        val schemes = index.getEffectiveAuthSchemes(service, op)
            .map { (id, _) -> id.toString() }
            .toList()
        if (schemes.isEmpty()) return null
        val optional = op.hasTrait(OptionalAuthTrait::class.java)
        return AuthRequirement(schemes, optional)
    }
}
```

- [ ] **Step 5: Implement `PaginatedResolver.kt`**

`plugin/src/main/kotlin/com/juspay/smithy/mock/discovery/PaginatedResolver.kt`:

```kotlin
package com.juspay.smithy.mock.discovery

import software.amazon.smithy.model.shapes.OperationShape
import software.amazon.smithy.model.shapes.ServiceShape
import software.amazon.smithy.model.traits.PaginatedTrait

data class PaginatedConfig(
    val inputToken: String?,
    val outputToken: String?,
    val pageSize: String?,
    val items: String?,
)

object PaginatedResolver {
    fun resolve(service: ServiceShape, op: OperationShape): PaginatedConfig? {
        val merged = op.getTrait(PaginatedTrait::class.java).orElse(null)
            ?.merge(service.getTrait(PaginatedTrait::class.java).orElse(null))
            ?: return null
        return PaginatedConfig(
            inputToken = merged.inputToken.orElse(null),
            outputToken = merged.outputToken.orElse(null),
            pageSize = merged.pageSize.orElse(null),
            items = merged.items.orElse(null),
        )
    }
}
```

- [ ] **Step 6: Run tests — expected PASS** (6 tests across both files).

```bash
cd plugin && ./gradlew --no-daemon test --tests AuthResolverTest --tests PaginatedResolverTest
```

- [ ] **Step 7: Commit**

```bash
git add plugin/src
git commit -m "feat(plugin): auth + paginated trait resolvers"
```

---

## Task 8: Trait extractor

**Files:**
- Create: `plugin/src/main/kotlin/com/juspay/smithy/mock/descriptors/TraitExtractor.kt`
- Create: `plugin/src/test/kotlin/com/juspay/smithy/mock/descriptors/TraitExtractorTest.kt`

Read the descriptor-relevant traits off a `MemberShape` (or `Shape` for top-level traits) and return a `MemberTraits` data class that mirrors the runtime's `MemberTraits` shape.

- [ ] **Step 1: Failing tests**

`plugin/src/test/kotlin/com/juspay/smithy/mock/descriptors/TraitExtractorTest.kt`:

```kotlin
package com.juspay.smithy.mock.descriptors

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import software.amazon.smithy.model.Model
import software.amazon.smithy.model.shapes.ShapeId

class TraitExtractorTest {
    private fun model(src: String): Model = Model.assembler()
        .discoverModels(this::class.java.classLoader)
        .addUnparsedModel("t.smithy", src)
        .assemble()
        .unwrap()

    @Test
    fun `extracts required, length, range, pattern, idempotencyToken`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            structure S {
                @required
                @length(min: 1, max: 50)
                @pattern("^[a-z]+${"$"}")
                name: String,

                @range(min: 0, max: 150)
                age: Integer,

                @idempotencyToken
                token: String,
            }
        """.trimIndent())

        val struct = m.expectShape(ShapeId.from("example#S"))
        val name = struct.allMembers.getValue("name")
        val age = struct.allMembers.getValue("age")
        val token = struct.allMembers.getValue("token")

        val tName = TraitExtractor.fromMember(name)
        assertThat(tName.required).isTrue()
        assertThat(tName.length?.min).isEqualTo(1L)
        assertThat(tName.length?.max).isEqualTo(50L)
        assertThat(tName.pattern).isEqualTo("^[a-z]+${"$"}")

        val tAge = TraitExtractor.fromMember(age)
        assertThat(tAge.range?.min?.toInt()).isEqualTo(0)
        assertThat(tAge.range?.max?.toInt()).isEqualTo(150)

        val tToken = TraitExtractor.fromMember(token)
        assertThat(tToken.idempotencyToken).isTrue()
    }

    @Test
    fun `extracts http binding traits`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            structure S {
                @httpLabel
                id: String,

                @httpQuery("max")
                max: Integer,

                @httpHeader("X-Trace")
                trace: String,
            }
        """.trimIndent())

        val struct = m.expectShape(ShapeId.from("example#S"))
        val tId = TraitExtractor.fromMember(struct.allMembers.getValue("id"))
        val tMax = TraitExtractor.fromMember(struct.allMembers.getValue("max"))
        val tTrace = TraitExtractor.fromMember(struct.allMembers.getValue("trace"))

        assertThat(tId.httpLabel).isTrue()
        assertThat(tMax.httpQuery).isEqualTo("max")
        assertThat(tTrace.httpHeader).isEqualTo("X-Trace")
    }

    @Test
    fun `extracts resourceIdentifier mapping`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            resource R { identifiers: { rid: String }, read: Get }
            @readonly operation Get { input := { @required @httpLabel @resourceIdentifier("rid") rid: String }, output := {} }
        """.trimIndent())

        val struct = m.expectShape(ShapeId.from("example#GetInput"))
        val tRid = TraitExtractor.fromMember(struct.allMembers.getValue("rid"))
        assertThat(tRid.resourceIdentifier).isEqualTo("rid")
    }

    @Test
    fun `member without relevant traits yields empty MemberTraits`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            structure S { plain: String }
        """.trimIndent())

        val struct = m.expectShape(ShapeId.from("example#S"))
        val t = TraitExtractor.fromMember(struct.allMembers.getValue("plain"))
        assertThat(t.required).isFalse()
        assertThat(t.length).isNull()
        assertThat(t.range).isNull()
        assertThat(t.pattern).isNull()
    }
}
```

- [ ] **Step 2: Run — expected FAIL**

- [ ] **Step 3: Implement `TraitExtractor.kt`**

`plugin/src/main/kotlin/com/juspay/smithy/mock/descriptors/TraitExtractor.kt`:

```kotlin
package com.juspay.smithy.mock.descriptors

import software.amazon.smithy.model.shapes.MemberShape
import software.amazon.smithy.model.traits.HttpHeaderTrait
import software.amazon.smithy.model.traits.HttpLabelTrait
import software.amazon.smithy.model.traits.HttpPayloadTrait
import software.amazon.smithy.model.traits.HttpQueryTrait
import software.amazon.smithy.model.traits.IdempotencyTokenTrait
import software.amazon.smithy.model.traits.LengthTrait
import software.amazon.smithy.model.traits.PatternTrait
import software.amazon.smithy.model.traits.RangeTrait
import software.amazon.smithy.model.traits.RequiredTrait
import software.amazon.smithy.model.traits.ResourceIdentifierTrait

data class LengthSpec(val min: Long?, val max: Long?)
data class RangeSpec(val min: Number?, val max: Number?)

data class MemberTraits(
    val required: Boolean = false,
    val length: LengthSpec? = null,
    val range: RangeSpec? = null,
    val pattern: String? = null,
    val idempotencyToken: Boolean = false,
    val httpLabel: Boolean = false,
    val httpQuery: String? = null,
    val httpHeader: String? = null,
    val httpPayload: Boolean = false,
    val resourceIdentifier: String? = null,
)

object TraitExtractor {
    fun fromMember(member: MemberShape): MemberTraits {
        val length = member.getTrait(LengthTrait::class.java).orElse(null)?.let {
            LengthSpec(it.min.orElse(null), it.max.orElse(null))
        }
        val range = member.getTrait(RangeTrait::class.java).orElse(null)?.let {
            RangeSpec(
                it.min.map { v -> v as Number }.orElse(null),
                it.max.map { v -> v as Number }.orElse(null),
            )
        }
        return MemberTraits(
            required = member.hasTrait(RequiredTrait::class.java),
            length = length,
            range = range,
            pattern = member.getTrait(PatternTrait::class.java).map { it.value }.orElse(null),
            idempotencyToken = member.hasTrait(IdempotencyTokenTrait::class.java),
            httpLabel = member.hasTrait(HttpLabelTrait::class.java),
            httpQuery = member.getTrait(HttpQueryTrait::class.java).map { it.value }.orElse(null),
            httpHeader = member.getTrait(HttpHeaderTrait::class.java).map { it.value }.orElse(null),
            httpPayload = member.hasTrait(HttpPayloadTrait::class.java),
            resourceIdentifier = member.getTrait(ResourceIdentifierTrait::class.java).map { it.value }.orElse(null),
        )
    }
}
```

- [ ] **Step 4: Run — expected PASS** (4 tests).

- [ ] **Step 5: Commit**

```bash
git add plugin/src
git commit -m "feat(plugin): trait extractor produces runtime-compatible MemberTraits"
```

---

## Task 9: Shape descriptor builder

**Files:**
- Create: `plugin/src/main/kotlin/com/juspay/smithy/mock/descriptors/ShapeDescriptors.kt`
- Create: `plugin/src/main/kotlin/com/juspay/smithy/mock/descriptors/ShapeDescriptorBuilder.kt`
- Create: `plugin/src/test/kotlin/com/juspay/smithy/mock/descriptors/ShapeDescriptorBuilderTest.kt`

Produce per-shape descriptor data classes that, when JSON-serialized, match the runtime's `ShapeDescriptor` discriminated union.

- [ ] **Step 1: Define descriptor data classes — `ShapeDescriptors.kt`**

```kotlin
package com.juspay.smithy.mock.descriptors

sealed class ShapeDescriptor { abstract val kind: String }

data class SimpleDescriptor(override val kind: String) : ShapeDescriptor()
// kinds: "string" | "integer" | "long" | "float" | "double" | "boolean" | "timestamp" | "blob"

data class EnumDescriptor(val members: List<String>) : ShapeDescriptor() { override val kind = "enum" }

data class ListDescriptor(val member: MemberDescriptor, val traits: ContainerTraits? = null) : ShapeDescriptor() { override val kind = "list" }

data class MapDescriptor(val key: MemberDescriptor, val value: MemberDescriptor, val traits: ContainerTraits? = null) : ShapeDescriptor() { override val kind = "map" }

data class StructureDescriptor(
    val members: Map<String, MemberDescriptor>,
    val errorTrait: ErrorTraitSpec? = null,
) : ShapeDescriptor() { override val kind = "structure" }

data class UnionDescriptor(val members: Map<String, MemberDescriptor>) : ShapeDescriptor() { override val kind = "union" }

data class MemberDescriptor(val target: String, val traits: MemberTraits)
data class ContainerTraits(val length: LengthSpec? = null)
data class ErrorTraitSpec(val type: String, val httpCode: Int? = null)
```

- [ ] **Step 2: Failing test**

`plugin/src/test/kotlin/com/juspay/smithy/mock/descriptors/ShapeDescriptorBuilderTest.kt`:

```kotlin
package com.juspay.smithy.mock.descriptors

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import software.amazon.smithy.model.Model
import software.amazon.smithy.model.shapes.ShapeId

class ShapeDescriptorBuilderTest {
    private fun model(src: String): Model = Model.assembler()
        .discoverModels(this::class.java.classLoader)
        .addUnparsedModel("t.smithy", src)
        .assemble()
        .unwrap()

    @Test
    fun `primitives mapped to simple kinds`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            structure Probe {
                s: String, i: Integer, l: Long, f: Float, d: Double, b: Boolean, t: Timestamp, blob: Blob
            }
        """.trimIndent())

        val builder = ShapeDescriptorBuilder(m)
        fun simple(name: String): String =
            (builder.build(m.expectShape(ShapeId.from("smithy.api#$name"))) as SimpleDescriptor).kind

        assertThat(simple("String")).isEqualTo("string")
        assertThat(simple("Integer")).isEqualTo("integer")
        assertThat(simple("Long")).isEqualTo("long")
        assertThat(simple("Float")).isEqualTo("float")
        assertThat(simple("Double")).isEqualTo("double")
        assertThat(simple("Boolean")).isEqualTo("boolean")
        assertThat(simple("Timestamp")).isEqualTo("timestamp")
        assertThat(simple("Blob")).isEqualTo("blob")
    }

    @Test
    fun `enum descriptor lists member values`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            enum Status { ACTIVE, INACTIVE }
        """.trimIndent())
        val d = ShapeDescriptorBuilder(m).build(m.expectShape(ShapeId.from("example#Status"))) as EnumDescriptor
        assertThat(d.members).containsExactly("ACTIVE", "INACTIVE")
    }

    @Test
    fun `list descriptor includes member target and length traits`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            @length(min: 0, max: 10)
            list Things { member: String }
        """.trimIndent())
        val d = ShapeDescriptorBuilder(m).build(m.expectShape(ShapeId.from("example#Things"))) as ListDescriptor
        assertThat(d.member.target).isEqualTo("smithy.api#String")
        assertThat(d.traits?.length?.max).isEqualTo(10L)
    }

    @Test
    fun `structure descriptor includes members and traits`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            structure User {
                @required name: String,
                age: Integer,
            }
        """.trimIndent())
        val d = ShapeDescriptorBuilder(m).build(m.expectShape(ShapeId.from("example#User"))) as StructureDescriptor
        assertThat(d.members.keys).containsExactlyInAnyOrder("name", "age")
        assertThat(d.members["name"]?.traits?.required).isTrue()
        assertThat(d.members["age"]?.traits?.required).isFalse()
    }

    @Test
    fun `error structure includes errorTrait`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            @error("client") @httpError(404)
            structure NotFound { @required message: String }
        """.trimIndent())
        val d = ShapeDescriptorBuilder(m).build(m.expectShape(ShapeId.from("example#NotFound"))) as StructureDescriptor
        assertThat(d.errorTrait?.type).isEqualTo("client")
        assertThat(d.errorTrait?.httpCode).isEqualTo(404)
    }

    @Test
    fun `union descriptor includes member map`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            union Event { added: String, removed: String }
        """.trimIndent())
        val d = ShapeDescriptorBuilder(m).build(m.expectShape(ShapeId.from("example#Event"))) as UnionDescriptor
        assertThat(d.members.keys).containsExactlyInAnyOrder("added", "removed")
    }
}
```

- [ ] **Step 3: Run — expected FAIL** (compile error).

- [ ] **Step 4: Implement `ShapeDescriptorBuilder.kt`**

```kotlin
package com.juspay.smithy.mock.descriptors

import software.amazon.smithy.model.Model
import software.amazon.smithy.model.shapes.Shape
import software.amazon.smithy.model.shapes.ShapeType
import software.amazon.smithy.model.traits.ErrorTrait
import software.amazon.smithy.model.traits.HttpErrorTrait
import software.amazon.smithy.model.traits.LengthTrait

class ShapeDescriptorBuilder(private val model: Model) {
    fun build(shape: Shape): ShapeDescriptor {
        return when (shape.type) {
            ShapeType.STRING -> SimpleDescriptor("string")
            ShapeType.INTEGER -> SimpleDescriptor("integer")
            ShapeType.LONG -> SimpleDescriptor("long")
            ShapeType.FLOAT -> SimpleDescriptor("float")
            ShapeType.DOUBLE -> SimpleDescriptor("double")
            ShapeType.BOOLEAN -> SimpleDescriptor("boolean")
            ShapeType.TIMESTAMP -> SimpleDescriptor("timestamp")
            ShapeType.BLOB -> SimpleDescriptor("blob")
            ShapeType.ENUM -> EnumDescriptor(
                shape.allMembers.keys.toList()
            )
            ShapeType.LIST -> {
                val list = shape.asListShape().get()
                ListDescriptor(
                    member = MemberDescriptor(
                        target = list.member.target.toString(),
                        traits = TraitExtractor.fromMember(list.member),
                    ),
                    traits = list.getTrait(LengthTrait::class.java).orElse(null)?.let {
                        ContainerTraits(length = LengthSpec(it.min.orElse(null), it.max.orElse(null)))
                    }
                )
            }
            ShapeType.MAP -> {
                val map = shape.asMapShape().get()
                MapDescriptor(
                    key = MemberDescriptor(map.key.target.toString(), TraitExtractor.fromMember(map.key)),
                    value = MemberDescriptor(map.value.target.toString(), TraitExtractor.fromMember(map.value)),
                    traits = map.getTrait(LengthTrait::class.java).orElse(null)?.let {
                        ContainerTraits(length = LengthSpec(it.min.orElse(null), it.max.orElse(null)))
                    }
                )
            }
            ShapeType.STRUCTURE -> {
                val errorTrait = shape.getTrait(ErrorTrait::class.java).orElse(null)?.let {
                    ErrorTraitSpec(
                        type = it.value,
                        httpCode = shape.getTrait(HttpErrorTrait::class.java).map { e -> e.code }.orElse(null)
                            ?: when (it.value) { "client" -> 400; "server" -> 500; else -> null }
                    )
                }
                StructureDescriptor(
                    members = shape.allMembers.mapValues { (_, m) ->
                        MemberDescriptor(m.target.toString(), TraitExtractor.fromMember(m))
                    },
                    errorTrait = errorTrait,
                )
            }
            ShapeType.UNION -> UnionDescriptor(
                members = shape.allMembers.mapValues { (_, m) ->
                    MemberDescriptor(m.target.toString(), TraitExtractor.fromMember(m))
                }
            )
            else -> error("unsupported shape type ${shape.type} for ${shape.id}")
        }
    }
}
```

- [ ] **Step 5: Run — expected PASS** (6 tests).

- [ ] **Step 6: Commit**

```bash
git add plugin/src
git commit -m "feat(plugin): shape descriptor builder mirrors runtime descriptor types"
```

---

## Task 10: Operation descriptor builder

**Files:**
- Create: `plugin/src/main/kotlin/com/juspay/smithy/mock/descriptors/OperationDescriptors.kt`
- Create: `plugin/src/main/kotlin/com/juspay/smithy/mock/descriptors/OperationDescriptorBuilder.kt`
- Create: `plugin/src/test/kotlin/com/juspay/smithy/mock/descriptors/OperationDescriptorBuilderTest.kt`

- [ ] **Step 1: Define `OperationDescriptors.kt`**

```kotlin
package com.juspay.smithy.mock.descriptors

import com.juspay.smithy.mock.discovery.AuthRequirement
import com.juspay.smithy.mock.discovery.Lifecycle
import com.juspay.smithy.mock.discovery.PaginatedConfig

data class HttpBinding(val method: String, val uri: String, val code: Int)

data class ExampleSpec(
    val title: String? = null,
    val output: Any? = null,
    val error: ExampleErrorSpec? = null,
)

data class ExampleErrorSpec(val shapeId: String, val content: Any?)

data class OperationDescriptor(
    val id: String,
    val input: String,
    val output: String,
    val errors: List<String>,
    val http: HttpBinding,
    val resource: String? = null,
    val lifecycle: String? = null,
    val paginated: PaginatedConfig? = null,
    val auth: AuthRequirement? = null,
    val examples: List<ExampleSpec>? = null,
)
```

- [ ] **Step 2: Failing test**

`plugin/src/test/kotlin/com/juspay/smithy/mock/descriptors/OperationDescriptorBuilderTest.kt`:

```kotlin
package com.juspay.smithy.mock.descriptors

import com.juspay.smithy.mock.discovery.Lifecycle
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import software.amazon.smithy.model.Model
import software.amazon.smithy.model.shapes.ShapeId

class OperationDescriptorBuilderTest {
    private fun model(src: String): Model = Model.assembler()
        .discoverModels(this::class.java.classLoader)
        .addUnparsedModel("t.smithy", src)
        .assemble()
        .unwrap()

    @Test
    fun `builds descriptor with http binding and lifecycle`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            service Svc { resources: [User] }
            resource User {
                identifiers: { userId: String },
                read: GetUser,
            }
            @readonly
            @http(method: "GET", uri: "/users/{userId}", code: 200)
            operation GetUser {
                input := { @required @httpLabel @resourceIdentifier("userId") userId: String },
                output := { user: UserData },
                errors: [NotFound]
            }
            @error("client") @httpError(404)
            structure NotFound { @required message: String }
            structure UserData { userId: String, name: String }
        """.trimIndent())

        val svc = m.expectShape(ShapeId.from("example#Svc")).asServiceShape().get()
        val op = m.expectShape(ShapeId.from("example#GetUser")).asOperationShape().get()

        val builder = OperationDescriptorBuilder(m, svc)
        val d = builder.build(op)

        assertThat(d.id).isEqualTo("example#GetUser")
        assertThat(d.input).isEqualTo("example#GetUserInput")
        assertThat(d.output).isEqualTo("example#GetUserOutput")
        assertThat(d.errors).containsExactly("example#NotFound")
        assertThat(d.http.method).isEqualTo("GET")
        assertThat(d.http.uri).isEqualTo("/users/{userId}")
        assertThat(d.http.code).isEqualTo(200)
        assertThat(d.resource).isEqualTo("example#User")
        assertThat(d.lifecycle).isEqualTo("read")
    }

    @Test
    fun `non-resource op has null resource and lifecycle`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            service Svc { operations: [Op] }
            @http(method: "POST", uri: "/op", code: 200)
            operation Op { input := {}, output := {} }
        """.trimIndent())

        val svc = m.expectShape(ShapeId.from("example#Svc")).asServiceShape().get()
        val op = m.expectShape(ShapeId.from("example#Op")).asOperationShape().get()
        val d = OperationDescriptorBuilder(m, svc).build(op)
        assertThat(d.resource).isNull()
        assertThat(d.lifecycle).isNull()
    }
}
```

- [ ] **Step 3: Run — expected FAIL**

- [ ] **Step 4: Implement `OperationDescriptorBuilder.kt`**

```kotlin
package com.juspay.smithy.mock.descriptors

import com.juspay.smithy.mock.discovery.AuthResolver
import com.juspay.smithy.mock.discovery.Lifecycle
import com.juspay.smithy.mock.discovery.OperationClassifier
import com.juspay.smithy.mock.discovery.PaginatedResolver
import software.amazon.smithy.model.Model
import software.amazon.smithy.model.shapes.OperationShape
import software.amazon.smithy.model.shapes.ServiceShape
import software.amazon.smithy.model.traits.ExamplesTrait
import software.amazon.smithy.model.traits.HttpTrait

class OperationDescriptorBuilder(
    private val model: Model,
    private val service: ServiceShape,
) {
    private val classifier = OperationClassifier(model)

    fun build(op: OperationShape): OperationDescriptor {
        val classification = classifier.classify(op)

        val http = op.getTrait(HttpTrait::class.java).orElse(null)?.let {
            HttpBinding(it.method, it.uri.toString(), it.code)
        } ?: HttpBinding("POST", "/${op.id.name}", 200)

        val errors = op.errors.map { it.toString() }.sorted()

        val examples = op.getTrait(ExamplesTrait::class.java).orElse(null)?.examples?.map { ex ->
            ExampleSpec(
                title = ex.title,
                output = ex.output.map { it.toNode() }.orElse(null),
                error = ex.error.orElse(null)?.let { e ->
                    ExampleErrorSpec(e.shapeId.toString(), e.content.orElse(null))
                }
            )
        }

        return OperationDescriptor(
            id = op.id.toString(),
            input = op.inputShape.toString(),
            output = op.outputShape.toString(),
            errors = errors,
            http = http,
            resource = classification.resource,
            lifecycle = classification.lifecycle?.name?.lowercase(),
            paginated = PaginatedResolver.resolve(service, op),
            auth = AuthResolver.resolve(model, service, op),
            examples = examples,
        )
    }
}
```

- [ ] **Step 5: Run — expected PASS** (2 tests).

- [ ] **Step 6: Commit**

```bash
git add plugin/src
git commit -m "feat(plugin): operation descriptor builder"
```

---

## Task 11: TS symbol naming

**Files:**
- Create: `plugin/src/main/kotlin/com/juspay/smithy/mock/typegen/SymbolNamer.kt`
- Create: `plugin/src/test/kotlin/com/juspay/smithy/mock/typegen/SymbolNamerTest.kt`

- [ ] **Step 1: Failing tests**

`plugin/src/test/kotlin/com/juspay/smithy/mock/typegen/SymbolNamerTest.kt`:

```kotlin
package com.juspay.smithy.mock.typegen

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class SymbolNamerTest {
    @Test
    fun `simple namespace and shape produce camelCase TS identifier`() {
        val namer = SymbolNamer()
        assertThat(namer.tsIdentifier("example#User")).isEqualTo("User")
        assertThat(namer.tsTypeFile("example#User")).isEqualTo("src/types/User.ts")
        assertThat(namer.tsOperationFile("example#GetUser")).isEqualTo("src/operations/GetUser.ts")
    }

    @Test
    fun `disambiguates collisions across namespaces`() {
        val namer = SymbolNamer()
        val a = namer.tsIdentifier("foo#User")
        val b = namer.tsIdentifier("bar#User")
        assertThat(a).isEqualTo("User")
        assertThat(b).isEqualTo("BarUser")
    }

    @Test
    fun `smithy primitives never get type files`() {
        val namer = SymbolNamer()
        assertThat(namer.isExternal("smithy.api#String")).isTrue()
        assertThat(namer.isExternal("example#User")).isFalse()
    }
}
```

- [ ] **Step 2: Run — expected FAIL**

- [ ] **Step 3: Implement `SymbolNamer.kt`**

```kotlin
package com.juspay.smithy.mock.typegen

class SymbolNamer {
    private val claimed = mutableMapOf<String, String>()  // identifier -> shapeId

    fun isExternal(shapeId: String): Boolean = shapeId.startsWith("smithy.api#")

    fun tsIdentifier(shapeId: String): String {
        require(!isExternal(shapeId)) { "external shape $shapeId has no TS identifier" }
        val (ns, name) = shapeId.split("#", limit = 2)
        if (claimed[name] == null) {
            claimed[name] = shapeId
            return name
        }
        if (claimed[name] == shapeId) return name
        // Collision: prefix with capitalized last segment of namespace
        val nsTail = ns.substringAfterLast('.').replaceFirstChar { it.uppercase() }
        val candidate = "$nsTail$name"
        claimed[candidate] = shapeId
        return candidate
    }

    fun tsTypeFile(shapeId: String): String = "src/types/${tsIdentifier(shapeId)}.ts"
    fun tsOperationFile(shapeId: String): String = "src/operations/${tsIdentifier(shapeId)}.ts"
}
```

- [ ] **Step 4: Run — expected PASS** (3 tests).

- [ ] **Step 5: Commit**

```bash
git add plugin/src
git commit -m "feat(plugin): TS symbol namer with collision handling"
```

---

## Task 12: TS type writer

**Files:**
- Create: `plugin/src/main/kotlin/com/juspay/smithy/mock/typegen/TsTypeWriter.kt`
- Create: `plugin/src/test/kotlin/com/juspay/smithy/mock/typegen/TsTypeWriterTest.kt`

Render the TypeScript content for a single shape file (`src/types/Foo.ts`) given its descriptor. We don't aim to mirror smithy-typescript exactly — just produce readable, type-correct output that the runtime (which is descriptor-driven, not codegen-driven) doesn't need but that consumers may import.

- [ ] **Step 1: Failing tests**

`plugin/src/test/kotlin/com/juspay/smithy/mock/typegen/TsTypeWriterTest.kt`:

```kotlin
package com.juspay.smithy.mock.typegen

import com.juspay.smithy.mock.descriptors.*
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class TsTypeWriterTest {
    @Test
    fun `writes structure with required and optional members`() {
        val d = StructureDescriptor(members = mapOf(
            "name" to MemberDescriptor("smithy.api#String", MemberTraits(required = true)),
            "age" to MemberDescriptor("smithy.api#Integer", MemberTraits()),
        ))
        val out = TsTypeWriter(SymbolNamer()).render("example#User", d)
        assertThat(out).contains("export interface User {")
        assertThat(out).contains("name: string;")
        assertThat(out).contains("age?: number;")
    }

    @Test
    fun `writes enum as string union`() {
        val d = EnumDescriptor(members = listOf("ACTIVE", "INACTIVE"))
        val out = TsTypeWriter(SymbolNamer()).render("example#Status", d)
        assertThat(out).contains("export type Status = 'ACTIVE' | 'INACTIVE';")
    }

    @Test
    fun `writes list as array`() {
        val d = ListDescriptor(member = MemberDescriptor("example#User", MemberTraits()))
        val namer = SymbolNamer()
        namer.tsIdentifier("example#User")  // claim identifier
        val out = TsTypeWriter(namer).render("example#UserList", d)
        assertThat(out).contains("import type { User } from './User';")
        assertThat(out).contains("export type UserList = User[];")
    }

    @Test
    fun `writes union as discriminated union of single-key objects`() {
        val d = UnionDescriptor(members = mapOf(
            "added" to MemberDescriptor("smithy.api#String", MemberTraits()),
            "removed" to MemberDescriptor("smithy.api#String", MemberTraits()),
        ))
        val out = TsTypeWriter(SymbolNamer()).render("example#Event", d)
        assertThat(out).contains("export type Event =")
        assertThat(out).contains("{ added: string }")
        assertThat(out).contains("{ removed: string }")
    }
}
```

- [ ] **Step 2: Run — expected FAIL**

- [ ] **Step 3: Implement `TsTypeWriter.kt`**

```kotlin
package com.juspay.smithy.mock.typegen

import com.juspay.smithy.mock.descriptors.*

class TsTypeWriter(private val namer: SymbolNamer) {
    fun render(shapeId: String, descriptor: ShapeDescriptor): String {
        val name = namer.tsIdentifier(shapeId)
        return when (descriptor) {
            is StructureDescriptor -> renderStructure(name, descriptor)
            is UnionDescriptor -> renderUnion(name, descriptor)
            is EnumDescriptor -> renderEnum(name, descriptor)
            is ListDescriptor -> renderList(name, descriptor)
            is MapDescriptor -> renderMap(name, descriptor)
            is SimpleDescriptor -> renderSimple(name, descriptor)
        }
    }

    private fun renderStructure(name: String, d: StructureDescriptor): String {
        val imports = collectImports(d.members.values)
        val body = d.members.entries.joinToString("\n") { (n, m) ->
            val opt = if (m.traits.required) "" else "?"
            "  $n$opt: ${tsRefFor(m.target)};"
        }
        return buildString {
            imports.forEach { append(it).append('\n') }
            if (imports.isNotEmpty()) append('\n')
            append("export interface $name {\n")
            append(body).append('\n')
            append("}\n")
        }
    }

    private fun renderUnion(name: String, d: UnionDescriptor): String {
        val imports = collectImports(d.members.values)
        val variants = d.members.entries.joinToString(" |\n  ") { (n, m) -> "{ $n: ${tsRefFor(m.target)} }" }
        return buildString {
            imports.forEach { append(it).append('\n') }
            if (imports.isNotEmpty()) append('\n')
            append("export type $name =\n  $variants;\n")
        }
    }

    private fun renderEnum(name: String, d: EnumDescriptor): String =
        "export type $name = ${d.members.joinToString(" | ") { "'$it'" }};\n"

    private fun renderList(name: String, d: ListDescriptor): String {
        val imports = collectImports(listOf(d.member))
        return buildString {
            imports.forEach { append(it).append('\n') }
            if (imports.isNotEmpty()) append('\n')
            append("export type $name = ${tsRefFor(d.member.target)}[];\n")
        }
    }

    private fun renderMap(name: String, d: MapDescriptor): String {
        val imports = collectImports(listOf(d.key, d.value))
        return buildString {
            imports.forEach { append(it).append('\n') }
            if (imports.isNotEmpty()) append('\n')
            append("export type $name = Record<${tsRefFor(d.key.target)}, ${tsRefFor(d.value.target)}>;\n")
        }
    }

    private fun renderSimple(name: String, d: SimpleDescriptor): String {
        val tsType = primitiveToTs(d.kind)
        return "export type $name = $tsType;\n"
    }

    private fun collectImports(members: Collection<MemberDescriptor>): List<String> {
        val externals = members.map { it.target }.distinct().filter { !namer.isExternal(it) }
        return externals.map { ref ->
            val ident = namer.tsIdentifier(ref)
            "import type { $ident } from './$ident';"
        }
    }

    private fun tsRefFor(shapeId: String): String =
        if (namer.isExternal(shapeId)) primitiveToTs(shapeId.substringAfter('#').lowercase())
        else namer.tsIdentifier(shapeId)

    private fun primitiveToTs(kind: String): String = when (kind) {
        "string", "blob", "timestamp" -> "string"
        "integer", "long", "float", "double" -> "number"
        "boolean" -> "boolean"
        else -> "unknown"
    }
}
```

- [ ] **Step 4: Run — expected PASS** (4 tests).

- [ ] **Step 5: Commit**

```bash
git add plugin/src
git commit -m "feat(plugin): TS type writer renders interface/union/enum/list/map"
```

---

## Task 13: shapes.ts emitter

**Files:**
- Create: `plugin/src/main/kotlin/com/juspay/smithy/mock/emit/ShapesTsWriter.kt`
- Create: `plugin/src/main/kotlin/com/juspay/smithy/mock/emit/JsonLiteral.kt`
- Create: `plugin/src/test/kotlin/com/juspay/smithy/mock/emit/ShapesTsWriterTest.kt`

Render the entire shape descriptor table as a TypeScript `const` export.

- [ ] **Step 1: Define `JsonLiteral.kt` — pretty-prints any value as a TS-friendly object literal**

```kotlin
package com.juspay.smithy.mock.emit

import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.SerializationFeature

object JsonLiteral {
    private val mapper = ObjectMapper()
        .enable(SerializationFeature.INDENT_OUTPUT)

    fun render(value: Any?): String = mapper.writeValueAsString(stripNulls(value))

    private fun stripNulls(v: Any?): Any? = when (v) {
        null -> null
        is Map<*, *> -> v.mapNotNull { (k, vv) -> stripNulls(vv)?.let { k to it } }.toMap()
        is List<*> -> v.map { stripNulls(it) }
        else -> v
    }
}
```

- [ ] **Step 2: Failing test**

`plugin/src/test/kotlin/com/juspay/smithy/mock/emit/ShapesTsWriterTest.kt`:

```kotlin
package com.juspay.smithy.mock.emit

import com.juspay.smithy.mock.descriptors.*
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class ShapesTsWriterTest {
    @Test
    fun `emits a const shapes table with kind discriminators`() {
        val table = mapOf(
            "example#User" to StructureDescriptor(members = mapOf(
                "name" to MemberDescriptor("smithy.api#String", MemberTraits(required = true))
            )),
            "smithy.api#String" to SimpleDescriptor("string"),
        )
        val out = ShapesTsWriter().render(table)
        assertThat(out).startsWith("import type { ShapeTable } from '@smithy-mock-generator/runtime';")
        assertThat(out).contains("export const shapes: ShapeTable =")
        assertThat(out).contains(""""kind" : "structure"""")
        assertThat(out).contains(""""kind" : "string"""")
        assertThat(out).contains("\"example#User\"")
    }
}
```

- [ ] **Step 3: Run — expected FAIL**

- [ ] **Step 4: Implement `ShapesTsWriter.kt`**

```kotlin
package com.juspay.smithy.mock.emit

import com.juspay.smithy.mock.descriptors.ShapeDescriptor

class ShapesTsWriter {
    fun render(table: Map<String, ShapeDescriptor>): String {
        val literal = JsonLiteral.render(toJsonShape(table))
        return buildString {
            append("import type { ShapeTable } from '@smithy-mock-generator/runtime';\n\n")
            append("export const shapes: ShapeTable = ").append(literal).append(";\n")
        }
    }

    private fun toJsonShape(table: Map<String, ShapeDescriptor>): Map<String, Any?> =
        table.mapValues { (_, d) -> toMap(d) }

    private fun toMap(d: ShapeDescriptor): Map<String, Any?> {
        val obj = com.fasterxml.jackson.databind.ObjectMapper()
            .convertValue(d, Map::class.java) as Map<String, Any?>
        return obj
    }
}
```

- [ ] **Step 5: Run — expected PASS**

- [ ] **Step 6: Commit**

```bash
git add plugin/src
git commit -m "feat(plugin): shapes.ts emitter"
```

---

## Task 14: operations/*.ts emitter

**Files:**
- Create: `plugin/src/main/kotlin/com/juspay/smithy/mock/emit/OperationsTsWriter.kt`
- Create: `plugin/src/test/kotlin/com/juspay/smithy/mock/emit/OperationsTsWriterTest.kt`

Each operation file exports a single `const` of type `OperationDescriptor`.

- [ ] **Step 1: Failing test**

`plugin/src/test/kotlin/com/juspay/smithy/mock/emit/OperationsTsWriterTest.kt`:

```kotlin
package com.juspay.smithy.mock.emit

import com.juspay.smithy.mock.descriptors.HttpBinding
import com.juspay.smithy.mock.descriptors.OperationDescriptor
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class OperationsTsWriterTest {
    @Test
    fun `emits per-operation file with descriptor const`() {
        val d = OperationDescriptor(
            id = "example#GetUser",
            input = "example#GetUserInput",
            output = "example#GetUserOutput",
            errors = listOf("example#NotFound"),
            http = HttpBinding("GET", "/users/{userId}", 200),
            resource = "example#User",
            lifecycle = "read",
        )
        val out = OperationsTsWriter().render(d)
        assertThat(out).contains("import type { OperationDescriptor } from '@smithy-mock-generator/runtime';")
        assertThat(out).contains("export const GetUser: OperationDescriptor =")
        assertThat(out).contains("\"id\" : \"example#GetUser\"")
        assertThat(out).contains("\"method\" : \"GET\"")
        assertThat(out).contains("\"lifecycle\" : \"read\"")
    }
}
```

- [ ] **Step 2: Run — expected FAIL**

- [ ] **Step 3: Implement `OperationsTsWriter.kt`**

```kotlin
package com.juspay.smithy.mock.emit

import com.juspay.smithy.mock.descriptors.OperationDescriptor

class OperationsTsWriter {
    fun render(d: OperationDescriptor): String {
        val literal = JsonLiteral.render(toMap(d))
        val name = d.id.substringAfter('#')
        return buildString {
            append("import type { OperationDescriptor } from '@smithy-mock-generator/runtime';\n\n")
            append("export const $name: OperationDescriptor = ").append(literal).append(";\n")
        }
    }

    private fun toMap(d: OperationDescriptor): Map<String, Any?> {
        @Suppress("UNCHECKED_CAST")
        return com.fasterxml.jackson.databind.ObjectMapper()
            .convertValue(d, Map::class.java) as Map<String, Any?>
    }
}
```

- [ ] **Step 4: Run — expected PASS**

- [ ] **Step 5: Commit**

```bash
git add plugin/src
git commit -m "feat(plugin): operations/*.ts emitter"
```

---

## Task 15: Static project files emitter

**Files:**
- Create: `plugin/src/main/kotlin/com/juspay/smithy/mock/emit/IndexTsWriter.kt`
- Create: `plugin/src/main/kotlin/com/juspay/smithy/mock/emit/PackageJsonWriter.kt`
- Create: `plugin/src/main/kotlin/com/juspay/smithy/mock/emit/TsConfigWriter.kt`
- Create: `plugin/src/main/kotlin/com/juspay/smithy/mock/emit/ReadmeWriter.kt`
- Create: `plugin/src/main/kotlin/com/juspay/smithy/mock/emit/ExampleConfigWriter.kt`
- Create: `plugin/src/test/kotlin/com/juspay/smithy/mock/emit/StaticFilesTest.kt`

- [ ] **Step 1: Failing tests**

`plugin/src/test/kotlin/com/juspay/smithy/mock/emit/StaticFilesTest.kt`:

```kotlin
package com.juspay.smithy.mock.emit

import com.juspay.smithy.mock.config.PluginConfig
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class StaticFilesTest {
    private val cfg = PluginConfig(
        service = "example#Svc",
        packageName = "@scope/foo-mock",
        packageVersion = "1.2.3",
        validateConfig = emptyList(),
    )

    @Test
    fun `index_ts wires createMockServer with shapes and operations`() {
        val out = IndexTsWriter().render(operationNames = listOf("GetUser", "CreateUser"))
        assertThat(out).contains("import { createMockServer as createServer")
        assertThat(out).contains("import { shapes } from './shapes';")
        assertThat(out).contains("import { GetUser } from './operations/GetUser';")
        assertThat(out).contains("import { CreateUser } from './operations/CreateUser';")
        assertThat(out).contains("export function createMockServer(")
        assertThat(out).contains("operations: [GetUser, CreateUser]")
    }

    @Test
    fun `package_json includes runtime dep and packageName`() {
        val out = PackageJsonWriter().render(cfg)
        assertThat(out).contains("\"name\": \"@scope/foo-mock\"")
        assertThat(out).contains("\"version\": \"1.2.3\"")
        assertThat(out).contains("\"@smithy-mock-generator/runtime\":")
        assertThat(out).contains("\"fastify\":")
    }

    @Test
    fun `tsconfig targets node 20 with strict mode`() {
        val out = TsConfigWriter().render()
        assertThat(out).contains("\"target\": \"ES2022\"")
        assertThat(out).contains("\"strict\": true")
        assertThat(out).contains("\"module\": \"CommonJS\"")
    }

    @Test
    fun `readme has run + embed sections`() {
        val out = ReadmeWriter().render(cfg)
        assertThat(out).contains("# @scope/foo-mock")
        assertThat(out).contains("npm install")
        assertThat(out).contains("createMockServer")
    }

    @Test
    fun `example config has commented sections`() {
        val out = ExampleConfigWriter().render()
        assertThat(out).contains("server:")
        assertThat(out).contains("scenarios:")
        assertThat(out).contains("operations:")
    }
}
```

- [ ] **Step 2: Run — expected FAIL**

- [ ] **Step 3: Implement `IndexTsWriter.kt`**

```kotlin
package com.juspay.smithy.mock.emit

class IndexTsWriter {
    fun render(operationNames: List<String>): String = buildString {
        append("import { createMockServer as createServer, type MockConfig } from '@smithy-mock-generator/runtime';\n")
        append("import { shapes } from './shapes';\n")
        operationNames.forEach { name ->
            append("import { $name } from './operations/$name';\n")
        }
        append("\n")
        append("export function createMockServer(config?: Partial<MockConfig>) {\n")
        append("  return createServer({\n")
        append("    shapes,\n")
        append("    operations: [${operationNames.joinToString(", ")}],\n")
        append("    config: (config ?? {}) as MockConfig,\n")
        append("  });\n")
        append("}\n")
        append("\n")
        append("if (require.main === module) {\n")
        append("  const server = createMockServer();\n")
        append("  server.listen().catch((e: unknown) => { console.error(e); process.exit(1); });\n")
        append("}\n")
    }
}
```

- [ ] **Step 4: Implement `PackageJsonWriter.kt`**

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
            "@smithy-mock-generator/runtime": "^0.0.0",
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

- [ ] **Step 5: Implement `TsConfigWriter.kt`**

```kotlin
package com.juspay.smithy.mock.emit

class TsConfigWriter {
    fun render(): String = """
        {
          "compilerOptions": {
            "target": "ES2022",
            "module": "CommonJS",
            "moduleResolution": "Node",
            "strict": true,
            "esModuleInterop": true,
            "skipLibCheck": true,
            "outDir": "dist",
            "rootDir": "src",
            "declaration": true,
            "sourceMap": true
          },
          "include": ["src/**/*"]
        }
    """.trimIndent() + "\n"
}
```

- [ ] **Step 6: Implement `ReadmeWriter.kt`**

```kotlin
package com.juspay.smithy.mock.emit

import com.juspay.smithy.mock.config.PluginConfig

class ReadmeWriter {
    fun render(cfg: PluginConfig): String = """
        # ${cfg.packageName}

        Generated by [smithy-mock-generator](https://github.com/juspay/smithy-mock-generator). Do not edit by hand — re-run `smithy build` instead.

        ## Run standalone

        ```bash
        npm install
        npm run build
        npm start                       # reads ./mock-config.yaml if present
        ```

        ## Embed in tests

        ```ts
        import { createMockServer } from '${cfg.packageName}';

        const server = createMockServer();
        const addr = await server.listen(0, '127.0.0.1');   // random port
        // ... exercise via HTTP at http://${'$'}{addr.host}:${'$'}{addr.port}
        await server.close();
        ```

        ## Configuration

        See `mock-config.example.yaml`. The runtime supports scenarios, overrides, latency, persistence, and an admin HTTP API. Hot-reload is opt-in via `server.hotReload: true`.
    """.trimIndent() + "\n"
}
```

- [ ] **Step 7: Implement `ExampleConfigWriter.kt`**

```kotlin
package com.juspay.smithy.mock.emit

class ExampleConfigWriter {
    fun render(): String = """
        # mock-config.example.yaml — copy to mock-config.yaml and edit

        server:
          port: 8080
          host: 127.0.0.1
          hotReload: false

        validation: strict      # strict | warn | off

        admin:
          enabled: false
          port: 8081
          host: 127.0.0.1

        defaults:
          latencyMs: 0
          failureRate: 0.0

        operations: {}          # per-operation overrides keyed by Smithy id
        # operations:
        #   example#GetUser:
        #     latencyMs: 50

        scenarios: {}
        # scenarios:
        #   flaky:
        #     defaults: { latencyMs: 200 }
        #     operations:
        #       example#GetUser:
        #         failureRate: 0.5
        #         onFailure: { status: 503, body: { code: "Unavailable" } }
    """.trimIndent() + "\n"
}
```

- [ ] **Step 8: Run — expected PASS** (5 tests).

- [ ] **Step 9: Commit**

```bash
git add plugin/src
git commit -m "feat(plugin): emit static project files (index, package.json, tsconfig, README, example config)"
```

---

## Task 16: Wire `MockServerPlugin.execute()` end-to-end

**Files:**
- Modify: `plugin/src/main/kotlin/com/juspay/smithy/mock/MockServerPlugin.kt`
- Create: `plugin/src/test/kotlin/com/juspay/smithy/mock/MockServerPluginExecuteTest.kt`

Compose discovery → descriptors → emission. Run the plugin against a small fixture model and assert the output tree has the right files with the right structure.

- [ ] **Step 1: Failing integration test**

`plugin/src/test/kotlin/com/juspay/smithy/mock/MockServerPluginExecuteTest.kt`:

```kotlin
package com.juspay.smithy.mock

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import software.amazon.smithy.build.FileManifest
import software.amazon.smithy.build.PluginContext
import software.amazon.smithy.model.Model
import software.amazon.smithy.model.node.Node
import software.amazon.smithy.model.shapes.ShapeId
import java.nio.file.Path

class MockServerPluginExecuteTest {
    private val src = """
        ${"$"}version: "2.0"
        namespace example

        service Svc { resources: [User] }

        resource User {
            identifiers: { userId: String },
            create: CreateUser,
            read: GetUser,
        }

        @http(method: "POST", uri: "/users", code: 200)
        operation CreateUser { input := { name: String }, output := { user: UserData } }

        @readonly
        @http(method: "GET", uri: "/users/{userId}", code: 200)
        operation GetUser {
            input := { @required @httpLabel @resourceIdentifier("userId") userId: String },
            output := { user: UserData }
        }

        structure UserData { userId: String, name: String }
    """.trimIndent()

    @Test
    fun `produces expected output tree`(@TempDir tmp: Path) {
        val model = Model.assembler()
            .discoverModels(this::class.java.classLoader)
            .addUnparsedModel("ex.smithy", src)
            .assemble()
            .unwrap()

        val cfg = Node.parse("""{ "service": "example#Svc", "packageName": "@x/y", "packageVersion": "0.1.0" }""")
            .expectObjectNode()

        val ctx = PluginContext.builder()
            .model(model)
            .fileManifest(FileManifest.create(tmp))
            .settings(cfg)
            .pluginName("mock-server")
            .build()

        MockServerPlugin().execute(ctx)

        val files = ctx.fileManifest.files.map { tmp.relativize(it).toString().replace('\\', '/') }
        assertThat(files).contains(
            "package.json",
            "tsconfig.json",
            "README.md",
            "mock-config.example.yaml",
            "src/index.ts",
            "src/shapes.ts",
            "src/operations/CreateUser.ts",
            "src/operations/GetUser.ts",
            "src/types/UserData.ts",
        )
    }
}
```

- [ ] **Step 2: Run — expected FAIL** (current `execute` only writes `PLUGIN_PLACEHOLDER`).

- [ ] **Step 3: Wire `MockServerPlugin.kt`**

Replace the contents:

```kotlin
package com.juspay.smithy.mock

import com.juspay.smithy.mock.config.PluginConfig
import com.juspay.smithy.mock.descriptors.OperationDescriptorBuilder
import com.juspay.smithy.mock.descriptors.ShapeDescriptor
import com.juspay.smithy.mock.descriptors.ShapeDescriptorBuilder
import com.juspay.smithy.mock.discovery.ServiceWalker
import com.juspay.smithy.mock.emit.ExampleConfigWriter
import com.juspay.smithy.mock.emit.IndexTsWriter
import com.juspay.smithy.mock.emit.OperationsTsWriter
import com.juspay.smithy.mock.emit.PackageJsonWriter
import com.juspay.smithy.mock.emit.ReadmeWriter
import com.juspay.smithy.mock.emit.ShapesTsWriter
import com.juspay.smithy.mock.emit.TsConfigWriter
import com.juspay.smithy.mock.typegen.SymbolNamer
import com.juspay.smithy.mock.typegen.TsTypeWriter
import software.amazon.smithy.build.PluginContext
import software.amazon.smithy.build.SmithyBuildPlugin
import software.amazon.smithy.model.knowledge.NeighborProviderIndex
import software.amazon.smithy.model.neighbor.Walker
import software.amazon.smithy.model.shapes.Shape
import software.amazon.smithy.model.shapes.ShapeType

class MockServerPlugin : SmithyBuildPlugin {
    override fun getName(): String = "mock-server"

    override fun execute(context: PluginContext) {
        val cfg = PluginConfig.from(context.settings)
        val model = context.model
        val (service, operations) = ServiceWalker.walk(model, cfg.service)

        // Discover all shapes reachable from the service.
        val walker = Walker(NeighborProviderIndex.of(model).provider)
        val reachable: Set<Shape> = walker.walkShapes(service).filterNot { it.isMemberShape }.toSet()

        val shapeBuilder = ShapeDescriptorBuilder(model)
        val shapeTable: Map<String, ShapeDescriptor> = reachable
            .filter { it.type != ShapeType.SERVICE && it.type != ShapeType.RESOURCE && it.type != ShapeType.OPERATION }
            .associate { it.id.toString() to shapeBuilder.build(it) }

        val opBuilder = OperationDescriptorBuilder(model, service)
        val opDescriptors = operations.map { opBuilder.build(it) }

        // Emit shape descriptor table
        context.fileManifest.writeFile("src/shapes.ts", ShapesTsWriter().render(shapeTable))

        // Emit operations
        val opNames = opDescriptors.map { it.id.substringAfter('#') }
        opDescriptors.forEach { d ->
            context.fileManifest.writeFile("src/operations/${d.id.substringAfter('#')}.ts", OperationsTsWriter().render(d))
        }

        // Emit per-shape TS types
        val namer = SymbolNamer()
        val tsWriter = TsTypeWriter(namer)
        reachable
            .filter { !it.isMemberShape && !namer.isExternal(it.id.toString()) }
            .filter { it.type != ShapeType.SERVICE && it.type != ShapeType.RESOURCE && it.type != ShapeType.OPERATION }
            .forEach { shape ->
                val descriptor = shapeBuilder.build(shape)
                val content = tsWriter.render(shape.id.toString(), descriptor)
                context.fileManifest.writeFile("src/types/${namer.tsIdentifier(shape.id.toString())}.ts", content)
            }

        // Emit index, package.json, tsconfig.json, README, example config
        context.fileManifest.writeFile("src/index.ts", IndexTsWriter().render(opNames))
        context.fileManifest.writeFile("package.json", PackageJsonWriter().render(cfg))
        context.fileManifest.writeFile("tsconfig.json", TsConfigWriter().render())
        context.fileManifest.writeFile("README.md", ReadmeWriter().render(cfg))
        context.fileManifest.writeFile("mock-config.example.yaml", ExampleConfigWriter().render())
    }
}
```

- [ ] **Step 4: Run — expected PASS** (1 test).

```bash
cd plugin && ./gradlew --no-daemon test --tests MockServerPluginExecuteTest
```

- [ ] **Step 5: Run full plugin suite**

```bash
cd plugin && ./gradlew --no-daemon test
```

Expected: all plugin unit + integration tests pass.

- [ ] **Step 6: Commit**

```bash
git add plugin/src
git commit -m "feat(plugin): wire discovery + descriptors + emission in execute()"
```

---

## Task 17: Build-time config validation

**Files:**
- Create: `plugin/src/main/kotlin/com/juspay/smithy/mock/validate/ConfigValidator.kt`
- Modify: `plugin/src/main/kotlin/com/juspay/smithy/mock/MockServerPlugin.kt`
- Create: `plugin/src/test/kotlin/com/juspay/smithy/mock/validate/ConfigValidatorTest.kt`

Validate that runtime-config files passed via `validateConfig` only reference modeled error shape ids that exist as members of the named operation's `@errors`.

- [ ] **Step 1: Failing tests**

`plugin/src/test/kotlin/com/juspay/smithy/mock/validate/ConfigValidatorTest.kt`:

```kotlin
package com.juspay.smithy.mock.validate

import com.juspay.smithy.mock.descriptors.OperationDescriptorBuilder
import com.juspay.smithy.mock.discovery.ServiceWalker
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import software.amazon.smithy.model.Model
import java.nio.file.Files
import java.nio.file.Path

class ConfigValidatorTest {
    private val src = """
        ${"$"}version: "2.0"
        namespace example
        service Svc { operations: [Get] }
        @readonly
        @http(method: "GET", uri: "/x/{id}", code: 200)
        operation Get {
            input := { @required @httpLabel id: String },
            output := { x: String },
            errors: [NotFound]
        }
        @error("client") @httpError(404)
        structure NotFound { @required message: String }
    """.trimIndent()

    private fun ops(): List<com.juspay.smithy.mock.descriptors.OperationDescriptor> {
        val m = Model.assembler().discoverModels(this::class.java.classLoader)
            .addUnparsedModel("t.smithy", src).assemble().unwrap()
        val (svc, ops) = ServiceWalker.walk(m, null)
        val b = OperationDescriptorBuilder(m, svc)
        return ops.map { b.build(it) }
    }

    @Test
    fun `accepts a config that names a modeled error`(@TempDir tmp: Path) {
        val cfg = tmp.resolve("ok.yaml")
        Files.writeString(cfg, """
            scenarios:
              missing:
                operations:
                  example#Get:
                    error: example#NotFound
        """.trimIndent())
        ConfigValidator.validate(listOf(cfg.toString()), ops())  // does not throw
    }

    @Test
    fun `rejects a config that references an unknown error`(@TempDir tmp: Path) {
        val cfg = tmp.resolve("bad.yaml")
        Files.writeString(cfg, """
            scenarios:
              missing:
                operations:
                  example#Get:
                    error: example#Nope
        """.trimIndent())
        assertThatThrownBy { ConfigValidator.validate(listOf(cfg.toString()), ops()) }
            .hasMessageContaining("example#Nope")
            .hasMessageContaining("example#Get")
    }

    @Test
    fun `rejects a config that targets an unknown operation`(@TempDir tmp: Path) {
        val cfg = tmp.resolve("bad.yaml")
        Files.writeString(cfg, """
            operations:
              example#Ghost:
                latencyMs: 100
        """.trimIndent())
        assertThatThrownBy { ConfigValidator.validate(listOf(cfg.toString()), ops()) }
            .hasMessageContaining("example#Ghost")
    }
}
```

- [ ] **Step 2: Run — expected FAIL**

- [ ] **Step 3: Implement `ConfigValidator.kt`**

```kotlin
package com.juspay.smithy.mock.validate

import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.dataformat.yaml.YAMLMapper
import com.juspay.smithy.mock.descriptors.OperationDescriptor
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.Paths

object ConfigValidator {
    private val yaml = YAMLMapper()
    private val json = ObjectMapper()

    fun validate(paths: List<String>, operations: List<OperationDescriptor>) {
        val opIndex = operations.associateBy { it.id }
        paths.forEach { p ->
            val path = Paths.get(p)
            require(Files.exists(path)) { "validateConfig: file not found: $p" }
            val tree = (if (path.toString().endsWith(".json")) json else yaml).readTree(Files.newBufferedReader(path))

            val errors = mutableListOf<String>()

            tree.path("operations").fields().forEach { (opId, body) ->
                val op = opIndex[opId] ?: run { errors += "$p: unknown operation '$opId'"; return@forEach }
                checkErrorRef(p, op, body, errors)
            }
            tree.path("scenarios").fields().forEach { (_, scenario) ->
                scenario.path("operations").fields().forEach { (opId, body) ->
                    val op = opIndex[opId] ?: run { errors += "$p: unknown operation '$opId'"; return@forEach }
                    checkErrorRef(p, op, body, errors)
                }
            }

            if (errors.isNotEmpty()) error(errors.joinToString("\n"))
        }
    }

    private fun checkErrorRef(file: String, op: OperationDescriptor, body: com.fasterxml.jackson.databind.JsonNode, errors: MutableList<String>) {
        val errorRef = body.path("error").asText("")
        if (errorRef.isNotEmpty() && errorRef !in op.errors) {
            errors += "$file: operation '${op.id}' does not declare error '$errorRef'; declared: ${op.errors}"
        }
    }
}
```

- [ ] **Step 4: Wire into `MockServerPlugin.execute()`**

Add after building `opDescriptors`, before any emit calls:

```kotlin
if (cfg.validateConfig.isNotEmpty()) {
    com.juspay.smithy.mock.validate.ConfigValidator.validate(cfg.validateConfig, opDescriptors)
}
```

- [ ] **Step 5: Run — expected PASS** (3 tests).

- [ ] **Step 6: Commit**

```bash
git add plugin/src
git commit -m "feat(plugin): build-time validation of runtime config files"
```

---

## Task 18: Golden test infrastructure

**Files:**
- Create: `plugin/src/test/kotlin/com/juspay/smithy/mock/golden/GoldenTestSupport.kt`

Golden tests compare the plugin's output tree against a checked-in expected tree under `plugin/src/test/resources/golden/<fixture>/`. Set `-Dsmg.updateGoldens=true` on the Gradle command line to overwrite goldens with current output.

- [ ] **Step 1: Implement support helper**

`plugin/src/test/kotlin/com/juspay/smithy/mock/golden/GoldenTestSupport.kt`:

```kotlin
package com.juspay.smithy.mock.golden

import com.juspay.smithy.mock.MockServerPlugin
import org.assertj.core.api.Assertions.assertThat
import software.amazon.smithy.build.FileManifest
import software.amazon.smithy.build.PluginContext
import software.amazon.smithy.model.Model
import software.amazon.smithy.model.node.Node
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import kotlin.io.path.copyTo
import kotlin.io.path.relativeTo
import kotlin.io.path.walk

object GoldenTestSupport {
    private val updateMode: Boolean = System.getProperty("smg.updateGoldens") == "true"

    fun runFixture(fixtureName: String, tmp: Path) {
        val fixtureDir = Path.of("src/test/resources/fixtures/$fixtureName")
        require(Files.exists(fixtureDir)) { "fixture dir not found: $fixtureDir" }
        val modelFile = fixtureDir.resolve("model.smithy")
        val configFile = fixtureDir.resolve("plugin-config.json")

        val model = Model.assembler()
            .discoverModels(this::class.java.classLoader)
            .addImport(modelFile)
            .assemble()
            .unwrap()

        val cfg = Node.parse(Files.readString(configFile)).expectObjectNode()
        val ctx = PluginContext.builder()
            .model(model)
            .fileManifest(FileManifest.create(tmp))
            .settings(cfg)
            .pluginName("mock-server")
            .build()

        MockServerPlugin().execute(ctx)

        val goldenDir = Path.of("src/test/resources/golden/$fixtureName")

        if (updateMode) {
            if (Files.exists(goldenDir)) goldenDir.toFile().deleteRecursively()
            Files.createDirectories(goldenDir)
            ctx.fileManifest.files.forEach { src ->
                val rel = src.relativeTo(tmp)
                val dst = goldenDir.resolve(rel.toString())
                Files.createDirectories(dst.parent)
                src.copyTo(dst, StandardCopyOption.REPLACE_EXISTING)
            }
            return
        }

        require(Files.exists(goldenDir)) { "no golden dir for '$fixtureName'; run with -Dsmg.updateGoldens=true to seed" }

        @OptIn(kotlin.io.path.ExperimentalPathApi::class)
        val expected = goldenDir.walk().filter { Files.isRegularFile(it) }.map { goldenDir.relativize(it).toString() }.sorted().toList()
        val actual = ctx.fileManifest.files.map { tmp.relativize(it).toString() }.sorted()
        assertThat(actual).withFailMessage("file set mismatch.\nactual=$actual\nexpected=$expected").isEqualTo(expected)

        actual.forEach { rel ->
            val a = Files.readString(tmp.resolve(rel))
            val e = Files.readString(goldenDir.resolve(rel))
            assertThat(a).withFailMessage("content drift in '$rel'").isEqualTo(e)
        }
    }
}
```

- [ ] **Step 2: Smoke check the helper compiles**

```bash
cd plugin && ./gradlew --no-daemon compileTestKotlin
```

Expected: success.

- [ ] **Step 3: Commit**

```bash
git add plugin/src
git commit -m "test(plugin): golden test support helper"
```

---

## Task 19: User CRUD golden fixture

**Files:**
- Create: `plugin/src/test/resources/fixtures/user-crud/model.smithy`
- Create: `plugin/src/test/resources/fixtures/user-crud/plugin-config.json`
- Create: `plugin/src/test/kotlin/com/juspay/smithy/mock/golden/UserCrudGoldenTest.kt`
- Create: `plugin/src/test/resources/golden/user-crud/...` (seeded via update mode)

- [ ] **Step 1: Write the fixture model**

`plugin/src/test/resources/fixtures/user-crud/model.smithy`:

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

- [ ] **Step 2: Plugin config**

`plugin/src/test/resources/fixtures/user-crud/plugin-config.json`:

```json
{
  "service": "example#Svc",
  "packageName": "@example/user-mock",
  "packageVersion": "0.1.0"
}
```

- [ ] **Step 3: Golden test class**

`plugin/src/test/kotlin/com/juspay/smithy/mock/golden/UserCrudGoldenTest.kt`:

```kotlin
package com.juspay.smithy.mock.golden

import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Path

class UserCrudGoldenTest {
    @Test
    fun `user-crud fixture matches golden`(@TempDir tmp: Path) {
        GoldenTestSupport.runFixture("user-crud", tmp)
    }
}
```

- [ ] **Step 4: Seed the golden directory**

```bash
cd plugin && ./gradlew --no-daemon test --tests UserCrudGoldenTest -Dsmg.updateGoldens=true
```

Expected: PASS (update mode never fails).

- [ ] **Step 5: Inspect the golden tree**

```bash
ls -R plugin/src/test/resources/golden/user-crud/
```

Expected files:
- `package.json`, `tsconfig.json`, `README.md`, `mock-config.example.yaml`
- `src/index.ts`, `src/shapes.ts`
- `src/operations/CreateUser.ts`, `GetUser.ts`, `UpdateUser.ts`, `DeleteUser.ts`, `ListUsers.ts`
- `src/types/UserData.ts`, `UserList.ts`, `UserStatus.ts`, `NotFound.ts`, `Conflict.ts`

If any expected file is missing, that's a generator bug — investigate and fix before proceeding.

- [ ] **Step 6: Re-run without update mode**

```bash
cd plugin && ./gradlew --no-daemon test --tests UserCrudGoldenTest
```

Expected: PASS — confirms generator output is stable.

- [ ] **Step 7: Run the full plugin test suite**

```bash
cd plugin && ./gradlew --no-daemon test
```

Expected: every plugin test passes.

- [ ] **Step 8: Commit**

```bash
git add plugin/src/test/resources/fixtures plugin/src/test/resources/golden plugin/src/test/kotlin/com/juspay/smithy/mock/golden/UserCrudGoldenTest.kt
git commit -m "test(plugin): user-crud golden fixture covers full lifecycle"
```

---

## Final verification

- [ ] **Run the full plugin suite from a clean build**

```bash
cd plugin && ./gradlew --no-daemon clean test
```

Expected: all unit, integration, and golden tests pass.

- [ ] **Build the publishable JAR**

```bash
cd plugin && ./gradlew --no-daemon jar
```

Expected: `plugin/build/libs/smithy-mock-generator-plugin-0.0.0.jar` exists. Inspect contents:

```bash
unzip -l plugin/build/libs/smithy-mock-generator-plugin-0.0.0.jar | head -30
```

Expected entries:
- `META-INF/services/software.amazon.smithy.build.SmithyBuildPlugin`
- `META-INF/smithy/manifest`
- `META-INF/smithy/mock.smithy`
- `com/juspay/smithy/mock/MockServerPlugin.class`
- `com/juspay/smithy/mock/config/PluginConfig.class`
- ...the rest of the Kotlin classes.

- [ ] **Cross-check generator output against runtime types (manual smoke)**

Manually open `plugin/src/test/resources/golden/user-crud/src/shapes.ts` and confirm:
- The leading `import type { ShapeTable } from '@smithy-mock-generator/runtime';` line is present.
- Every entry has a `kind` discriminator.
- Required members have `traits: { required: true, ... }`.

Open `plugin/src/test/resources/golden/user-crud/src/operations/CreateUser.ts` and confirm:
- `id: "example#CreateUser"`.
- `lifecycle: "create"`.
- `http.method: "POST"`, `http.uri: "/users"`, `http.code: 200`.
- `errors: ["example#Conflict"]`.

If any of these are wrong, that's a generator bug — fix before tagging.

---

## Summary of plan

This plan delivers `smithy-mock-generator-plugin` v0.0.0 — a Kotlin Smithy plugin distributable via Maven that generates a TypeScript Node project consuming the runtime shipped in plan 1. The generated package depends on `@smithy-mock-generator/runtime ^0.0.0` (already tagged) and `fastify ^4.28.0`, exports a `createMockServer(config?)` factory, and ships a CLI shim for standalone use.

Correctness is gated by:
- Unit tests on every helper (config parsing, traits, descriptor builders, type writer).
- An integration test that runs `execute()` against an in-memory model.
- Golden tests that diff the full generated tree for the `user-crud` fixture.

Plan 3 (the runnable end-to-end example, with the CI matrix that builds plugin → regenerates example → boots HTTP) is the natural next step once this plan is complete.
