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
