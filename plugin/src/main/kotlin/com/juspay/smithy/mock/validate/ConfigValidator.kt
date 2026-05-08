package com.juspay.smithy.mock.validate

import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.dataformat.yaml.YAMLMapper
import com.juspay.smithy.mock.descriptors.OperationDescriptor
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.Paths

object ConfigValidator {
    private val yaml = YAMLMapper()
    private val json = ObjectMapper()

    fun validate(paths: List<String>, operations: List<OperationDescriptor>) {
        val opIndex = operations.associateBy { it.id }
        paths.forEach { p ->
            val path = Paths.get(p)
            require(Files.exists(path)) { "validateConfig: file not found: $p" }
            val tree = (if (path.toString().endsWith(".json")) json else yaml).readTree(Files.newBufferedReader(path))

            val errors = mutableListOf<String>()

            tree.path("operations").fields().forEach { (opId, body) ->
                val op = opIndex[opId] ?: run { errors += "$p: unknown operation '$opId'"; return@forEach }
                checkErrorRef(p, op, body, errors)
            }
            tree.path("scenarios").fields().forEach { (_, scenario) ->
                scenario.path("operations").fields().forEach { (opId, body) ->
                    val op = opIndex[opId] ?: run { errors += "$p: unknown operation '$opId'"; return@forEach }
                    checkErrorRef(p, op, body, errors)
                }
            }

            if (errors.isNotEmpty()) error(errors.joinToString("\n"))
        }
    }

    private fun checkErrorRef(file: String, op: OperationDescriptor, body: com.fasterxml.jackson.databind.JsonNode, errors: MutableList<String>) {
        val errorRef = body.path("error").asText("")
        if (errorRef.isNotEmpty() && errorRef !in op.errors) {
            errors += "$file: operation '${op.id}' does not declare error '$errorRef'; declared: ${op.errors}"
        }
    }
}
