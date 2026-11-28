# Front — Juego 2D cenital de la EPS (raylib + C)

Vista 2D cenital de la planta baja de la Escuela Politécnica Superior (EPS), escrita en C99 con [raylib 5.5](https://www.raylib.com/). Se puede compilar y ejecutar tanto en nativo (escritorio) como en navegador web (WebAssembly con Emscripten).

Estética pixel-art: el suelo lleva grano de patrones 16×16 y el jugador es un
sprite 16×32 con 4 direcciones y animación de pasos (ver `assets/CREDITS.md`).
Si los PNG no se encuentran, el juego dibuja el render procedural de siempre:
la estética es progresiva, nunca rompe.

![Vista general](capturas/pixel.png)

## Estructura

| Ruta | Qué hay |
| :--- | :--- |
| `src/` | Juego en C99: `main`, `mapa`, `render`, `jugador`, `hud`, `net`, `pixel` |
| `assets/` | PNGs pixel-art + `CREDITS.md` (procedencia y licencias) |
| `tools/` | `check.ps1`: verificación completa en Windows (build + test + capturas) |
| `capturas/` | Capturas de referencia generadas con `make captura` |
| `web/` | `shell.html` para la build web |
| `build/` | Generado, no se versiona (binarios, objetos, web) |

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

### 1b. Versión nativa en Windows (sin Nix ni MSYS)

Necesitas [Zig](https://ziglang.org/download/) en tu `PATH` y el pack
`raylib-5.5_win64_mingw-w64.zip` de los
[releases de raylib](https://github.com/raysan5/raylib/releases/tag/5.5):

```powershell
$env:RAYLIB_DIR = 'C:\libs\raylib-5.5_win64_mingw-w64'
powershell -ExecutionPolicy Bypass -File tools\check.ps1  # compila + test + capturas
.\build\juego.exe
```

`tools\check.ps1` deja el juego en `build\juego.exe` (con `raylib.dll` al lado)
y genera las capturas de `capturas/`.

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
| `make captura TAREA=nombre` | Genera una captura en `capturas/nombre.png` (Linux usa `xvfb-run`; en Windows el binario corre directo). Flags útiles: `CAPTURA_FLAGS="--pos 20 19"`, `--zoom 1.5`, `--debug` |
| `make clean` | Elimina `build/` y el ejecutable `./juego` |

---

## Capturas de referencia

Se generan con `make captura` (o `tools\check.ps1` en Windows):

| Archivo | Qué muestra |
| :--- | :--- |
| `capturas/pixel.png` | Vista general (vestíbulo + bocadillo) |
| `capturas/aula.png` | Interior de un aula (`--pos 20 19`) |
| `capturas/laboratorio.png` | Laboratorio con zoom (`--pos 20 7 --zoom 1.5`) |
| `capturas/debug.png` | Vista de depuración (`--debug`, transitabilidad + camino) |

## Por qué sigue en C

Se valoró cambiar de lenguaje y se descartó: C99 + raylib da un binario único
sin runtime, compila en segundos, la build web (Emscripten/WASM) ya funciona y
todo el render/colisiones/pathfinding está ajustado a `TILE_SIZE = 48`.
Reescribirlo (TypeScript, Python, motor…) costaría semanas, rompería la
compatibilidad Nix/Web y no aportaría nada al jugador. El refactor se centra
donde sí pagaba: estética progresiva, build en Windows y verificación en un
comando.
