package com.juspay.smithy.mock.emit

import com.juspay.smithy.mock.descriptors.OperationDescriptor
import com.juspay.smithy.mock.typegen.SymbolNamer
import com.fasterxml.jackson.databind.ObjectMapper

class OperationsTsWriter(private val namer: SymbolNamer = SymbolNamer()) {
    fun render(d: OperationDescriptor): String {
        val literal = JsonLiteral.render(toMap(d))
        val name = namer.tsIdentifier(d.id)
        return buildString {
            append("import type { OperationDescriptor } from '@smithy-mock-generator/runtime';\n\n")
            append("export const $name: OperationDescriptor = ").append(literal).append(";\n")
        }
    }

    private fun toMap(d: OperationDescriptor): Map<String, Any?> {
        @Suppress("UNCHECKED_CAST")
        return ObjectMapper()
            .convertValue(d, Map::class.java) as Map<String, Any?>
    }
}
