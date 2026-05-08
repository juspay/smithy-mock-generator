#!/usr/bin/env bash
# Bootstrap the dev tooling smithy-mock-generator needs for local builds.
# Targets non-nix setups; nix users get everything from `nix develop`.
#
# Required tools: node 20+, jdk 17+, just.
# Gradle is provided by the wrapper in plugin/ + examples/*/gradlew.

set -euo pipefail

if [ -n "${IN_NIX_SHELL:-}" ] || [ -n "${NIX_PATH:-}" ] && command -v nix >/dev/null 2>&1; then
  if [ -n "${IN_NIX_SHELL:-}" ]; then
    echo "Already in a nix shell — flake.nix provides node, jdk, just. Nothing to install."
    exit 0
  fi
fi

OS="$(uname -s)"

manual_instructions() {
  cat >&2 <<EOF
Could not auto-install. Install manually:

  Node.js 20+   — https://nodejs.org/  (or use nvm / fnm / volta / mise)
  JDK 17+       — https://adoptium.net/  (Temurin) or 'sudo apt install openjdk-17-jdk'
  just          — https://just.systems/man/en/installation.html

Then re-run \`just test\` from the repo root.
EOF
}

case "$OS" in
  Darwin)
    if ! command -v brew >/dev/null; then
      echo "Homebrew not found." >&2
      echo "Install it first: https://brew.sh" >&2
      manual_instructions
      exit 1
    fi
    echo "Detected macOS + Homebrew. Installing: node@20, openjdk@17, just"
    brew install node@20 openjdk@17 just
    echo
    echo "Note: 'brew install openjdk@17' is keg-only. Add it to PATH:"
    echo "  export PATH=\"\$(brew --prefix openjdk@17)/bin:\$PATH\""
    ;;

  Linux)
    if command -v apt-get >/dev/null; then
      echo "Detected apt. Installing: nodejs (via NodeSource), default-jdk, just"
      if ! command -v node >/dev/null || [ "$(node --version | sed 's/v//;s/\..*//')" -lt 20 ]; then
        echo "Adding NodeSource repo for Node 20..."
        curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
      fi
      sudo apt-get update
      sudo apt-get install -y nodejs default-jdk
      if ! command -v just >/dev/null; then
        # 'just' not in default Ubuntu/Debian repos as of mainstream releases — use the prebuilt binary.
        echo "Installing just via prebuilt binary..."
        curl --proto '=https' --tlsv1.2 -sSf https://just.systems/install.sh \
          | bash -s -- --to /usr/local/bin
      fi
    elif command -v dnf >/dev/null; then
      echo "Detected dnf. Installing: nodejs, java-17-openjdk-devel, just"
      sudo dnf install -y nodejs java-17-openjdk-devel just
    elif command -v pacman >/dev/null; then
      echo "Detected pacman. Installing: nodejs, jdk17-openjdk, just"
      sudo pacman -S --needed --noconfirm nodejs jdk17-openjdk just
    else
      echo "Unsupported Linux distribution (no apt-get / dnf / pacman)." >&2
      manual_instructions
      exit 1
    fi
    ;;

  *)
    echo "Unsupported OS: $OS" >&2
    manual_instructions
    exit 1
    ;;
esac

echo
echo "Verifying:"
printf '  node:  ';  node --version || echo "(missing)"
printf '  java:  ';  java -version 2>&1 | head -1 || echo "(missing)"
printf '  just:  ';  just --version  || echo "(missing)"
echo
echo "Done. Run \`just test\` from the repo root."
