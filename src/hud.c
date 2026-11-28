/* hud.c - cámara cenital 2D, HUD, minimapa, tecla E, avisos, mensajes y chat local. */
#include <math.h>
#include <stdlib.h>
#include <stdio.h>
#include <string.h>
#include "raylib.h"
#include "hud.h"
#include "comun.h"
#include "mapa.h"
#include "render.h"
#include "net.h"

#define ZOOM_MIN 0.5f
#define ZOOM_MAX 2.0f
#define SUAVIZADO_CAMARA 8.0f    /* 1/s: cuanto mayor, más rápido alcanza al jugador */
#define SUAVIZADO_ZOOM 12.0f

#define MINI_CASILLA 5           /* píxeles por casilla en el minimapa */
#define MINI_MARGEN 10

#define DURACION_INFO 5.0
#define MAX_CHAT 100             /* bytes (UTF-8) */
#define MAX_LINEAS 8
#define ANCHO_BOCADILLO 220

static Camera2D cam;
static int camLista = 0;
static float zoomObjetivo = 1.0f;

/* Mensaje grande centrado */
static char mensaje[256];
static double mensajeDesde = 0, mensajeHasta = 0;

/* Panel de info (tecla E): texto y casilla de la que viene */
static const char *infoTexto = NULL;
static int infoX, infoY;
static double infoHasta = 0;

/* Estado de proximidad calculado en hud_actualizar */
static const char *avisoCerca = NULL;
static int hayInfoCerca = 0;

/* Chat */
static int chatAbierto = 0;
static char chat[MAX_CHAT + 1];
static int chatLen = 0;

/* ---------------------------------------------------------------- utilidades */

static Vector2 objetivo_camara(void)
{
    const Jugador *j = &jugadores[miId];
    return casilla_a_mundo(j->px, j->py);
}

static Rectangle rect_minimapa(void)
{
    float w = MAPA_W * MINI_CASILLA, h = MAPA_H * MINI_CASILLA;
    return (Rectangle){ GetScreenWidth() - MINI_MARGEN - w, MINI_MARGEN + 16, w, h };
}

int hud_sobre_minimapa(Vector2 pos)
{
    Rectangle r = rect_minimapa();
    Rectangle marco = { r.x - 4, r.y - 18, r.width + 8, r.height + 22 };
    return CheckCollisionPointRec(pos, marco);
}

/* Busca en la casilla (x, y) y sus 8 vecinas una que devuelva texto con f. */
static const char *buscar_cerca(const char *(*f)(int, int), int x, int y, int *cx, int *cy)
{
    for (int dy = -1; dy <= 1; dy++)
        for (int dx = -1; dx <= 1; dx++) {
            const char *t = f(x + dx, y + dy);
            if (t && t[0]) {
                if (cx) *cx = x + dx;
                if (cy) *cy = y + dy;
                return t;
            }
        }
    return NULL;
}

/* Parte texto en líneas de como mucho ancho px (por palabras; si una palabra no cabe,
   la corta por caracteres sin romper secuencias UTF-8). Devuelve el número de líneas. */
static int partir_lineas(const char *texto, int tam, int ancho, char lineas[][128], int max)
{
    int n = 0;
    const char *s = texto;
    while (*s && n < max) {
        const char *corte = NULL, *espacio = NULL, *p = s;
        char buf[128];
        while (*p) {
            int bytes = 1;
            GetCodepointNext(p, &bytes);
            int len = (int)(p + bytes - s);
            if (*p == '\n') { corte = p; break; }
            if (len >= (int)sizeof buf) { corte = espacio ? espacio : p; break; }
            memcpy(buf, s, len);
            buf[len] = '\0';
            if (MeasureText(buf, tam) > ancho && p > s) {
                corte = espacio ? espacio : p;
                break;
            }
            if (*p == ' ') espacio = p;
            p += bytes;
        }
        if (!corte) corte = p;
        int len = (int)(corte - s);
        memcpy(lineas[n], s, len);
        lineas[n][len] = '\0';
        n++;
        s = corte;
        if (*s == ' ' || *s == '\n') s++;
    }
    return n;
}

static void texto_centrado(const char *t, int cx, int y, int tam, Color c)
{
    DrawText(t, cx - MeasureText(t, tam) / 2, y, tam, c);
}

/* ---------------------------------------------------------------- API */

void hud_init(void)
{
    cam.zoom = 1.0f;
    cam.rotation = 0.0f;
    cam.offset = (Vector2){ GetScreenWidth() / 2.0f, GetScreenHeight() / 2.0f };
    cam.target = objetivo_camara();
    zoomObjetivo = 1.0f;
    camLista = 0;
    chatAbierto = 0;
    chatLen = 0;
    chat[0] = '\0';
    infoTexto = NULL;
    avisoCerca = NULL;
    mensajeHasta = 0;
}

void hud_fijar_zoom(float zoom)
{
    if (zoom < ZOOM_MIN) zoom = ZOOM_MIN;
    if (zoom > ZOOM_MAX) zoom = ZOOM_MAX;
    cam.zoom = zoom;
    zoomObjetivo = zoom;
}

static void actualizar_chat(void)
{
    if (IsKeyPressed(KEY_ESCAPE)) {
        chatAbierto = 0;
        return;
    }
    if (IsKeyPressed(KEY_ENTER) || IsKeyPressed(KEY_KP_ENTER)) {
        int vacio = 1;
        for (int i = 0; i < chatLen; i++)
            if (chat[i] != ' ') { vacio = 0; break; }
        if (!vacio) net_chat(chat);
        chatAbierto = 0;
        return;
    }
    if ((IsKeyPressed(KEY_BACKSPACE) || IsKeyPressedRepeat(KEY_BACKSPACE)) && chatLen > 0) {
        while (chatLen > 0 && ((unsigned char)chat[chatLen - 1] & 0xC0) == 0x80) chatLen--;
        if (chatLen > 0) chatLen--;
        chat[chatLen] = '\0';
    }
    int c;
    while ((c = GetCharPressed()) != 0) {
        if (c < 32) continue;
        int bytes = 0;
        const char *u = CodepointToUTF8(c, &bytes);
        if (chatLen + bytes > MAX_CHAT) continue;
        memcpy(chat + chatLen, u, bytes);
        chatLen += bytes;
        chat[chatLen] = '\0';
    }
}

void hud_actualizar(float dt)
{
    const Jugador *yo = &jugadores[miId];

    /* Cámara: sigue al jugador local con suavizado exponencial */
    cam.offset = (Vector2){ GetScreenWidth() / 2.0f, GetScreenHeight() / 2.0f };
    Vector2 obj = objetivo_camara();
    if (!camLista) {
        cam.target = obj;
        camLista = 1;
    } else {
        float k = 1.0f - expf(-SUAVIZADO_CAMARA * dt);
        cam.target.x += (obj.x - cam.target.x) * k;
        cam.target.y += (obj.y - cam.target.y) * k;
    }

    /* Zoom con la rueda (no sobre el minimapa) */
    float rueda = GetMouseWheelMove();
    if (rueda != 0.0f && !hud_sobre_minimapa(GetMousePosition())) {
        zoomObjetivo *= powf(1.15f, rueda);
        if (zoomObjetivo < ZOOM_MIN) zoomObjetivo = ZOOM_MIN;
        if (zoomObjetivo > ZOOM_MAX) zoomObjetivo = ZOOM_MAX;
    }
    cam.zoom += (zoomObjetivo - cam.zoom) * (1.0f - expf(-SUAVIZADO_ZOOM * dt));

    /* Proximidad: avisos automáticos y objetos interactivos */
    int ix = 0, iy = 0;
    avisoCerca = buscar_cerca(mapa_aviso, yo->x, yo->y, NULL, NULL);
    const char *info = buscar_cerca(mapa_info, yo->x, yo->y, &ix, &iy);
    hayInfoCerca = info != NULL;

    /* El panel de info se cierra al pasar el tiempo o al alejarse */
    if (infoTexto && (GetTime() > infoHasta || abs(yo->x - infoX) > 1 || abs(yo->y - infoY) > 1))
        infoTexto = NULL;

    /* Teclado: chat o tecla E */
    if (chatAbierto) {
        actualizar_chat();
    } else if (IsKeyPressed(KEY_ENTER) || IsKeyPressed(KEY_KP_ENTER)) {
        chatAbierto = 1;
        chatLen = 0;
        chat[0] = '\0';
        while (GetCharPressed() != 0) {}
    } else if (IsKeyPressed(KEY_E) && info) {
        infoTexto = info;
        infoX = ix;
        infoY = iy;
        infoHasta = GetTime() + DURACION_INFO;
    }
}

Camera2D hud_camara(void) { return cam; }

/* ---------------------------------------------------------------- dibujo */

static void dibujar_bocadillo(const char *texto, Vector2 base)
{
    char lineas[MAX_LINEAS][128];
    const int tam = 20, pad = 8, altoLinea = 22;
    int n = partir_lineas(texto, tam, ANCHO_BOCADILLO, lineas, MAX_LINEAS);
    int ancho = 0;
    for (int i = 0; i < n; i++) {
        int w = MeasureText(lineas[i], tam);
        if (w > ancho) ancho = w;
    }
    float w = ancho + 2 * pad, h = n * altoLinea - (altoLinea - tam) + 2 * pad;
    Rectangle r = { base.x - w / 2, base.y - 10 - h, w, h };
    Color borde = { 40, 40, 50, 255 };

    /* Piquito apuntando hacia abajo (al nombre) */
    Vector2 a = { base.x - 8, r.y + h - 1 }, b = { base.x + 8, r.y + h - 1 },
            c = { base.x, base.y - 1 };
    DrawTriangle(a, c, b, borde);
    DrawRectangleRounded((Rectangle){ r.x - 2, r.y - 2, r.width + 4, r.height + 4 }, 0.4f, 8, borde);
    DrawRectangleRounded(r, 0.4f, 8, WHITE);
    DrawTriangle((Vector2){ a.x + 2.5f, a.y - 1 }, (Vector2){ c.x, c.y - 3.5f },
                 (Vector2){ b.x - 2.5f, b.y - 1 }, WHITE);
    for (int i = 0; i < n; i++)
        texto_centrado(lineas[i], (int)base.x, (int)(r.y + pad + i * altoLinea), tam, BLACK);
}

static void dibujar_jugadores(void)
{
    double ahora = GetTime();
    for (int i = 0; i < MAX_JUGADORES; i++) {
        const Jugador *j = &jugadores[i];
        if (!j->activo) continue;
        Vector2 m = casilla_a_mundo(j->px, j->py);
        m.y -= 28.0f;
        Vector2 p = GetWorldToScreen2D(m, cam);

        float anclaY;
        if (i == miId) {
            /* Yo: sin nombre ni flecha; círculo sombreado suave bajo los pies. */
            Vector2 pies = GetWorldToScreen2D(casilla_a_mundo(j->px, j->py), cam);
            DrawEllipse((int)pies.x, (int)pies.y + 2, 22.0f, 11.0f, Fade(BLACK, 0.22f));
            DrawEllipse((int)pies.x, (int)pies.y + 2, 15.0f, 7.5f, Fade(BLACK, 0.30f));
            anclaY = p.y - 42;
        } else {
            const int tam = 20;
            int w = MeasureText(j->nombre, tam);
            Rectangle r = { p.x - w / 2.0f - 6, p.y - tam / 2.0f - 3, w + 12, tam + 6 };
            DrawRectangleRounded(r, 0.5f, 6, Fade(BLACK, 0.55f));
            texto_centrado(j->nombre, (int)p.x, (int)(p.y - tam / 2.0f), tam, RAYWHITE);
            anclaY = r.y - 2;
        }

        if (j->bocadillo[0] && j->bocadilloHasta > ahora)
            dibujar_bocadillo(j->bocadillo, (Vector2){ p.x, anclaY });
    }
}

static Color color_minimapa(char t)
{
    switch (t) {
    case T_PARED:          return (Color){ 55, 58, 68, 255 };
    case T_CRISTAL:
    case T_CRISTAL_ESTE:
    case T_VENTANAS:       return (Color){ 90, 140, 180, 255 };
    case T_CRISTAL_CLARO:  return (Color){ 118, 190, 224, 255 };
    case T_BANCO:
    case T_BANCO_IZQ:
    case T_BANCO_FRENTE:
    case T_ORDENADOR:
    case T_ORDENADOR_IZQ:
    case T_PC_FRENTE:
    case T_VITRINA:        return (Color){ 142, 115, 84, 255 };
    case T_PASILLO:
    case T_APARICION:      return (Color){ 215, 212, 200, 255 };
    case T_AULA:           return (Color){ 190, 145, 95, 255 };
    case T_DESPACHO:       return (Color){ 175, 190, 160, 255 };
    case T_SALA:           return (Color){ 200, 175, 140, 255 };
    case T_SILLA_OFICINA:
    case T_SILLA_DESPACHO: return (Color){ 72, 84, 106, 255 };
    case T_SALA_GRANDE:    return (Color){ 149, 151, 146, 255 };
    case T_SALA_ESTE:      return (Color){ 176, 188, 198, 255 };
    case T_COLUMNA:        return (Color){ 120, 120, 125, 255 };
    case T_ASEOS:          return (Color){ 170, 210, 225, 255 };
    case T_PUERTA:         return (Color){ 130, 90, 50, 255 };
    case T_ENTRADA:        return (Color){ 70, 190, 90, 255 };
    case T_EMERGENCIA:     return (Color){ 40, 200, 80, 255 };
    case T_ESCALERA:
    case T_ESCALERA_DER:   return (Color){ 150, 150, 160, 255 };
    case T_ASCENSOR:       return (Color){ 110, 110, 140, 255 };
    case T_PIZARRA:
    case T_PIZARRA_IZQ:    return (Color){ 40, 90, 60, 255 };
    case T_MESA:
    case T_ESCRITORIO:
    case T_PUPITRE:        return (Color){ 120, 80, 45, 255 };
    case T_EXTINTOR:
    case T_ALARMA:         return (Color){ 220, 40, 40, 255 };
    default:               return BLANK;
    }
}

static void dibujar_minimapa(void)
{
    Rectangle r = rect_minimapa();
    DrawRectangleRec((Rectangle){ r.x - 4, r.y - 18, r.width + 8, r.height + 22 }, Fade(BLACK, 0.6f));
    DrawText("Planta baja", (int)r.x, (int)r.y - 14, 10, RAYWHITE);

    for (int y = 0; y < MAPA_H; y++)
        for (int x = 0; x < MAPA_W; x++) {
            Color c = color_minimapa(mapa_tile(x, y));
            if (c.a) DrawRectangle((int)r.x + x * MINI_CASILLA, (int)r.y + y * MINI_CASILLA,
                                   MINI_CASILLA, MINI_CASILLA, c);
        }
    DrawRectangleLinesEx((Rectangle){ r.x - 4, r.y - 18, r.width + 8, r.height + 22 }, 1, GRAY);

    /* Otros jugadores primero; el local encima */
    for (int i = 0; i < MAX_JUGADORES; i++) {
        const Jugador *j = &jugadores[i];
        if (!j->activo || i == miId) continue;
        DrawCircleV((Vector2){ r.x + (j->px + 0.5f) * MINI_CASILLA, r.y + (j->py + 0.5f) * MINI_CASILLA },
                    2.5f, ORANGE);
    }
    const Jugador *yo = &jugadores[miId];
    Vector2 p = { r.x + (yo->px + 0.5f) * MINI_CASILLA, r.y + (yo->py + 0.5f) * MINI_CASILLA };
    DrawCircleV(p, 4.0f, WHITE);
    DrawCircleV(p, 3.0f, (Color){ 30, 110, 255, 255 });

    /* "Estás aquí" a la derecha del punto, o a la izquierda si no cabe */
    const char *aqui = "Estás aquí";
    int w = MeasureText(aqui, 10);
    int tx = (int)p.x + 7;
    if (tx + w > r.x + r.width) tx = (int)p.x - 7 - w;
    int ty = (int)p.y - 5;
    DrawRectangle(tx - 2, ty - 1, w + 4, 12, Fade(BLACK, 0.7f));
    DrawText(aqui, tx, ty, 10, (Color){ 140, 190, 255, 255 });
}

static void dibujar_panel_info(void)
{
    int sw = GetScreenWidth(), sh = GetScreenHeight();
    const char *zona = mapa_zona(jugadores[miId].x, jugadores[miId].y);
    char casilla[48];
    snprintf(casilla, sizeof casilla, "Casilla: (%d, %d)", jugadores[miId].x, jugadores[miId].y);

    /* Zona y casilla, arriba a la izquierda */
    int tieneZona = zona && zona[0];
    int w = MeasureText(casilla, 20);
    if (tieneZona && MeasureText(zona, 20) > w) w = MeasureText(zona, 20);
    int h = tieneZona ? 58 : 32;
    DrawRectangleRounded((Rectangle){ 10, 10, w + 20, h }, 0.2f, 6, Fade(BLACK, 0.55f));
    int y = 16;
    if (tieneZona) {
        DrawText(zona, 20, y, 20, (Color){ 255, 230, 120, 255 });
        y += 26;
    }
    DrawText(casilla, 20, y, 20, RAYWHITE);

    /* Controles, abajo a la izquierda */
    const char *ctl = "Clic/WASD: andar  E: interactuar  Enter: chat  Rueda: zoom";
    int wc = MeasureText(ctl, 20);
    DrawRectangleRounded((Rectangle){ 10, sh - 40, wc + 20, 30 }, 0.3f, 6, Fade(BLACK, 0.55f));
    DrawText(ctl, 20, sh - 35, 20, (Color){ 220, 220, 220, 255 });

    /* Aviso de proximidad, arriba en el centro */
    if (avisoCerca) {
        char lineas[MAX_LINEAS][128];
        int n = partir_lineas(avisoCerca, 20, 600, lineas, MAX_LINEAS);
        int aw = 0;
        for (int i = 0; i < n; i++)
            if (MeasureText(lineas[i], 20) > aw) aw = MeasureText(lineas[i], 20);
        Rectangle r = { sw / 2.0f - aw / 2.0f - 16, 14, aw + 32, n * 24 + 16 };
        DrawRectangleRounded(r, 0.3f, 6, (Color){ 250, 205, 40, 235 });
        DrawRectangleRoundedLinesEx(r, 0.3f, 6, 2, (Color){ 120, 80, 0, 255 });
        for (int i = 0; i < n; i++)
            texto_centrado(lineas[i], sw / 2, (int)r.y + 8 + i * 24, 20, (Color){ 40, 30, 0, 255 });
    }
}

static void dibujar_info_y_chat(void)
{
    int sw = GetScreenWidth(), sh = GetScreenHeight();
    int base = sh - 52;   /* por encima de los controles */

    if (chatAbierto) {
        int w = sw - 40 < 760 ? sw - 40 : 760;
        Rectangle r = { sw / 2.0f - w / 2.0f, base - 36, w, 36 };
        DrawRectangleRounded(r, 0.3f, 6, Fade(BLACK, 0.75f));
        DrawRectangleRoundedLinesEx(r, 0.3f, 6, 2, (Color){ 120, 170, 255, 255 });
        const char *pre = "Chat:";
        DrawText(pre, (int)r.x + 10, (int)r.y + 8, 20, (Color){ 120, 170, 255, 255 });
        int x0 = (int)r.x + 20 + MeasureText(pre, 20);
        int disponible = (int)(r.x + r.width) - 12 - x0;
        int tw = MeasureText(chat, 20);
        int desplaza = tw + 12 > disponible ? tw + 12 - disponible : 0;
        BeginScissorMode(x0, (int)r.y, disponible, (int)r.height);
        DrawText(chat, x0 - desplaza, (int)r.y + 8, 20, RAYWHITE);
        if (fmod(GetTime(), 1.0) < 0.5)
            DrawRectangle(x0 - desplaza + tw + 3, (int)r.y + 7, 2, 22, RAYWHITE);
        EndScissorMode();
        base = (int)r.y - 8;
    }

    if (infoTexto) {
        char lineas[MAX_LINEAS][128];
        int n = partir_lineas(infoTexto, 20, 640, lineas, MAX_LINEAS);
        int iw = 0;
        for (int i = 0; i < n; i++)
            if (MeasureText(lineas[i], 20) > iw) iw = MeasureText(lineas[i], 20);
        float h = n * 24 + 20;
        Rectangle r = { sw / 2.0f - iw / 2.0f - 20, base - h, iw + 40, h };
        DrawRectangleRounded(r, 0.2f, 6, (Color){ 245, 242, 230, 240 });
        DrawRectangleRoundedLinesEx(r, 0.2f, 6, 2, (Color){ 60, 90, 150, 255 });
        for (int i = 0; i < n; i++)
            texto_centrado(lineas[i], sw / 2, (int)r.y + 10 + i * 24, 20, (Color){ 30, 30, 40, 255 });
    } else if (hayInfoCerca && !chatAbierto) {
        const char *pista = "Pulsa E para interactuar";
        int w = MeasureText(pista, 20);
        Rectangle r = { sw / 2.0f - w / 2.0f - 12, base - 32, w + 24, 32 };
        DrawRectangleRounded(r, 0.4f, 6, Fade(BLACK, 0.6f));
        texto_centrado(pista, sw / 2, (int)r.y + 6, 20, (Color){ 255, 230, 120, 255 });
    }
}

static void dibujar_mensaje(void)
{
    double ahora = GetTime();
    if (!mensaje[0] || ahora > mensajeHasta) return;
    float a = 1.0f;
    if (mensajeHasta - ahora < 0.6) a = (float)((mensajeHasta - ahora) / 0.6);
    if (ahora - mensajeDesde < 0.2) a *= (float)((ahora - mensajeDesde) / 0.2);
    int sw = GetScreenWidth(), sh = GetScreenHeight();

    char lineas[MAX_LINEAS][128];
    int n = partir_lineas(mensaje, 30, sw - 120, lineas, MAX_LINEAS);
    int w = 0;
    for (int i = 0; i < n; i++)
        if (MeasureText(lineas[i], 30) > w) w = MeasureText(lineas[i], 30);
    float h = n * 36 + 28;
    Rectangle r = { sw / 2.0f - w / 2.0f - 30, sh * 0.22f - h / 2, w + 60, h };
    DrawRectangleRounded(r, 0.25f, 8, Fade(BLACK, 0.7f * a));
    DrawRectangleRoundedLinesEx(r, 0.25f, 8, 2, Fade(RAYWHITE, 0.8f * a));
    for (int i = 0; i < n; i++)
        texto_centrado(lineas[i], sw / 2, (int)r.y + 14 + i * 36, 30, Fade(RAYWHITE, a));
}

static void dibujar_carteles(void)
{
    int sw = GetScreenWidth(), sh = GetScreenHeight();
    for (int y = 0; y < MAPA_H; y++) {
        for (int x = 0; x < MAPA_W; x++) {
            const char *texto = mapa_cartel(x, y);
            if (!texto) continue;

            float cx = (float)x;
            char tile = mapa_tile(x, y);
            if (tile == T_PUERTA && mapa_tile(x + 1, y) == T_PUERTA && !mapa_cartel(x + 1, y))
                cx += 0.5f;

            Vector2 m = casilla_a_mundo(cx, (float)y);
            if (tile == T_ENTRADA) m.y += 4.0f;
            else m.y -= 20.0f;
            Vector2 p = GetWorldToScreen2D(m, cam);

            int salida = !strncmp(texto, "SALIDA", 6);
            const int tam = 10;
            int w = MeasureText(texto, tam);
            float alto = tam + 8.0f, ancho = w + 12.0f;
            float dx = (tile == T_EMERGENCIA) ? -ancho * 0.35f : 0.0f;
            Rectangle r = { roundf(p.x + dx - ancho / 2.0f), roundf(p.y - alto / 2.0f), ancho, alto };
            if (r.x + r.width < 0 || r.x > sw || r.y + r.height < 0 || r.y > sh) continue;

            Color fondo = salida ? (Color){ 0, 138, 72, 255 } : (Color){ 246, 242, 230, 245 };
            Color borde = salida ? RAYWHITE : (Color){ 60, 64, 72, 255 };
            Color letra = salida ? RAYWHITE : (Color){ 40, 44, 52, 255 };

            DrawRectangleRec((Rectangle){ r.x + 2, r.y + 2, r.width, r.height }, Fade(BLACK, 0.30f));
            DrawRectangleRec(r, fondo);
            DrawRectangleLinesEx((Rectangle){ r.x + 1, r.y + 1, r.width - 2, r.height - 2 }, 1, borde);
            if (salida) DrawRectangleLinesEx(r, 1, (Color){ 0, 90, 46, 255 });
            else DrawRectangleLinesEx(r, 1, Fade(borde, 0.4f));
            DrawText(texto, (int)(r.x + 6), (int)(r.y + 4), tam, letra);
        }
    }
}

void hud_dibujar(void)
{
    dibujar_carteles();
    dibujar_jugadores();
    dibujar_panel_info();
    dibujar_minimapa();
    dibujar_info_y_chat();
    dibujar_mensaje();
}

void hud_mensaje(const char *texto, float segundos)
{
    snprintf(mensaje, sizeof mensaje, "%s", texto);
    mensajeDesde = GetTime();
    mensajeHasta = mensajeDesde + segundos;
}

int hud_chat_abierto(void) { return chatAbierto; }
