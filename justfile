# smithy-mock-generator task runner.
# Each subproject owns its own justfile; this one composes them.
# Run `just` (no args) to see the recipe list.

set shell := ["bash", "-eu", "-o", "pipefail", "-c"]

mod runtime
mod plugin

# Default: show available recipes.
default:
    @just --list

# === Bootstrap (non-Nix users) ===

# Install dev tooling (node 20+, jdk 17+, just) via the host package manager — non-Nix users only.
install-deps:
    @bash scripts/install-deps.sh

# === Aggregates ===

# Everything CI runs: typecheck, runtime tests, plugin tests, user-mock e2e.
test:
    @just runtime::typecheck
    @just runtime::test
    @just plugin::test
    @just e2e

# === Examples ===

# Full canned end-to-end against examples/user-mock: pack runtime → smithy build → install → boot → HTTP smoke → tear down.
e2e:
    bash examples/user-mock/e2e/run-e2e.sh

# Generate the superposition mock package (requires sibling clone of juspay/superposition).
superposition-gen:
    cd examples/superposition-mock && ./gradlew --no-daemon smithyBuild

# === Cleanup ===

# Remove all generated artifacts and node_modules — slow next build, full reset.
clean:
    @just runtime::clean
    @just plugin::clean
    @cd examples/user-mock && ./gradlew --no-daemon clean || true
    @rm -rf examples/user-mock/e2e/node_modules examples/user-mock/e2e/address.json examples/user-mock/e2e/server.log
    @cd examples/superposition-mock && ./gradlew --no-daemon clean || true
    @rm -f examples/superposition-mock/address.json examples/superposition-mock/server.log
