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
