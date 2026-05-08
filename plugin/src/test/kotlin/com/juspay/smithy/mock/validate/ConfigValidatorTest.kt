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
