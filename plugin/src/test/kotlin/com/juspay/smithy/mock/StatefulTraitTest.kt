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

            @stateful(resource: "example#Item", action: "WRITE")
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
