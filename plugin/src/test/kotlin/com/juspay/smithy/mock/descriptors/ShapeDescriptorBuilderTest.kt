package com.juspay.smithy.mock.descriptors

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import software.amazon.smithy.model.Model
import software.amazon.smithy.model.shapes.ShapeId

class ShapeDescriptorBuilderTest {
    private fun model(src: String): Model = Model.assembler()
        .discoverModels(this::class.java.classLoader)
        .addUnparsedModel("t.smithy", src)
        .assemble()
        .unwrap()

    @Test
    fun `primitives mapped to simple kinds`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            structure Probe {
                s: String, i: Integer, l: Long, f: Float, d: Double, b: Boolean, t: Timestamp, blob: Blob
            }
        """.trimIndent())

        val builder = ShapeDescriptorBuilder(m)
        fun simple(name: String): String =
            (builder.build(m.expectShape(ShapeId.from("smithy.api#$name"))) as SimpleDescriptor).kind

        assertThat(simple("String")).isEqualTo("string")
        assertThat(simple("Integer")).isEqualTo("integer")
        assertThat(simple("Long")).isEqualTo("long")
        assertThat(simple("Float")).isEqualTo("float")
        assertThat(simple("Double")).isEqualTo("double")
        assertThat(simple("Boolean")).isEqualTo("boolean")
        assertThat(simple("Timestamp")).isEqualTo("timestamp")
        assertThat(simple("Blob")).isEqualTo("blob")
    }

    @Test
    fun `enum descriptor lists member values`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            enum Status { ACTIVE, INACTIVE }
        """.trimIndent())
        val d = ShapeDescriptorBuilder(m).build(m.expectShape(ShapeId.from("example#Status"))) as EnumDescriptor
        assertThat(d.members).containsExactly("ACTIVE", "INACTIVE")
    }

    @Test
    fun `enum members emit explicit values when assigned`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            enum Status {
                ACTIVE = "active"
                INACTIVE = "inactive"
            }
        """.trimIndent())
        val d = ShapeDescriptorBuilder(m).build(m.expectShape(ShapeId.from("example#Status"))) as EnumDescriptor
        // The runtime validator and faker compare to wire values, not member names.
        assertThat(d.members).containsExactly("active", "inactive")
    }

    @Test
    fun `list descriptor includes member target and length traits`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            @length(min: 0, max: 10)
            list Things { member: String }
        """.trimIndent())
        val d = ShapeDescriptorBuilder(m).build(m.expectShape(ShapeId.from("example#Things"))) as ListDescriptor
        assertThat(d.member.target).isEqualTo("smithy.api#String")
        assertThat(d.traits?.length?.max).isEqualTo(10L)
    }

    @Test
    fun `structure descriptor includes members and traits`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            structure User {
                @required name: String,
                age: Integer,
            }
        """.trimIndent())
        val d = ShapeDescriptorBuilder(m).build(m.expectShape(ShapeId.from("example#User"))) as StructureDescriptor
        assertThat(d.members.keys).containsExactlyInAnyOrder("name", "age")
        assertThat(d.members["name"]?.traits?.required).isTrue()
        assertThat(d.members["age"]?.traits?.required).isFalse()
    }

    @Test
    fun `error structure includes errorTrait`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            @error("client") @httpError(404)
            structure NotFound { @required message: String }
        """.trimIndent())
        val d = ShapeDescriptorBuilder(m).build(m.expectShape(ShapeId.from("example#NotFound"))) as StructureDescriptor
        assertThat(d.errorTrait?.type).isEqualTo("client")
        assertThat(d.errorTrait?.httpCode).isEqualTo(404)
    }

    @Test
    fun `union descriptor includes member map`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            union Event { added: String, removed: String }
        """.trimIndent())
        val d = ShapeDescriptorBuilder(m).build(m.expectShape(ShapeId.from("example#Event"))) as UnionDescriptor
        assertThat(d.members.keys).containsExactlyInAnyOrder("added", "removed")
    }

    @Test
    fun `resource descriptor is a synthesized structure carrying identifier members`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            resource User {
                identifiers: { userId: String, tenantId: String },
                read: GetUser,
            }
            @readonly @http(method: "GET", uri: "/tenants/{tenantId}/users/{userId}", code: 200)
            operation GetUser {
                input := {
                    @required @httpLabel @resourceIdentifier("userId") userId: String,
                    @required @httpLabel @resourceIdentifier("tenantId") tenantId: String,
                },
                output := {}
            }
        """.trimIndent())
        val d = ShapeDescriptorBuilder(m).build(m.expectShape(ShapeId.from("example#User"))) as StructureDescriptor
        assertThat(d.members.keys).containsExactlyInAnyOrder("userId", "tenantId")
        assertThat(d.members["userId"]?.traits?.required).isTrue()
        assertThat(d.members["userId"]?.traits?.resourceIdentifier).isEqualTo("userId")
        assertThat(d.members["userId"]?.target).isEqualTo("smithy.api#String")
        assertThat(d.members["tenantId"]?.traits?.required).isTrue()
        assertThat(d.members["tenantId"]?.traits?.resourceIdentifier).isEqualTo("tenantId")
    }
}
