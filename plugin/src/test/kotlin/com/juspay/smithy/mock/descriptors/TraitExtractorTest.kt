package com.juspay.smithy.mock.descriptors

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import software.amazon.smithy.model.Model
import software.amazon.smithy.model.shapes.ShapeId

class TraitExtractorTest {
    private fun model(src: String): Model = Model.assembler()
        .discoverModels(this::class.java.classLoader)
        .addUnparsedModel("t.smithy", src)
        .assemble()
        .unwrap()

    @Test
    fun `extracts required, length, range, pattern, idempotencyToken`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            structure S {
                @required
                @length(min: 1, max: 50)
                @pattern("^[a-z]+${"$"}")
                name: String,

                @range(min: 0, max: 150)
                age: Integer,

                @idempotencyToken
                token: String,
            }
        """.trimIndent())

        val struct = m.expectShape(ShapeId.from("example#S"))
        val name = struct.allMembers.getValue("name")
        val age = struct.allMembers.getValue("age")
        val token = struct.allMembers.getValue("token")

        val tName = TraitExtractor.fromMember(name)
        assertThat(tName.required).isTrue()
        assertThat(tName.length?.min).isEqualTo(1L)
        assertThat(tName.length?.max).isEqualTo(50L)
        assertThat(tName.pattern).isEqualTo("^[a-z]+${"$"}")

        val tAge = TraitExtractor.fromMember(age)
        assertThat(tAge.range?.min?.toInt()).isEqualTo(0)
        assertThat(tAge.range?.max?.toInt()).isEqualTo(150)

        val tToken = TraitExtractor.fromMember(token)
        assertThat(tToken.idempotencyToken).isTrue()
    }

    @Test
    fun `extracts http binding traits`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            structure S {
                @required
                @httpLabel
                id: String,

                @httpQuery("max")
                max: Integer,

                @httpHeader("X-Trace")
                trace: String,
            }
        """.trimIndent())

        val struct = m.expectShape(ShapeId.from("example#S"))
        val tId = TraitExtractor.fromMember(struct.allMembers.getValue("id"))
        val tMax = TraitExtractor.fromMember(struct.allMembers.getValue("max"))
        val tTrace = TraitExtractor.fromMember(struct.allMembers.getValue("trace"))

        assertThat(tId.httpLabel).isTrue()
        assertThat(tMax.httpQuery).isEqualTo("max")
        assertThat(tTrace.httpHeader).isEqualTo("X-Trace")
    }

    @Test
    fun `extracts resourceIdentifier mapping`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            resource R { identifiers: { rid: String }, read: Get }
            @readonly operation Get { input := { @required @httpLabel @resourceIdentifier("rid") rid: String }, output := {} }
        """.trimIndent())

        val struct = m.expectShape(ShapeId.from("example#GetInput"))
        val tRid = TraitExtractor.fromMember(struct.allMembers.getValue("rid"))
        assertThat(tRid.resourceIdentifier).isEqualTo("rid")
    }

    @Test
    fun `member without relevant traits yields empty MemberTraits`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            structure S { plain: String }
        """.trimIndent())

        val struct = m.expectShape(ShapeId.from("example#S"))
        val t = TraitExtractor.fromMember(struct.allMembers.getValue("plain"))
        assertThat(t.required).isFalse()
        assertThat(t.length).isNull()
        assertThat(t.range).isNull()
        assertThat(t.pattern).isNull()
    }
}
