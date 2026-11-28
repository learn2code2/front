{
  description = "Juego 2D cenital de la EPS (raylib + C)";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-25.05";
    # Fuente de raylib para compilar libraylib.web.a con emcc (la de nixpkgs solo es nativa).
    # Misma versión que la raylib nativa de nixpkgs para que la API coincida.
    raylib-src = {
      url = "github:raysan5/raylib/5.5";
      flake = false;
    };
  };

  outputs = { self, nixpkgs, raylib-src }:
    let
      system = "x86_64-linux";
      pkgs = nixpkgs.legacyPackages.${system};
      # El Xvfb por defecto de xvfb-run no trae GLX; usamos el del xorg-server completo.
      xvfb-run-glx = pkgs.xvfb-run.override {
        xorg = pkgs.xorg // { xvfb = pkgs.xorg.xorgserver; };
      };
    in {
      devShells.${system}.default = pkgs.mkShell {
        packages = with pkgs; [
          gcc gnumake pkg-config raylib emscripten xvfb-run-glx mesa git python3
        ];
        shellHook = ''
          export RAYLIB_SRC=${raylib-src}
          # emscripten falla si su caché está en el store de Nix (solo lectura)
          export EM_CACHE=$PWD/.emcache
          export LIBGL_DRIVERS_PATH=${pkgs.mesa}/lib/dri
          export __EGL_VENDOR_LIBRARY_DIRS=${pkgs.mesa}/share/glvnd/egl_vendor.d
          export LD_LIBRARY_PATH=${pkgs.mesa}/lib''${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}
        '';
      };
    };
}
