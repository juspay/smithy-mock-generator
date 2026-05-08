package com.juspay.smithy.mock.discovery

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import software.amazon.smithy.model.Model
import software.amazon.smithy.model.shapes.ShapeId

class OperationClassifierTest {
    private fun model(src: String): Model = Model.assembler()
        .discoverModels(this::class.java.classLoader)
        .addUnparsedModel("t.smithy", src)
        .assemble()
        .unwrap()

    private val src = """
        ${"$"}version: "2.0"
        namespace example
        use mock#stateful

        service Svc { resources: [User], operations: [Touch, Stateless] }

        resource User {
            identifiers: { userId: String },
            create: CreateUser,
            read: GetUser,
            update: UpdateUser,
            delete: DeleteUser,
            list: ListUsers,
            put: PutUser,
        }

        operation CreateUser { input := { name: String }, output := { user: UserData } }
        @readonly operation GetUser { input := { @required userId: String }, output := { user: UserData } }
        operation UpdateUser { input := { @required userId: String }, output := { user: UserData } }
        @idempotent operation PutUser { input := { @required userId: String }, output := { user: UserData } }
        @idempotent operation DeleteUser { input := { @required userId: String }, output := {} }
        @readonly operation ListUsers { input := {}, output := { users: UserList } }

        @stateful(resource: "example#User", action: "WRITE")
        operation Touch { input := { @required userId: String }, output := {} }

        operation Stateless { input := {}, output := {} }

        structure UserData { userId: String, name: String }
        list UserList { member: UserData }
    """.trimIndent()

    @Test
    fun `classifies all six lifecycle slots`() {
        val m = model(src)
        val cls = OperationClassifier(m)
        fun lc(name: String) = cls.classify(m.expectShape(ShapeId.from("example#$name")).asOperationShape().get()).lifecycle

        assertThat(lc("CreateUser")).isEqualTo(Lifecycle.CREATE)
        assertThat(lc("GetUser")).isEqualTo(Lifecycle.READ)
        assertThat(lc("UpdateUser")).isEqualTo(Lifecycle.UPDATE)
        assertThat(lc("DeleteUser")).isEqualTo(Lifecycle.DELETE)
        assertThat(lc("ListUsers")).isEqualTo(Lifecycle.LIST)
        assertThat(lc("PutUser")).isEqualTo(Lifecycle.PUT)
    }

    @Test
    fun `lifecycle ops report their resource shape id`() {
        val m = model(src)
        val cls = OperationClassifier(m)
        val r = cls.classify(m.expectShape(ShapeId.from("example#GetUser")).asOperationShape().get())
        assertThat(r.resource).isEqualTo("example#User")
    }

    @Test
    fun `mock#stateful trait yields a synthetic lifecycle from action`() {
        val m = model(src)
        val cls = OperationClassifier(m)
        val r = cls.classify(m.expectShape(ShapeId.from("example#Touch")).asOperationShape().get())
        // WRITE maps to UPDATE (closest semantic match: mutates state, no creation/deletion).
        assertThat(r.lifecycle).isEqualTo(Lifecycle.UPDATE)
        assertThat(r.resource).isEqualTo("example#User")
    }

    @Test
    fun `stateless op gets null lifecycle`() {
        val m = model(src)
        val cls = OperationClassifier(m)
        val r = cls.classify(m.expectShape(ShapeId.from("example#Stateless")).asOperationShape().get())
        assertThat(r.lifecycle).isNull()
        assertThat(r.resource).isNull()
    }
}
