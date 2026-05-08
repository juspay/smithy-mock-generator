package com.juspay.smithy.mock.typegen

import com.juspay.smithy.mock.descriptors.*
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class TsTypeWriterTest {
    @Test
    fun `writes structure with required and optional members`() {
        val d = StructureDescriptor(members = mapOf(
            "name" to MemberDescriptor("smithy.api#String", MemberTraits(required = true)),
            "age" to MemberDescriptor("smithy.api#Integer", MemberTraits()),
        ))
        val out = TsTypeWriter(SymbolNamer()).render("example#User", d)
        assertThat(out).contains("export interface User {")
        assertThat(out).contains("name: string;")
        assertThat(out).contains("age?: number;")
    }

    @Test
    fun `writes enum as string union`() {
        val d = EnumDescriptor(members = listOf("ACTIVE", "INACTIVE"))
        val out = TsTypeWriter(SymbolNamer()).render("example#Status", d)
        assertThat(out).contains("export type Status = 'ACTIVE' | 'INACTIVE';")
    }

    @Test
    fun `writes list as array`() {
        val d = ListDescriptor(member = MemberDescriptor("example#User", MemberTraits()))
        val namer = SymbolNamer()
        namer.tsIdentifier("example#User")  // claim identifier
        val out = TsTypeWriter(namer).render("example#UserList", d)
        assertThat(out).contains("import type { User } from './User';")
        assertThat(out).contains("export type UserList = User[];")
    }

    @Test
    fun `writes union as discriminated union of single-key objects`() {
        val d = UnionDescriptor(members = mapOf(
            "added" to MemberDescriptor("smithy.api#String", MemberTraits()),
            "removed" to MemberDescriptor("smithy.api#String", MemberTraits()),
        ))
        val out = TsTypeWriter(SymbolNamer()).render("example#Event", d)
        assertThat(out).contains("export type Event =")
        assertThat(out).contains("{ added: string }")
        assertThat(out).contains("{ removed: string }")
    }
}
