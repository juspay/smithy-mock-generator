package com.juspay.smithy.mock.emit

class TsConfigWriter {
    fun render(): String = """
        {
          "compilerOptions": {
            "target": "ES2022",
            "module": "CommonJS",
            "moduleResolution": "Node",
            "strict": true,
            "esModuleInterop": true,
            "skipLibCheck": true,
            "outDir": "dist",
            "rootDir": "src",
            "declaration": true,
            "sourceMap": true
          },
          "include": ["src/**/*"]
        }
    """.trimIndent() + "\n"
}
