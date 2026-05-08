package com.juspay.smithy.mock.emit

import com.juspay.smithy.mock.descriptors.HttpBinding
import com.juspay.smithy.mock.descriptors.OperationDescriptor
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class OperationsTsWriterTest {
    @Test
    fun `emits per-operation file with descriptor const`() {
        val d = OperationDescriptor(
            id = "example#GetUser",
            input = "example#GetUserInput",
            output = "example#GetUserOutput",
            errors = listOf("example#NotFound"),
            http = HttpBinding("GET", "/users/{userId}", 200),
            resource = "example#User",
            lifecycle = "read",
        )
        val out = OperationsTsWriter().render(d)
        assertThat(out).contains("import type { OperationDescriptor } from '@smithy-mock-generator/runtime';")
        assertThat(out).contains("export const GetUser: OperationDescriptor =")
        assertThat(out).contains("\"id\" : \"example#GetUser\"")
        assertThat(out).contains("\"method\" : \"GET\"")
        assertThat(out).contains("\"lifecycle\" : \"read\"")
    }
}
