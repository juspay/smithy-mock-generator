package com.juspay.smithy.mock.descriptors

import com.juspay.smithy.mock.discovery.AuthRequirement
import com.juspay.smithy.mock.discovery.Lifecycle
import com.juspay.smithy.mock.discovery.PaginatedConfig

data class HttpBinding(val method: String, val uri: String, val code: Int)

data class ExampleSpec(
    val title: String? = null,
    val output: Any? = null,
    val error: ExampleErrorSpec? = null,
)

data class ExampleErrorSpec(val shapeId: String, val content: Any?)

data class OperationDescriptor(
    val id: String,
    val input: String,
    val output: String,
    val errors: List<String>,
    val http: HttpBinding,
    val resource: String? = null,
    val lifecycle: String? = null,
    val paginated: PaginatedConfig? = null,
    val auth: AuthRequirement? = null,
    val examples: List<ExampleSpec>? = null,
)
