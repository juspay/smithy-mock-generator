package com.juspay.smithy.mock.descriptors

import software.amazon.smithy.model.Model
import software.amazon.smithy.model.shapes.Shape
import software.amazon.smithy.model.shapes.ShapeType
import software.amazon.smithy.model.traits.EnumValueTrait
import software.amazon.smithy.model.traits.ErrorTrait
import software.amazon.smithy.model.traits.HttpErrorTrait
import software.amazon.smithy.model.traits.LengthTrait

class ShapeDescriptorBuilder(private val model: Model) {
    fun build(shape: Shape): ShapeDescriptor {
        return when (shape.type) {
            ShapeType.STRING -> SimpleDescriptor("string")
            ShapeType.INTEGER -> SimpleDescriptor("integer")
            ShapeType.LONG -> SimpleDescriptor("long")
            ShapeType.FLOAT -> SimpleDescriptor("float")
            ShapeType.DOUBLE -> SimpleDescriptor("double")
            ShapeType.BOOLEAN -> SimpleDescriptor("boolean")
            ShapeType.TIMESTAMP -> SimpleDescriptor("timestamp")
            ShapeType.BLOB -> SimpleDescriptor("blob")
            ShapeType.DOCUMENT -> SimpleDescriptor("document")
            ShapeType.BIG_INTEGER -> SimpleDescriptor("integer")
            ShapeType.BIG_DECIMAL -> SimpleDescriptor("double")
            ShapeType.INT_ENUM -> EnumDescriptor(
                shape.allMembers.keys.toList()
            )
            ShapeType.ENUM -> EnumDescriptor(
                shape.allMembers.entries.map { (memberName, member) ->
                    member.getTrait(EnumValueTrait::class.java)
                        .flatMap { it.stringValue }
                        .orElse(memberName)
                }
            )
            ShapeType.LIST -> {
                val list = shape.asListShape().get()
                ListDescriptor(
                    member = MemberDescriptor(
                        target = list.member.target.toString(),
                        traits = TraitExtractor.fromMember(list.member),
                    ),
                    traits = list.getTrait(LengthTrait::class.java).orElse(null)?.let {
                        ContainerTraits(length = LengthSpec(it.min.orElse(null), it.max.orElse(null)))
                    }
                )
            }
            ShapeType.MAP -> {
                val map = shape.asMapShape().get()
                MapDescriptor(
                    key = MemberDescriptor(map.key.target.toString(), TraitExtractor.fromMember(map.key)),
                    value = MemberDescriptor(map.value.target.toString(), TraitExtractor.fromMember(map.value)),
                    traits = map.getTrait(LengthTrait::class.java).orElse(null)?.let {
                        ContainerTraits(length = LengthSpec(it.min.orElse(null), it.max.orElse(null)))
                    }
                )
            }
            ShapeType.STRUCTURE -> {
                val errorTrait = shape.getTrait(ErrorTrait::class.java).orElse(null)?.let {
                    ErrorTraitSpec(
                        type = it.value,
                        httpCode = shape.getTrait(HttpErrorTrait::class.java).map { e -> e.code }.orElse(null)
                            ?: when (it.value) { "client" -> 400; "server" -> 500; else -> null }
                    )
                }
                StructureDescriptor(
                    members = shape.allMembers.mapValues { (_, m) ->
                        MemberDescriptor(m.target.toString(), TraitExtractor.fromMember(m))
                    },
                    errorTrait = errorTrait,
                )
            }
            ShapeType.UNION -> UnionDescriptor(
                members = shape.allMembers.mapValues { (_, m) ->
                    MemberDescriptor(m.target.toString(), TraitExtractor.fromMember(m))
                }
            )
            ShapeType.RESOURCE -> {
                val resource = shape.asResourceShape().get()
                val members = linkedMapOf<String, MemberDescriptor>()
                resource.identifiers.forEach { (name, targetId) ->
                    members[name] = MemberDescriptor(
                        target = targetId.toString(),
                        traits = MemberTraits(required = true, resourceIdentifier = name),
                    )
                }
                resource.properties.forEach { (name, targetId) ->
                    if (name !in members) {
                        members[name] = MemberDescriptor(
                            target = targetId.toString(),
                            traits = MemberTraits(),
                        )
                    }
                }
                StructureDescriptor(members = members)
            }
            else -> error("unsupported shape type ${shape.type} for ${shape.id}")
        }
    }
}
