package com.juspay.smithy.mock.discovery

import software.amazon.smithy.model.shapes.OperationShape
import software.amazon.smithy.model.shapes.ServiceShape
import software.amazon.smithy.model.traits.PaginatedTrait

data class PaginatedConfig(
    val inputToken: String?,
    val outputToken: String?,
    val pageSize: String?,
    val items: String?,
)

object PaginatedResolver {
    fun resolve(service: ServiceShape, op: OperationShape): PaginatedConfig? {
        val merged = op.getTrait(PaginatedTrait::class.java).orElse(null)
            ?.merge(service.getTrait(PaginatedTrait::class.java).orElse(null))
            ?: return null
        return PaginatedConfig(
            inputToken = merged.inputToken.orElse(null),
            outputToken = merged.outputToken.orElse(null),
            pageSize = merged.pageSize.orElse(null),
            items = merged.items.orElse(null),
        )
    }
}
