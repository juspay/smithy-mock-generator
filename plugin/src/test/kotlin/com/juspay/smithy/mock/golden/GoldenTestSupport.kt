package com.juspay.smithy.mock.golden

import com.juspay.smithy.mock.MockServerPlugin
import org.assertj.core.api.Assertions.assertThat
import software.amazon.smithy.build.FileManifest
import software.amazon.smithy.build.PluginContext
import software.amazon.smithy.model.Model
import software.amazon.smithy.model.node.Node
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import kotlin.io.path.copyTo
import kotlin.io.path.relativeTo
import kotlin.io.path.walk

object GoldenTestSupport {
    private val updateMode: Boolean = System.getProperty("smg.updateGoldens") == "true"

    fun runFixture(fixtureName: String, tmp: Path) {
        val fixtureDir = Path.of("src/test/resources/fixtures/$fixtureName")
        require(Files.exists(fixtureDir)) { "fixture dir not found: $fixtureDir" }
        val modelFile = fixtureDir.resolve("model.smithy")
        val configFile = fixtureDir.resolve("plugin-config.json")

        val model = Model.assembler()
            .discoverModels(this::class.java.classLoader)
            .addImport(modelFile)
            .assemble()
            .unwrap()

        val cfg = Node.parse(Files.readString(configFile)).expectObjectNode()
        val ctx = PluginContext.builder()
            .model(model)
            .fileManifest(FileManifest.create(tmp))
            .settings(cfg)
            .build()

        MockServerPlugin().execute(ctx)

        val goldenDir = Path.of("src/test/resources/golden/$fixtureName")

        if (updateMode) {
            if (Files.exists(goldenDir)) goldenDir.toFile().deleteRecursively()
            Files.createDirectories(goldenDir)
            ctx.fileManifest.files.forEach { src ->
                val rel = src.relativeTo(tmp)
                val dst = goldenDir.resolve(rel.toString())
                Files.createDirectories(dst.parent)
                src.copyTo(dst, StandardCopyOption.REPLACE_EXISTING)
            }
            return
        }

        require(Files.exists(goldenDir)) { "no golden dir for '$fixtureName'; run with -Dsmg.updateGoldens=true to seed" }

        @OptIn(kotlin.io.path.ExperimentalPathApi::class)
        val expected = goldenDir.walk().filter { Files.isRegularFile(it) }.map { goldenDir.relativize(it).toString() }.sorted().toList()
        val actual = ctx.fileManifest.files.map { tmp.relativize(it).toString() }.sorted()
        assertThat(actual).withFailMessage("file set mismatch.\nactual=$actual\nexpected=$expected").isEqualTo(expected)

        actual.forEach { rel ->
            val a = Files.readString(tmp.resolve(rel))
            val e = Files.readString(goldenDir.resolve(rel))
            assertThat(a).withFailMessage("content drift in '$rel'").isEqualTo(e)
        }
    }
}
