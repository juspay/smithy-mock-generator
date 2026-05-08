package com.juspay.smithy.mock.discovery

import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import software.amazon.smithy.model.Model

class ServiceWalkerTest {
    private fun model(src: String): Model = Model.assembler()
        .discoverModels(this::class.java.classLoader)
        .addUnparsedModel("test.smithy", src)
        .assemble()
        .unwrap()

    @Test
    fun `picks the only service when none specified`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            service Svc { operations: [Op] }
            operation Op { input := {}, output := {} }
        """.trimIndent())

        val r = ServiceWalker.walk(m, requestedService = null)
        assertThat(r.service.id.toString()).isEqualTo("example#Svc")
        assertThat(r.operations.map { it.id.toString() }).containsExactly("example#Op")
    }

    @Test
    fun `requires service when model has multiple`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            service A { operations: [O] }
            service B { operations: [O] }
            operation O { input := {}, output := {} }
        """.trimIndent())

        assertThatThrownBy { ServiceWalker.walk(m, requestedService = null) }
            .hasMessageContaining("multiple services")
    }

    @Test
    fun `picks the requested service by id`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            service A { operations: [Oa] }
            service B { operations: [Ob] }
            operation Oa { input := {}, output := {} }
            operation Ob { input := {}, output := {} }
        """.trimIndent())

        val r = ServiceWalker.walk(m, requestedService = "example#B")
        assertThat(r.operations.map { it.id.toString() }).containsExactly("example#Ob")
    }

    @Test
    fun `collects operations bound through resources`() {
        val m = model("""
            ${"$"}version: "2.0"
            namespace example
            service Svc { resources: [User] }
            resource User {
                identifiers: { userId: String },
                read: GetUser,
                list: ListUsers,
            }
            @readonly
            operation GetUser { input := { @required userId: String }, output := { user: UserData } }
            @readonly
            operation ListUsers { input := {}, output := { users: UserList } }
            structure UserData { userId: String, name: String }
            list UserList { member: UserData }
        """.trimIndent())

        val r = ServiceWalker.walk(m, requestedService = null)
        assertThat(r.operations.map { it.id.toString() })
            .containsExactlyInAnyOrder("example#GetUser", "example#ListUsers")
    }
}
