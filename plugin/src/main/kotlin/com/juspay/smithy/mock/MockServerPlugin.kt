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
