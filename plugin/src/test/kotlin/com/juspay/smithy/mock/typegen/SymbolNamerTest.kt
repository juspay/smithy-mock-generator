package com.juspay.smithy.mock.typegen

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class SymbolNamerTest {
    @Test
    fun `simple namespace and shape produce camelCase TS identifier`() {
        val namer = SymbolNamer()
        assertThat(namer.tsIdentifier("example#User")).isEqualTo("User")
        assertThat(namer.tsTypeFile("example#User")).isEqualTo("src/types/User.ts")
        assertThat(namer.tsOperationFile("example#GetUser")).isEqualTo("src/operations/GetUser.ts")
    }

    @Test
    fun `disambiguates collisions across namespaces`() {
        val namer = SymbolNamer()
        val a = namer.tsIdentifier("foo#User")
        val b = namer.tsIdentifier("bar#User")
        assertThat(a).isEqualTo("User")
        assertThat(b).isEqualTo("BarUser")
    }

    @Test
    fun `smithy primitives never get type files`() {
        val namer = SymbolNamer()
        assertThat(namer.isExternal("smithy.api#String")).isTrue()
        assertThat(namer.isExternal("example#User")).isFalse()
    }

    @Test
    fun `triple collision falls through numeric suffixes`() {
        val namer = SymbolNamer()
        // First grabs the bare name.
        assertThat(namer.tsIdentifier("a.b.foo#User")).isEqualTo("User")
        // Different ns tail produces FooUser via the prefix.
        assertThat(namer.tsIdentifier("a.c.foo#User")).isEqualTo("FooUser")
        // Same ns tail as the second — the prefix candidate is taken, fall through to FooUser2.
        assertThat(namer.tsIdentifier("a.d.foo#User")).isEqualTo("FooUser2")
        // Repeating any prior call returns the SAME identifier.
        assertThat(namer.tsIdentifier("a.b.foo#User")).isEqualTo("User")
        assertThat(namer.tsIdentifier("a.d.foo#User")).isEqualTo("FooUser2")
    }
}
