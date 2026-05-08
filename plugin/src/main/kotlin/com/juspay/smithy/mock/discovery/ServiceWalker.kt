package com.juspay.smithy.mock.discovery

import software.amazon.smithy.model.Model
import software.amazon.smithy.model.knowledge.TopDownIndex
import software.amazon.smithy.model.shapes.OperationShape
import software.amazon.smithy.model.shapes.ServiceShape
import software.amazon.smithy.model.shapes.ShapeId

data class ServiceDiscovery(
    val service: ServiceShape,
    val operations: List<OperationShape>,
)

object ServiceWalker {
    fun walk(model: Model, requestedService: String?): ServiceDiscovery {
        val services = model.serviceShapes.toList()
        val service = when {
            requestedService != null -> {
                val id = ShapeId.from(requestedService)
                services.firstOrNull { it.id == id }
                    ?: error("service '$requestedService' not found in model")
            }
            services.size == 1 -> services.single()
            services.isEmpty() -> error("model has no service shapes")
            else -> error("model has multiple services (${services.joinToString { it.id.toString() }}); set 'service' in plugin config")
        }
        val ops = TopDownIndex.of(model)
            .getContainedOperations(service)
            .sortedBy { it.id.toString() }
        return ServiceDiscovery(service, ops)
    }
}
