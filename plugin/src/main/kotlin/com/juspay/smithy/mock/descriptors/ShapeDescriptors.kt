package com.juspay.smithy.mock.descriptors

sealed class ShapeDescriptor {
    abstract val kind: String
}

data class SimpleDescriptor(override val kind: String) : ShapeDescriptor()
// kinds: "string" | "integer" | "long" | "float" | "double" | "boolean" | "timestamp" | "blob"

data class EnumDescriptor(val members: List<String>) : ShapeDescriptor() {
    override val kind = "enum"
}

data class ListDescriptor(
    val member: MemberDescriptor,
    val traits: ContainerTraits? = null
) : ShapeDescriptor() {
    override val kind = "list"
}

data class MapDescriptor(
    val key: MemberDescriptor,
    val value: MemberDescriptor,
    val traits: ContainerTraits? = null
) : ShapeDescriptor() {
    override val kind = "map"
}

data class StructureDescriptor(
    val members: Map<String, MemberDescriptor>,
    val errorTrait: ErrorTraitSpec? = null,
) : ShapeDescriptor() {
    override val kind = "structure"
}

data class UnionDescriptor(val members: Map<String, MemberDescriptor>) : ShapeDescriptor() {
    override val kind = "union"
}

data class MemberDescriptor(val target: String, val traits: MemberTraits)

data class ContainerTraits(val length: LengthSpec? = null)

data class ErrorTraitSpec(val type: String, val httpCode: Int? = null)
