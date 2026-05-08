package com.juspay.smithy.mock.descriptors

import com.juspay.smithy.mock.discovery.AuthResolver
import com.juspay.smithy.mock.discovery.Lifecycle
import com.juspay.smithy.mock.discovery.OperationClassifier
import com.juspay.smithy.mock.discovery.PaginatedResolver
import software.amazon.smithy.model.Model
import software.amazon.smithy.model.shapes.OperationShape
import software.amazon.smithy.model.shapes.ServiceShape
import software.amazon.smithy.model.traits.ExamplesTrait
import software.amazon.smithy.model.traits.HttpTrait

class OperationDescriptorBuilder(
    private val model: Model,
    private val service: ServiceShape,
) {
    private val classifier = OperationClassifier(model)

    fun build(op: OperationShape): OperationDescriptor {
        val classification = classifier.classify(op)

        val http = op.getTrait(HttpTrait::class.java).orElse(null)?.let {
            HttpBinding(it.method, it.uri.toString(), it.code)
        } ?: HttpBinding("POST", "/${op.id.name}", 200)

        val errors = op.errors.map { it.toString() }.sorted()

        val examples = op.getTrait(ExamplesTrait::class.java).orElse(null)?.examples?.map { ex ->
            ExampleSpec(
                title = ex.title,
                output = ex.output.orElse(null),
                error = ex.error.orElse(null)?.let { e ->
                    ExampleErrorSpec(e.shapeId.toString(), e.content)
                }
            )
        }

        return OperationDescriptor(
            id = op.id.toString(),
            input = op.inputShape.toString(),
            output = op.outputShape.toString(),
            errors = errors,
            http = http,
            resource = classification.resource,
            lifecycle = classification.lifecycle?.name?.lowercase(),
            paginated = PaginatedResolver.resolve(service, op),
            auth = AuthResolver.resolve(model, service, op),
            examples = examples,
        )
    }
}
