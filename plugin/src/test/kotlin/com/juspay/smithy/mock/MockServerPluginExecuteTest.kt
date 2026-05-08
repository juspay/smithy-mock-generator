package com.juspay.smithy.mock

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import software.amazon.smithy.build.FileManifest
import software.amazon.smithy.build.PluginContext
import software.amazon.smithy.model.Model
import software.amazon.smithy.model.node.Node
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
