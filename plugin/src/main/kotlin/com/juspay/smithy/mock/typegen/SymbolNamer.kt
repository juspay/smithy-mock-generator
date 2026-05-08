package com.juspay.smithy.mock.typegen

class SymbolNamer {
    private val claimed = mutableMapOf<String, String>()  // identifier -> shapeId

    fun isExternal(shapeId: String): Boolean = shapeId.startsWith("smithy.api#")

    fun tsIdentifier(shapeId: String): String {
        require(!isExternal(shapeId)) { "external shape $shapeId has no TS identifier" }
        val (ns, name) = shapeId.split("#", limit = 2)

        // Bare local name available, or already claimed by this same shape.
        if (claimed[name] == null) {
            claimed[name] = shapeId
            return name
        }
        if (claimed[name] == shapeId) return name

        // Collision. Try `${nsTail}${name}` first, then numeric suffixes.
        val nsTail = ns.substringAfterLast('.').replaceFirstChar { it.uppercase() }
        var candidate = "$nsTail$name"
        var i = 2
        while (true) {
            if (claimed[candidate] == null) {
                claimed[candidate] = shapeId
                return candidate
            }
            if (claimed[candidate] == shapeId) return candidate
            candidate = "$nsTail$name$i"
            i++
        }
    }

    fun tsTypeFile(shapeId: String): String = "src/types/${tsIdentifier(shapeId)}.ts"
    fun tsOperationFile(shapeId: String): String = "src/operations/${tsIdentifier(shapeId)}.ts"
}
