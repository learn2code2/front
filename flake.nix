{
  description = "Code2Escape: entorno de desarrollo y arranque rápido de la web";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs = { nixpkgs, ... }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" "x86_64-darwin" "aarch64-darwin" ];
      forAll = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in
    {
      # nix develop → shell con node/npm en el PATH
      devShells = forAll (pkgs: {
        default = pkgs.mkShell { packages = [ pkgs.nodejs_24 ]; };
      });

      # nix run → instala dependencias si faltan y levanta la web
      # nix run . -- --port 5174 → pasa argumentos extra a vite
      apps = forAll (pkgs:
        let
          dev = pkgs.writeShellApplication {
            name = "code2escape-dev";
            runtimeInputs = [ pkgs.nodejs_24 ];
            text = ''
              if [ ! -f package.json ]; then
                echo "Ejecuta 'nix run' desde la carpeta del proyecto." >&2
                exit 1
              fi
              if [ ! -d node_modules ] || [ package-lock.json -nt node_modules ]; then
                npm ci
              fi
              exec npm run dev -- --open "$@"
            '';
          };
        in
        { default = { type = "app"; program = "${dev}/bin/code2escape-dev"; }; });
    };
}
