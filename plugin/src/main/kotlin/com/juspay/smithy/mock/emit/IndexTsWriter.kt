package com.juspay.smithy.mock.emit

class IndexTsWriter {
    fun render(operationNames: List<String>): String = buildString {
        append("import { createMockServer as createServer, type MockConfig } from '@smithy-mock-generator/runtime';\n")
        append("import { shapes } from './shapes';\n")
        operationNames.forEach { name ->
            append("import { $name } from './operations/$name';\n")
        }
        append("\n")
        append("export function createMockServer(config?: Partial<MockConfig>) {\n")
        append("  return createServer({\n")
        append("    shapes,\n")
        append("    operations: [${operationNames.joinToString(", ")}],\n")
        append("    config: (config ?? {}) as MockConfig,\n")
        append("  });\n")
        append("}\n")
        append("\n")
        append("if (require.main === module) {\n")
        append("  const server = createMockServer();\n")
        append("  server.listen().catch((e: unknown) => { console.error(e); process.exit(1); });\n")
        append("}\n")
    }
}
