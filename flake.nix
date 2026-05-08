{
  description = "smithy-mock-generator dev environment — Node 20 + JDK 17 + just";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";
  };

  outputs = { self, nixpkgs, flake-utils }:
    flake-utils.lib.eachDefaultSystem (system:
      let pkgs = nixpkgs.legacyPackages.${system}; in {
        devShells.default = pkgs.mkShell {
          name = "smithy-mock-generator";

          packages = with pkgs; [
            # Runtime + e2e
            nodejs_20

            # Plugin + example builds
            jdk17
            gradle

            # Task runner
            just

            # Convenience for poking the running mock + working with PRs
            curl
            jq
            gh
            git
          ];

          shellHook = ''
            export JAVA_HOME=${pkgs.jdk17}
            echo "smithy-mock-generator dev shell"
            echo "  node    $(node --version)"
            echo "  java    $(java -version 2>&1 | head -1)"
            echo "  gradle  $(gradle --version | grep '^Gradle' | head -1)"
            echo "  just    $(just --version)"
            echo
            echo "  just         # list recipes"
            echo "  just test    # full local check (typecheck + tests + e2e)"
          '';
        };
      });
}
