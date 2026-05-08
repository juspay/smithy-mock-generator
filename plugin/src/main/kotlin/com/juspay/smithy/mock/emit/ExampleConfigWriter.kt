package com.juspay.smithy.mock.emit

class ExampleConfigWriter {
    fun render(): String = """
        # mock-config.example.yaml — copy to mock-config.yaml and edit

        server:
          port: 8080
          host: 127.0.0.1
          hotReload: false

        validation: strict      # strict | warn | off

        admin:
          enabled: false
          port: 8081
          host: 127.0.0.1

        defaults:
          latencyMs: 0
          failureRate: 0.0

        operations: {}          # per-operation overrides keyed by Smithy id
        # operations:
        #   example#GetUser:
        #     latencyMs: 50

        scenarios: {}
        # scenarios:
        #   flaky:
        #     defaults: { latencyMs: 200 }
        #     operations:
        #       example#GetUser:
        #         failureRate: 0.5
        #         onFailure: { status: 503, body: { code: "Unavailable" } }
    """.trimIndent() + "\n"
}
