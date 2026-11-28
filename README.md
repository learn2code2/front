# Front — Juego 2D cenital de la EPS (raylib + C)

Vista 2D cenital de la planta baja de la Escuela Politécnica Superior (EPS), escrita en C99 con [raylib 5.5](https://www.raylib.com/). Se puede compilar y ejecutar tanto en nativo (escritorio) como en navegador web (WebAssembly con Emscripten).

## Controles

- **Movimiento:** `WASD`, flechas de dirección o clic en el mapa
- **Zoom:** rueda del ratón
- **Interactuar:** `E`
- **Chat:** `Intro`

---

## Ejecución CON Nix (recomendado)

El archivo `flake.nix` configura automáticamente todo el entorno (`gcc`, `make`, `pkg-config`, `raylib 5.5`, `emscripten`, `python3`, `xvfb-run` y el código fuente de raylib en `$RAYLIB_SRC`).

1. Entra en el entorno de desarrollo:
   ```bash
   nix develop
   ```

2. Dentro del entorno puedes ejecutar:
   - **Versión nativa (escritorio):**
     ```bash
     make && ./juego
     ```
   - **Versión web (`http://localhost:8000`):**
     ```bash
     make serve
     ```
   - **Generar una captura de pantalla sin abrir ventana (`capturas/prueba.png`):**
     ```bash
     make captura TAREA=prueba
     ```

También puedes lanzarlo en un solo comando sin abrir una sesión interactiva:
```bash
nix develop -c bash -c "make && ./juego"
nix develop -c make serve
```

---

## Ejecución SIN Nix

### 1. Versión nativa (escritorio)

Necesitas tener instalados `gcc`, `make`, `pkg-config` y `raylib` (versión 5.x recomendada):

- **Arch Linux:**
  ```bash
  sudo pacman -S base-devel pkgconf raylib
  ```
- **Ubuntu / Debian:**
  ```bash
  sudo apt install build-essential pkg-config libraylib-dev
  ```
- **Fedora:**
  ```bash
  sudo dnf install gcc make pkgconf-pkg-config raylib-devel
  ```

Compila y ejecuta con:
```bash
make && ./juego
```

*(Si instalaste raylib manualmente sin `pkg-config`, ejecuta `make RAYLIB_LIBS="-lraylib -lm"`).*

### 2. Versión web (WebAssembly)

Para compilar la versión web sin Nix necesitas:
1. **Emscripten** (`emcc` y `emar` en tu `PATH`)
2. **Python 3** (para el servidor HTTP local)
3. El **código fuente de raylib 5.5** para compilar `libraylib.web.a`

Pasos:
```bash
# 1. Descargar el código fuente de raylib 5.5 (solo la primera vez)
git clone --depth 1 --branch 5.5 https://github.com/raysan5/raylib.git /tmp/raylib-src

# 2. Compilar a WebAssembly y levantar servidor en http://localhost:8000
make serve RAYLIB_SRC=/tmp/raylib-src
```

---

## Comandos del `Makefile`

| Comando | Descripción |
| :--- | :--- |
| `make` | Compila el binario nativo `./juego` |
| `make raylib-web` | Compila `build/raylib-web/libraylib.web.a` con Emscripten |
| `make web` | Genera `build/web/index.html`, `index.js` e `index.wasm` |
| `make serve` | Compila la versión web y la sirve en `http://localhost:8000` (configurable con `PORT=8080`) |
| `make captura TAREA=nombre` | Genera una captura en `capturas/nombre.png` usando `xvfb-run` |
| `make clean` | Elimina `build/` y el ejecutable `./juego` |
