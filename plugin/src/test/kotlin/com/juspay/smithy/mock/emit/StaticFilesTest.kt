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
}
