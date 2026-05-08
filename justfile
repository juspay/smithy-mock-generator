# smithy-mock-generator task runner.
# Run `just` (no args) to see this list.

set shell := ["bash", "-eu", "-o", "pipefail", "-c"]

# Default: show available recipes.
default:
    @just --list

# === Runtime (TypeScript / Vitest / Node 20+) ===

# Install runtime dev dependencies.
runtime-install:
    cd runtime && npm install --silent

# Strict typecheck — no emit.
runtime-typecheck: runtime-install
    cd runtime && npx tsc --noEmit

# Run the runtime test suite.
runtime-test: runtime-install
    cd runtime && npx vitest run --reporter=basic

# Compile to dist/.
runtime-build: runtime-install
    cd runtime && npm run build

# Pack a tarball — used by the e2e example to install the runtime locally.
runtime-pack: runtime-build
    cd runtime && npm pack

# === Plugin (Kotlin / Gradle / JDK 17) ===

# Run the plugin test suite (unit + golden).
plugin-test:
    cd plugin && ./gradlew --no-daemon test

# Build the publishable JAR.
plugin-jar:
    cd plugin && ./gradlew --no-daemon jar

# === Examples ===

# Full canned end-to-end: pack runtime → smithy build → install → boot → HTTP smoke → tear down.
e2e:
    bash examples/user-mock/e2e/run-e2e.sh

# Generate the superposition mock package (requires sibling clone of juspay/superposition).
superposition-gen:
    cd examples/superposition-mock && ./gradlew --no-daemon smithyBuild

# === Aggregate ===

# Everything CI runs: typecheck, runtime tests, plugin tests, user-mock e2e.
test: runtime-typecheck runtime-test plugin-test e2e

# === Cleanup ===

# Remove all generated artifacts and node_modules — slow next build, full reset.
clean:
    cd runtime && rm -rf dist node_modules *.tgz package-lock.json && cd ..
    cd plugin && ./gradlew --no-daemon clean
    cd examples/user-mock && ./gradlew --no-daemon clean || true
    rm -rf examples/user-mock/e2e/node_modules examples/user-mock/e2e/address.json examples/user-mock/e2e/server.log
    cd examples/superposition-mock && ./gradlew --no-daemon clean || true
    rm -f examples/superposition-mock/address.json examples/superposition-mock/server.log
