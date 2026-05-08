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
}
