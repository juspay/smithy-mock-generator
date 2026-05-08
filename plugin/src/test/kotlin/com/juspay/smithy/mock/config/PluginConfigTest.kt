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
}
