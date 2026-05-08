package com.juspay.smithy.mock.golden

import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Path

class UserCrudGoldenTest {
    @Test
    fun `user-crud fixture matches golden`(@TempDir tmp: Path) {
        GoldenTestSupport.runFixture("user-crud", tmp)
    }
}
