package com.juspay.smithy.mock.discovery

import software.amazon.smithy.model.Model
import software.amazon.smithy.model.shapes.OperationShape
import software.amazon.smithy.model.shapes.ResourceShape
import software.amazon.smithy.model.shapes.ShapeId

enum class Lifecycle { CREATE, READ, UPDATE, DELETE, LIST, PUT }

data class Classification(
    val lifecycle: Lifecycle?,
    val resource: String?,
)

class OperationClassifier(private val model: Model) {
    private val lifecycleByOp: Map<ShapeId, Pair<Lifecycle, String>> by lazy {
        val acc = mutableMapOf<ShapeId, Pair<Lifecycle, String>>()
        model.resourceShapes.forEach { res -> bindResource(res, acc) }
        acc
    }

    fun classify(op: OperationShape): Classification {
        lifecycleByOp[op.id]?.let { (lc, res) -> return Classification(lc, res) }
        // Fallback: @mock#stateful
        val stateful = op.findTrait(STATEFUL_ID).orElse(null) ?: return Classification(null, null)
        val obj = stateful.toNode().expectObjectNode()
        val resource = obj.getStringMember("resource").get().value
        val action = obj.getStringMember("action").get().value
        val lc = when (action) {
            "READ" -> Lifecycle.READ
            "WRITE" -> Lifecycle.UPDATE
            "DELETE" -> Lifecycle.DELETE
            else -> error("unknown stateful action: $action")
        }
        return Classification(lc, resource)
    }

    private fun bindResource(res: ResourceShape, acc: MutableMap<ShapeId, Pair<Lifecycle, String>>) {
        res.create.ifPresent { acc[it] = Lifecycle.CREATE to res.id.toString() }
        res.read.ifPresent { acc[it] = Lifecycle.READ to res.id.toString() }
        res.update.ifPresent { acc[it] = Lifecycle.UPDATE to res.id.toString() }
        res.delete.ifPresent { acc[it] = Lifecycle.DELETE to res.id.toString() }
        res.list.ifPresent { acc[it] = Lifecycle.LIST to res.id.toString() }
        res.put.ifPresent { acc[it] = Lifecycle.PUT to res.id.toString() }
    }

    companion object {
        val STATEFUL_ID: ShapeId = ShapeId.from("mock#stateful")
    }
}
