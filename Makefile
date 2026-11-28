# Makefile del juego 2D cenital de la EPS. Usar siempre dentro de `nix develop`.
#   make                  -> ./juego (nativo)
#   make raylib-web       -> build/raylib-web/libraylib.web.a (raylib compilada con emcc)
#   make web              -> build/web/index.html, .js, .wasm
#   make serve            -> http://localhost:8000
#   make captura TAREA=x  -> capturas/x.png

CC      ?= gcc
CFLAGS  += -std=c99 -Wall -Wextra -O2
SRC     := $(wildcard src/*.c)
HDR     := $(wildcard src/*.h)

RAYLIB_CFLAGS := $(shell pkg-config --cflags raylib 2>/dev/null)
RAYLIB_LIBS   := $(shell pkg-config --libs raylib 2>/dev/null) -lm

.PHONY: all web raylib-web serve captura clean
all: juego

juego: $(SRC) $(HDR)
	$(CC) $(CFLAGS) $(RAYLIB_CFLAGS) -o $@ $(SRC) $(RAYLIB_LIBS)

# --- captura (Linux: xvfb + render por software; Windows: directo) ---
TAREA ?= prueba
CAPTURA_FLAGS ?=
captura: juego
	@mkdir -p capturas
ifeq ($(OS),Windows_NT)
	./juego --captura capturas/$(TAREA).png $(CAPTURA_FLAGS)
else
	env -u WAYLAND_DISPLAY LIBGL_ALWAYS_SOFTWARE=1 xvfb-run -a -s "-screen 0 1280x720x24" \
		./juego --captura capturas/$(TAREA).png $(CAPTURA_FLAGS)
endif
	@echo "Captura en capturas/$(TAREA).png"

# --- raylib para web (la fuente viene del flake: $$RAYLIB_SRC) ---
RAYLIB_WEB_DIR := build/raylib-web
RAYLIB_WEB     := $(RAYLIB_WEB_DIR)/libraylib.web.a
RAYLIB_MODS    := rcore rshapes rtextures rtext rmodels utils raudio

raylib-web: $(RAYLIB_WEB)

$(RAYLIB_WEB): flake.lock $(if $(RAYLIB_SRC),$(shell find "$(RAYLIB_SRC)/src" -type f))
	@test -n "$(RAYLIB_SRC)" || { echo "RAYLIB_SRC no definido: usa nix develop"; exit 1; }
	@mkdir -p $(RAYLIB_WEB_DIR)
	for m in $(RAYLIB_MODS); do \
		emcc -c $(RAYLIB_SRC)/src/$$m.c -o $(RAYLIB_WEB_DIR)/$$m.o -Os -w \
			-DPLATFORM_WEB -DGRAPHICS_API_OPENGL_ES2 -I$(RAYLIB_SRC)/src || exit 1; \
	done
	emar rcs $@ $(addprefix $(RAYLIB_WEB_DIR)/,$(addsuffix .o,$(RAYLIB_MODS)))

# --- build web ---
WEB_DIR   := build/web
WEB_SHELL := web/shell.html
ASSETS    := $(shell find assets -type f 2>/dev/null)
WEB_FILES := $(addprefix $(WEB_DIR)/,index.html index.js index.wasm)
WEB_FLAGS := -std=c99 -Wall -Wextra -Os -DPLATFORM_WEB -I$(RAYLIB_SRC)/src \
             -DGRAPHICS_API_OPENGL_ES2 -s USE_GLFW=3 -s ALLOW_MEMORY_GROWTH=1 -s MINIFY_HTML=0 \
             -s EXPORTED_FUNCTIONS=_main,_SetWindowSize --shell-file $(WEB_SHELL) \
             --preload-file assets

web: $(WEB_FILES)

$(WEB_FILES) &: $(SRC) $(HDR) $(ASSETS) $(RAYLIB_WEB) $(WEB_SHELL) Makefile
	@mkdir -p $(WEB_DIR)
	emcc $(WEB_FLAGS) -o $(WEB_DIR)/index.html $(SRC) $(RAYLIB_WEB)

PORT ?= 8000
serve: web
	python3 -m http.server -d $(WEB_DIR) $(PORT)

clean:
	rm -rf build juego
