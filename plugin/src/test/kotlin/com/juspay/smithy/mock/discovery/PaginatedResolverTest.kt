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
