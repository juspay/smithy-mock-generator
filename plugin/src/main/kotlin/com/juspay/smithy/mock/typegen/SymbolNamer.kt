package com.juspay.smithy.mock.typegen

class SymbolNamer {
    private val claimed = mutableMapOf<String, String>()  // identifier -> shapeId

    fun isExternal(shapeId: String): Boolean = shapeId.startsWith("smithy.api#")

    fun tsIdentifier(shapeId: String): String {
        require(!isExternal(shapeId)) { "external shape $shapeId has no TS identifier" }
        val (ns, name) = shapeId.split("#", limit = 2)
        if (claimed[name] == null) {
            claimed[name] = shapeId
            return name
        }
        if (claimed[name] == shapeId) return name
        // Collision: prefix with capitalized last segment of namespace
        val nsTail = ns.substringAfterLast('.').replaceFirstChar { it.uppercase() }
        val candidate = "$nsTail$name"
        claimed[candidate] = shapeId
        return candidate
    }

    fun tsTypeFile(shapeId: String): String = "src/types/${tsIdentifier(shapeId)}.ts"
    fun tsOperationFile(shapeId: String): String = "src/operations/${tsIdentifier(shapeId)}.ts"
}
