package com.juspay.smithy.mock.emit

import com.juspay.smithy.mock.config.PluginConfig

class PackageJsonWriter {
    fun render(cfg: PluginConfig): String = """
        {
          "name": "${cfg.packageName}",
          "version": "${cfg.packageVersion}",
          "description": "Generated mock server",
          "main": "dist/index.js",
          "types": "dist/index.d.ts",
          "scripts": {
            "build": "tsc",
            "start": "node dist/index.js"
          },
          "dependencies": {
            "@smithy-mock-generator/runtime": "${cfg.runtimeReference}",
            "fastify": "^4.28.0"
          },
          "devDependencies": {
            "typescript": "^5.5.0",
            "@types/node": "^20.14.0"
          },
          "engines": {
            "node": ">=20"
          }
        }
    """.trimIndent() + "\n"
}
