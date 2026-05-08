package com.juspay.smithy.mock.descriptors

import software.amazon.smithy.model.shapes.MemberShape
import software.amazon.smithy.model.traits.HttpHeaderTrait
import software.amazon.smithy.model.traits.HttpLabelTrait
import software.amazon.smithy.model.traits.HttpPayloadTrait
import software.amazon.smithy.model.traits.HttpQueryTrait
import software.amazon.smithy.model.traits.IdempotencyTokenTrait
import software.amazon.smithy.model.traits.LengthTrait
import software.amazon.smithy.model.traits.PatternTrait
import software.amazon.smithy.model.traits.RangeTrait
import software.amazon.smithy.model.traits.RequiredTrait
import software.amazon.smithy.model.traits.ResourceIdentifierTrait

data class LengthSpec(val min: Long?, val max: Long?)
data class RangeSpec(val min: Number?, val max: Number?)

data class MemberTraits(
    val required: Boolean = false,
    val length: LengthSpec? = null,
    val range: RangeSpec? = null,
    val pattern: String? = null,
    val idempotencyToken: Boolean = false,
    val httpLabel: Boolean = false,
    val httpQuery: String? = null,
    val httpHeader: String? = null,
    val httpPayload: Boolean = false,
    val resourceIdentifier: String? = null,
)

object TraitExtractor {
    fun fromMember(member: MemberShape): MemberTraits {
        val length = member.getTrait(LengthTrait::class.java).orElse(null)?.let {
            LengthSpec(it.min.orElse(null), it.max.orElse(null))
        }
        val range = member.getTrait(RangeTrait::class.java).orElse(null)?.let {
            RangeSpec(
                it.min.map { v -> v as Number }.orElse(null),
                it.max.map { v -> v as Number }.orElse(null),
            )
        }
        return MemberTraits(
            required = member.hasTrait(RequiredTrait::class.java),
            length = length,
            range = range,
            pattern = member.getTrait(PatternTrait::class.java).map { it.value }.orElse(null),
            idempotencyToken = member.hasTrait(IdempotencyTokenTrait::class.java),
            httpLabel = member.hasTrait(HttpLabelTrait::class.java),
            httpQuery = member.getTrait(HttpQueryTrait::class.java).map { it.value }.orElse(null),
            httpHeader = member.getTrait(HttpHeaderTrait::class.java).map { it.value }.orElse(null),
            httpPayload = member.hasTrait(HttpPayloadTrait::class.java),
            resourceIdentifier = member.getTrait(ResourceIdentifierTrait::class.java).map { it.value }.orElse(null),
        )
    }
}
