package com.juspay.smithy.mock.typegen

import com.juspay.smithy.mock.descriptors.*

class TsTypeWriter(private val namer: SymbolNamer) {
    fun render(shapeId: String, descriptor: ShapeDescriptor): String {
        val name = namer.tsIdentifier(shapeId)
        return when (descriptor) {
            is StructureDescriptor -> renderStructure(name, descriptor)
            is UnionDescriptor -> renderUnion(name, descriptor)
            is EnumDescriptor -> renderEnum(name, descriptor)
            is ListDescriptor -> renderList(name, descriptor)
            is MapDescriptor -> renderMap(name, descriptor)
            is SimpleDescriptor -> renderSimple(name, descriptor)
        }
    }

    private fun renderStructure(name: String, d: StructureDescriptor): String {
        val imports = collectImports(d.members.values)
        val body = d.members.entries.joinToString("\n") { (n, m) ->
            val opt = if (m.traits.required) "" else "?"
            "  $n$opt: ${tsRefFor(m.target)};"
        }
        return buildString {
            imports.forEach { append(it).append('\n') }
            if (imports.isNotEmpty()) append('\n')
            append("export interface $name {\n")
            append(body).append('\n')
            append("}\n")
        }
    }

    private fun renderUnion(name: String, d: UnionDescriptor): String {
        val imports = collectImports(d.members.values)
        val variants = d.members.entries.joinToString(" |\n  ") { (n, m) -> "{ $n: ${tsRefFor(m.target)} }" }
        return buildString {
            imports.forEach { append(it).append('\n') }
            if (imports.isNotEmpty()) append('\n')
            append("export type $name =\n  $variants;\n")
        }
    }

    private fun renderEnum(name: String, d: EnumDescriptor): String =
        "export type $name = ${d.members.joinToString(" | ") { "'$it'" }};\n"

    private fun renderList(name: String, d: ListDescriptor): String {
        val imports = collectImports(listOf(d.member))
        return buildString {
            imports.forEach { append(it).append('\n') }
            if (imports.isNotEmpty()) append('\n')
            append("export type $name = ${tsRefFor(d.member.target)}[];\n")
        }
    }

    private fun renderMap(name: String, d: MapDescriptor): String {
        val imports = collectImports(listOf(d.key, d.value))
        return buildString {
            imports.forEach { append(it).append('\n') }
            if (imports.isNotEmpty()) append('\n')
            append("export type $name = Record<${tsRefFor(d.key.target)}, ${tsRefFor(d.value.target)}>;\n")
        }
    }

    private fun renderSimple(name: String, d: SimpleDescriptor): String {
        val tsType = primitiveToTs(d.kind)
        return "export type $name = $tsType;\n"
    }

    private fun collectImports(members: Collection<MemberDescriptor>): List<String> {
        val externals = members.map { it.target }.distinct().filter { !namer.isExternal(it) }
        return externals.map { ref ->
            val ident = namer.tsIdentifier(ref)
            "import type { $ident } from './$ident';"
        }
    }

    private fun tsRefFor(shapeId: String): String =
        if (namer.isExternal(shapeId)) primitiveToTs(shapeId.substringAfter('#').lowercase())
        else namer.tsIdentifier(shapeId)

    private fun primitiveToTs(kind: String): String = when (kind) {
        "string", "blob", "timestamp" -> "string"
        "integer", "long", "float", "double" -> "number"
        "boolean" -> "boolean"
        else -> "unknown"
    }
}
