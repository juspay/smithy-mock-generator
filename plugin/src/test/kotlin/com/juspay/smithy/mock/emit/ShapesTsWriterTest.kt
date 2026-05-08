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
