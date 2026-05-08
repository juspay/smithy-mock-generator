package com.juspay.smithy.mock.emit

import com.juspay.smithy.mock.descriptors.ShapeDescriptor
import com.fasterxml.jackson.databind.ObjectMapper

class ShapesTsWriter {
    fun render(table: Map<String, ShapeDescriptor>): String {
        val literal = JsonLiteral.render(toJsonShape(table))
        return buildString {
            append("import type { ShapeTable } from '@smithy-mock-generator/runtime';\n\n")
            append("export const shapes: ShapeTable = ").append(literal).append(";\n")
        }
    }

    private fun toJsonShape(table: Map<String, ShapeDescriptor>): Map<String, Any?> =
        table.mapValues { (_, d) -> toMap(d) }

    private fun toMap(d: ShapeDescriptor): Map<String, Any?> {
        val obj = ObjectMapper()
            .convertValue(d, Map::class.java) as Map<String, Any?>
        return obj
    }
}
