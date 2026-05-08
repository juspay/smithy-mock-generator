package com.juspay.smithy.mock.emit

import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.SerializationFeature

object JsonLiteral {
    private val mapper = ObjectMapper()
        .enable(SerializationFeature.INDENT_OUTPUT)

    fun render(value: Any?): String = mapper.writeValueAsString(stripNulls(value))

    private fun stripNulls(v: Any?): Any? = when (v) {
        null -> null
        is Map<*, *> -> v.mapNotNull { (k, vv) -> stripNulls(vv)?.let { k to it } }.toMap()
        is List<*> -> v.map { stripNulls(it) }
        else -> v
    }
}
