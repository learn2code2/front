/* main.c - arranque, bucle principal y modo captura (versión 2D cenital).
   Uso: ./juego [--captura ruta.png] [--debug] [--pos X Y] [--zoom Z] */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "raylib.h"
#include "rlgl.h"
#include "comun.h"
#include "mapa.h"
#include "pixel.h"
#include "render.h"
#include "jugador.h"
#include "hud.h"
#include "net.h"
#ifdef PLATFORM_WEB
#include <emscripten/emscripten.h>
#endif

#define ANCHO 1280
#define ALTO 720
#define FRAMES_CAPTURA 30

int modoDebug = 0;

static const char *rutaCaptura = NULL;
static int frames = 0;

static void frame(void)
{
    float dt = GetFrameTime();
    if (rutaCaptura) dt = 1.0f / 60.0f;   /* captura determinista */

    net_actualizar();
    jugador_actualizar(dt);
    hud_actualizar(dt);

    BeginDrawing();
    ClearBackground((Color){ 24, 26, 32, 255 });
    BeginMode2D(hud_camara());
    render_mundo();
    EndMode2D();
    hud_dibujar();

    if (rutaCaptura && ++frames == FRAMES_CAPTURA) {
        /* Se lee el framebuffer antes de EndDrawing y se exporta con la ruta completa
           (TakeScreenshot de raylib descarta los directorios de la ruta). */
        rlDrawRenderBatchActive();   /* vacía lo pendiente (HUD) antes de leer */
        Image img = LoadImageFromScreen();
        int ok = ExportImage(img, rutaCaptura);
        UnloadImage(img);
        EndDrawing();
        pixel_unload();
        CloseWindow();
        exit(ok ? 0 : 1);
    }
    EndDrawing();
}

int main(int argc, char **argv)
{
    int posX = -1, posY = -1;
    float zoomInicial = 1.0f;
    const char *chatCaptura = NULL;
    for (int i = 1; i < argc; i++) {
        if (!strcmp(argv[i], "--captura") && i + 1 < argc) rutaCaptura = argv[++i];
        else if (!strcmp(argv[i], "--debug")) modoDebug = 1;
        else if (!strcmp(argv[i], "--pos") && i + 2 < argc) {
            posX = atoi(argv[++i]);
            posY = atoi(argv[++i]);
        } else if (!strcmp(argv[i], "--zoom") && i + 1 < argc) {
            zoomInicial = (float)atof(argv[++i]);
        } else if (!strcmp(argv[i], "--chat") && i + 1 < argc) {
            chatCaptura = argv[++i];
        }
    }

    SetConfigFlags(FLAG_MSAA_4X_HINT | (rutaCaptura ? 0 : FLAG_WINDOW_RESIZABLE));
    SetTraceLogLevel(LOG_WARNING);
    InitWindow(ANCHO, ALTO, "EPS - Planta baja (2D)");
    SetExitKey(KEY_NULL);   /* ESC no cierra (se usa para cerrar el chat) */
    SetTargetFPS(60);

    mapa_init();
    pixel_init();
    render_init();
    net_conectar("Tú");
    jugador_init();
    if (posX >= 0 && posY >= 0) {
        jugadores[miId].x = posX;
        jugadores[miId].y = posY;
        jugadores[miId].px = (float)posX;
        jugadores[miId].py = (float)posY;
    }
    hud_init();
    if (zoomInicial != 1.0f) hud_fijar_zoom(zoomInicial);

    if (rutaCaptura) {
        if (chatCaptura) net_chat(chatCaptura);
        else if (posX < 0) net_chat("¡Hola, EPS!");
        if (modoDebug) jugador_ir_a(22, 18);
    }

#ifdef PLATFORM_WEB
    emscripten_set_main_loop(frame, 0, 1);
#else
    while (!WindowShouldClose()) frame();
    pixel_unload();
    CloseWindow();
#endif
    return 0;
}
