package com.juspay.smithy.mock

import com.juspay.smithy.mock.config.PluginConfig
import com.juspay.smithy.mock.descriptors.OperationDescriptorBuilder
import com.juspay.smithy.mock.descriptors.ShapeDescriptor
import com.juspay.smithy.mock.descriptors.ShapeDescriptorBuilder
import com.juspay.smithy.mock.discovery.ServiceWalker
import com.juspay.smithy.mock.emit.ExampleConfigWriter
import com.juspay.smithy.mock.emit.IndexTsWriter
import com.juspay.smithy.mock.emit.OperationsTsWriter
import com.juspay.smithy.mock.emit.PackageJsonWriter
import com.juspay.smithy.mock.emit.ReadmeWriter
import com.juspay.smithy.mock.emit.ShapesTsWriter
import com.juspay.smithy.mock.emit.TsConfigWriter
import com.juspay.smithy.mock.typegen.SymbolNamer
import com.juspay.smithy.mock.typegen.TsTypeWriter
import software.amazon.smithy.build.PluginContext
import software.amazon.smithy.build.SmithyBuildPlugin
import software.amazon.smithy.model.knowledge.NeighborProviderIndex
import software.amazon.smithy.model.neighbor.Walker
import software.amazon.smithy.model.shapes.Shape
import software.amazon.smithy.model.shapes.ShapeType

class MockServerPlugin : SmithyBuildPlugin {
    override fun getName(): String = "mock-server"

    override fun execute(context: PluginContext) {
        val cfg = PluginConfig.from(context.settings)
        val model = context.model
        val (service, operations) = ServiceWalker.walk(model, cfg.service)

        // Discover all shapes reachable from the service.
        val walker = Walker(NeighborProviderIndex.of(model).provider)
        val reachable: Set<Shape> = walker.walkShapes(service).filterNot { it.isMemberShape }.toSet()

        val shapeBuilder = ShapeDescriptorBuilder(model)
        val shapeTable: Map<String, ShapeDescriptor> = reachable
            .filter { it.type != ShapeType.SERVICE && it.type != ShapeType.RESOURCE && it.type != ShapeType.OPERATION }
            .associate { it.id.toString() to shapeBuilder.build(it) }

        val opBuilder = OperationDescriptorBuilder(model, service)
        val opDescriptors = operations.map { opBuilder.build(it) }

        if (cfg.validateConfig.isNotEmpty()) {
            com.juspay.smithy.mock.validate.ConfigValidator.validate(cfg.validateConfig, opDescriptors)
        }

        // Emit shape descriptor table
        context.fileManifest.writeFile("src/shapes.ts", ShapesTsWriter().render(shapeTable))

        // Emit operations
        val opNames = opDescriptors.map { it.id.substringAfter('#') }
        opDescriptors.forEach { d ->
            context.fileManifest.writeFile("src/operations/${d.id.substringAfter('#')}.ts", OperationsTsWriter().render(d))
        }

        // Emit per-shape TS types
        val namer = SymbolNamer()
        val tsWriter = TsTypeWriter(namer)
        reachable
            .filter { !it.isMemberShape && !namer.isExternal(it.id.toString()) }
            .filter { it.type != ShapeType.SERVICE && it.type != ShapeType.RESOURCE && it.type != ShapeType.OPERATION }
            .forEach { shape ->
                val descriptor = shapeBuilder.build(shape)
                val content = tsWriter.render(shape.id.toString(), descriptor)
                context.fileManifest.writeFile("src/types/${namer.tsIdentifier(shape.id.toString())}.ts", content)
            }

        // Emit index, package.json, tsconfig.json, README, example config
        context.fileManifest.writeFile("src/index.ts", IndexTsWriter().render(opNames))
        context.fileManifest.writeFile("package.json", PackageJsonWriter().render(cfg))
        context.fileManifest.writeFile("tsconfig.json", TsConfigWriter().render())
        context.fileManifest.writeFile("README.md", ReadmeWriter().render(cfg))
        context.fileManifest.writeFile("mock-config.example.yaml", ExampleConfigWriter().render())
    }
}
