package com.juspay.smithy.mock.descriptors

import com.juspay.smithy.mock.discovery.Lifecycle
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import software.amazon.smithy.model.Model
import software.amazon.smithy.model.shapes.ShapeId

class OperationDescriptorBuilderTest {
    private fun model(src: String): Model = Model.assembler()
        .discoverModels(this::class.java.classLoader)
        .addUnparsedModel("t.smithy", src)
        .assemble()
        .unwrap()

    @Test
    fun `builds descriptor with http binding and lifecycle`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            service Svc { resources: [User] }
            resource User {
                identifiers: { userId: String },
                read: GetUser,
            }
            @readonly
            @http(method: "GET", uri: "/users/{userId}", code: 200)
            operation GetUser {
                input := { @required @httpLabel @resourceIdentifier("userId") userId: String },
                output := { user: UserData },
                errors: [NotFound]
            }
            @error("client") @httpError(404)
            structure NotFound { @required message: String }
            structure UserData { userId: String, name: String }
        """.trimIndent())

        val svc = m.expectShape(ShapeId.from("example#Svc")).asServiceShape().get()
        val op = m.expectShape(ShapeId.from("example#GetUser")).asOperationShape().get()

        val builder = OperationDescriptorBuilder(m, svc)
        val d = builder.build(op)

        assertThat(d.id).isEqualTo("example#GetUser")
        assertThat(d.input).isEqualTo("example#GetUserInput")
        assertThat(d.output).isEqualTo("example#GetUserOutput")
        assertThat(d.errors).containsExactly("example#NotFound")
        assertThat(d.http.method).isEqualTo("GET")
        assertThat(d.http.uri).isEqualTo("/users/{userId}")
        assertThat(d.http.code).isEqualTo(200)
        assertThat(d.resource).isEqualTo("example#User")
        assertThat(d.lifecycle).isEqualTo("read")
    }

    @Test
    fun `non-resource op has null resource and lifecycle`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            service Svc { operations: [Op] }
            @http(method: "POST", uri: "/op", code: 200)
            operation Op { input := {}, output := {} }
        """.trimIndent())

        val svc = m.expectShape(ShapeId.from("example#Svc")).asServiceShape().get()
        val op = m.expectShape(ShapeId.from("example#Op")).asOperationShape().get()
        val d = OperationDescriptorBuilder(m, svc).build(op)
        assertThat(d.resource).isNull()
        assertThat(d.lifecycle).isNull()
    }
}
