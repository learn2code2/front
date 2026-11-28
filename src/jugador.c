/* jugador.c - avatar cenital 2D, movimiento y pathfinding.
   Recuerda: x/y solo cambian a través de mover_a -> net_mover. px/py se interpolan hacia
   x/y para todos los jugadores (local y remotos); el jugador local, además, decide la
   siguiente casilla (cola del clic o tecla mantenida) cada vez que llega a la actual. */
#include <math.h>
#include <stdlib.h>
#include "raylib.h"
#include "jugador.h"
#include "pixel.h"
#include "render.h"
#include "mapa.h"
#include "hud.h"
#include "net.h"

#define VELOCIDAD 4.0f        /* casillas por segundo */
#define SALTO_MAX 3.0f        /* más lejos que esto, px/py saltan directamente a x/y */
#define RITMO_PASO 12.0f      /* radianes de fase por segundo andando */

/* Camino pendiente del jugador local (sin incluir la casilla hacia la que ya anda) */
static int camino[MAX_CAMINO][2];
static int caminoLen = 0, caminoIdx = 0;

/* ---------------------------------------------------------------- pathfinding */

static const int DX[4] = { 1, 0, -1, 0 };
static const int DY[4] = { 0, 1, 0, -1 };

static int es_salida(int x, int y)
{
    char t = mapa_tile(x, y);
    return t == T_ENTRADA || t == T_EMERGENCIA;
}

/* BFS desde (x0, y0). Las salidas ('E', 'X') solo se pisan si son el destino, para que
   un camino no saque al jugador del edificio de rebote. */
static void bfs(int x0, int y0, int x1, int y1, int *previo, int *dist)
{
    static int cola[MAPA_W * MAPA_H];
    int ini = 0, fin = 0;
    for (int i = 0; i < MAPA_W * MAPA_H; i++) { previo[i] = -1; dist[i] = -1; }
    if (x0 < 0 || y0 < 0 || x0 >= MAPA_W || y0 >= MAPA_H) return;
    int o = y0 * MAPA_W + x0;
    previo[o] = o;
    dist[o] = 0;
    cola[fin++] = o;
    while (ini < fin) {
        int c = cola[ini++], cx = c % MAPA_W, cy = c / MAPA_W;
        if (cx == x1 && cy == y1) continue;
        if (c != o && es_salida(cx, cy)) continue;   /* no se atraviesan salidas */
        for (int d = 0; d < 4; d++) {
            int nx = cx + DX[d], ny = cy + DY[d];
            if (!mapa_transitable(nx, ny)) continue;
            int n = ny * MAPA_W + nx;
            if (previo[n] >= 0) continue;
            previo[n] = c;
            dist[n] = dist[c] + 1;
            cola[fin++] = n;
        }
    }
}

/* Reconstruye el camino hasta 'destino' (sin el origen). */
static int reconstruir(const int *previo, const int *dist, int destino, int out[][2], int max)
{
    int len = dist[destino];
    if (len <= 0 || len > max) return 0;
    for (int c = destino, i = len - 1; i >= 0; c = previo[c], i--) {
        out[i][0] = c % MAPA_W;
        out[i][1] = c / MAPA_W;
    }
    return len;
}

int jugador_buscar_camino(int x0, int y0, int x1, int y1, int out[][2], int max)
{
    static int previo[MAPA_W * MAPA_H], dist[MAPA_W * MAPA_H];
    if (!mapa_transitable(x1, y1) || (x0 == x1 && y0 == y1)) return 0;
    bfs(x0, y0, x1, y1, previo, dist);
    return reconstruir(previo, dist, y1 * MAPA_W + x1, out, max);
}

int jugador_ir_a(int x, int y)
{
    static int previo[MAPA_W * MAPA_H], dist[MAPA_W * MAPA_H];
    Jugador *j = &jugadores[miId];
    bfs(j->x, j->y, x, y, previo, dist);

    int mejor = -1;
    float mejorD = 0;
    for (int c = 0; c < MAPA_W * MAPA_H; c++) {
        if (dist[c] < 0) continue;
        int cx = c % MAPA_W, cy = c / MAPA_W;
        if (es_salida(cx, cy) && (cx != x || cy != y)) continue;
        float d = (float)((cx - x) * (cx - x) + (cy - y) * (cy - y)) + dist[c] * 0.001f;
        if (mejor < 0 || d < mejorD) { mejor = c; mejorD = d; }
    }
    caminoLen = caminoIdx = 0;
    if (mejor < 0) return 0;
    if (dist[mejor] == 0) return 1;
    caminoLen = reconstruir(previo, dist, mejor, camino, MAX_CAMINO);
    return caminoLen > 0;
}

int jugador_camino_actual(int out[][2], int max)
{
    const Jugador *j = &jugadores[miId];
    int n = 0;
    if ((fabsf(j->px - j->x) > 0.001f || fabsf(j->py - j->y) > 0.001f) && n < max) {
        out[n][0] = j->x;
        out[n][1] = j->y;
        n++;
    }
    for (int i = caminoIdx; i < caminoLen && n < max; i++, n++) {
        out[n][0] = camino[i][0];
        out[n][1] = camino[i][1];
    }
    return n;
}

/* ---------------------------------------------------------------- movimiento */

void jugador_init(void)
{
    caminoLen = caminoIdx = 0;
}

void mover_a(int x, int y) { net_mover(x, y); }

static int dir_de(float dx, float dy)
{
    if (fabsf(dx) >= fabsf(dy)) return dx >= 0 ? 0 : 2;
    return dy >= 0 ? 1 : 3;
}

static float avanzar(Jugador *j, float paso)
{
    float dx = j->x - j->px, dy = j->y - j->py;
    float d = sqrtf(dx * dx + dy * dy);
    if (d > SALTO_MAX) d = 0;
    if (d <= paso) {
        j->px = (float)j->x;
        j->py = (float)j->y;
        return paso - d;
    }
    j->dir = dir_de(dx, dy);
    j->px += dx / d * paso;
    j->py += dy / d * paso;
    return -1;
}

/* Dirección de las teclas mantenidas (W/↑ = -y, S/↓ = +y, A/← = -x, D/→ = +x). */
static int tecla_dir(int *dx, int *dy)
{
    *dx = *dy = 0;
    if (IsKeyDown(KEY_W) || IsKeyDown(KEY_UP)) *dy = -1;
    else if (IsKeyDown(KEY_S) || IsKeyDown(KEY_DOWN)) *dy = 1;
    else if (IsKeyDown(KEY_A) || IsKeyDown(KEY_LEFT)) *dx = -1;
    else if (IsKeyDown(KEY_D) || IsKeyDown(KEY_RIGHT)) *dx = 1;
    return *dx || *dy;
}

static int tecla_pulsada(void)
{
    static const int teclas[] = { KEY_W, KEY_A, KEY_S, KEY_D,
                                  KEY_UP, KEY_DOWN, KEY_LEFT, KEY_RIGHT };
    for (unsigned i = 0; i < sizeof teclas / sizeof teclas[0]; i++)
        if (IsKeyPressed(teclas[i])) return 1;
    return 0;
}

static void actualizar_local(Jugador *j, float dt)
{
    int kx = 0, ky = 0, teclas = 0;
    if (!hud_chat_abierto()) {
        if (IsMouseButtonPressed(MOUSE_BUTTON_LEFT) && !hud_sobre_minimapa(GetMousePosition())) {
            Vector2 m = GetScreenToWorld2D(GetMousePosition(), hud_camara());
            Vector2 c = mundo_a_casilla(m);
            jugador_ir_a((int)floorf(c.x + 0.5f), (int)floorf(c.y + 0.5f));
        }
        if (tecla_pulsada()) caminoLen = caminoIdx = 0;   /* la tecla cancela el clic */
        teclas = tecla_dir(&kx, &ky);
    }

    float resto = VELOCIDAD * dt;
    for (int vueltas = 0; vueltas < 4; vueltas++) {
        resto = avanzar(j, resto);
        if (resto < 0) break;

        /* Ha llegado a (x, y) */
        if (es_salida(j->x, j->y)) {
            int ax, ay;
            hud_mensaje("Has salido del edificio", 3);
            caminoLen = caminoIdx = 0;
            mapa_aparicion(&ax, &ay);
            mover_a(ax, ay);
            j->px = (float)j->x;
            j->py = (float)j->y;
            j->dir = 1;
            break;
        }

        int nx, ny;
        if (teclas) {
            nx = j->x + kx;
            ny = j->y + ky;
            j->dir = dir_de((float)kx, (float)ky);
        } else if (caminoIdx < caminoLen) {
            nx = camino[caminoIdx][0];
            ny = camino[caminoIdx][1];
            caminoIdx++;
        } else break;

        if (!mapa_transitable(nx, ny) || abs(nx - j->x) + abs(ny - j->y) != 1) {
            caminoLen = caminoIdx = 0;
            break;
        }
        j->dir = dir_de((float)(nx - j->x), (float)(ny - j->y));
        mover_a(nx, ny);
    }
}

void jugador_actualizar(float dt)
{
    for (int i = 0; i < MAX_JUGADORES; i++) {
        Jugador *j = &jugadores[i];
        if (!j->activo) continue;
        float ox = j->px, oy = j->py;
        if (i == miId) actualizar_local(j, dt);
        else avanzar(j, VELOCIDAD * dt);

        float mx = j->px - ox, my = j->py - oy;
        if (mx * mx + my * my > 1e-8f && mx * mx + my * my < 1.0f) {
            j->fase = fmodf(j->fase + RITMO_PASO * dt, 2 * PI);
            if (j->fase == 0) j->fase = 0.001f;
        } else {
            j->fase = 0;
        }
    }
}

/* ---------------------------------------------------------------- dibujo 2D cenital */

static const Color CAMISETAS[] = {
    { 220, 60, 60, 255 },  { 50, 120, 220, 255 }, { 60, 170, 90, 255 },
    { 240, 170, 40, 255 }, { 150, 80, 200, 255 }, { 30, 170, 180, 255 },
    { 230, 100, 160, 255 }, { 120, 120, 130, 255 },
};
static const Color PELOS[] = {
    { 60, 40, 25, 255 }, { 25, 20, 20, 255 }, { 170, 110, 50, 255 }, { 220, 190, 110, 255 },
};
static const Color PIELES[] = {
    { 245, 205, 170, 255 }, { 225, 175, 130, 255 }, { 180, 125, 85, 255 }, { 120, 80, 55, 255 },
};

static Color oscurecer(Color c, float f)
{
    return (Color){ (unsigned char)(c.r * f), (unsigned char)(c.g * f),
                    (unsigned char)(c.b * f), c.a };
}

void jugador_dibujar_camino(const Jugador *j)
{
    static int c[MAX_CAMINO][2];
    int n = jugador_camino_actual(c, MAX_CAMINO);
    if (n == 0) return;

    Color amarillo = { 255, 220, 40, 230 };
    Color rojo = { 255, 65, 45, 255 };
    Vector2 prev = casilla_a_mundo(j->px, j->py);
    for (int i = 0; i < n; i++) {
        Vector2 p = casilla_a_mundo((float)c[i][0], (float)c[i][1]);
        DrawLineEx(prev, p, 3.0f, amarillo);
        if (i < n - 1) DrawCircleV(p, 4.5f, amarillo);
        prev = p;
    }

    Vector2 d = casilla_a_mundo((float)c[n - 1][0], (float)c[n - 1][1]);
    float r = TILE_SIZE * 0.34f;
    DrawRectangleLinesEx((Rectangle){ d.x - r, d.y - r, r * 2, r * 2 }, 2.0f, rojo);
    DrawCircleV(d, 5.0f, Fade(rojo, 0.85f));
}

void jugador_dibujar(const Jugador *j)
{
    Vector2 p = casilla_a_mundo(j->px, j->py);
    int id = j->id < 0 ? -j->id : j->id;
    if (pixel_ok()) {
        /* Pixel-art 16x32 escalado x2.5 (40x80): pies en p, cabeza 2 casillas arriba.
           Hoja 112x96: filas down/up/right x 7 frames. Frente dir 0=E,1=S,2=O,3=N. */
        Texture2D hoja = pixel_char(id);
        int fila = (j->dir == 3) ? 1 : (j->dir == 0 || j->dir == 2) ? 2 : 0;
        int flip = (j->dir == 2);
        /* walk = [0,1,2,1]; quieto = frame 1 (postura neutra). */
        int f = 1;
        if (j->fase != 0) {
            float c = fmodf(j->fase / (2 * PI), 1.0f);
            if (c < 0) c += 1.0f;
            static const int seq[4] = { 0, 1, 2, 1 };
            f = seq[(int)(c * 4.0f) & 3];
        }
        float fx = 16.0f * f, fy = 32.0f * fila;
        Rectangle src = { fx, fy, flip ? -16.0f : 16.0f, 32.0f };
        if (flip) src.x += 16.0f;
        DrawCircleV((Vector2){ p.x + 2.0f, p.y + 3.0f }, 14.5f, Fade(BLACK, 0.28f));
        DrawTexturePro(hoja, src, (Rectangle){ p.x - 20, p.y - 64, 40, 80 },
                       (Vector2){ 0, 0 }, 0.0f, WHITE);
        return;
    }
    Color camiseta = CAMISETAS[id % 8];
    Color camisetaOsc = oscurecer(camiseta, 0.78f);
    Color pelo = PELOS[(id / 2) % 4];
    Color piel = PIELES[(id / 3) % 4];
    Color zapato = { 34, 38, 48, 255 };
    Color ojo = { 26, 28, 36, 255 };

    /* Vector unitario hacia donde mira (fx, fy) y perpendicular derecha (rx, ry) */
    float fx = (float)DX[j->dir & 3];
    float fy = (float)DY[j->dir & 3];
    float rx = -fy;
    float ry = fx;

    float s = j->fase != 0 ? sinf(j->fase) : 0.0f;
    float sway = j->fase != 0 ? cosf(j->fase) * 0.8f : 0.0f;

    /* Sombra en el suelo */
    DrawCircleV((Vector2){ p.x + 2.0f, p.y + 3.0f }, 14.5f, Fade(BLACK, 0.28f));

    /* Pies animados al andar */
    if (j->fase != 0) {
        Vector2 pieIzq = { p.x - rx * 5.2f + fx * (s * 7.0f),
                           p.y - ry * 5.2f + fy * (s * 7.0f) };
        Vector2 pieDer = { p.x + rx * 5.2f - fx * (s * 7.0f),
                           p.y + ry * 5.2f - fy * (s * 7.0f) };
        DrawCircleV(pieIzq, 4.2f, zapato);
        DrawCircleV(pieDer, 4.2f, zapato);
    }

    /* Brazos y manos */
    Vector2 brazoIzq = { p.x - rx * 11.8f + fx * (-s * 4.8f + 1.5f),
                         p.y - ry * 11.8f + fy * (-s * 4.8f + 1.5f) };
    Vector2 brazoDer = { p.x + rx * 11.8f + fx * ( s * 4.8f + 1.5f),
                         p.y + ry * 11.8f + fy * ( s * 4.8f + 1.5f) };
    DrawCircleV(brazoIzq, 4.4f, camisetaOsc);
    DrawCircleV(brazoDer, 4.4f, camisetaOsc);
    DrawCircleV((Vector2){ brazoIzq.x + fx * 2.4f, brazoIzq.y + fy * 2.4f }, 3.1f, piel);
    DrawCircleV((Vector2){ brazoDer.x + fx * 2.4f, brazoDer.y + fy * 2.4f }, 3.1f, piel);

    /* Hombros / torso vistos desde arriba */
    Vector2 hIzq = { p.x - rx * 7.2f + rx * sway, p.y - ry * 7.2f + ry * sway };
    Vector2 hDer = { p.x + rx * 7.2f + rx * sway, p.y + ry * 7.2f + ry * sway };
    DrawCircleV(hIzq, 7.6f, camisetaOsc);
    DrawCircleV(hDer, 7.6f, camisetaOsc);
    DrawLineEx(hIzq, hDer, 15.2f, camisetaOsc);
    DrawCircleV(hIzq, 6.4f, camiseta);
    DrawCircleV(hDer, 6.4f, camiseta);
    DrawLineEx(hIzq, hDer, 12.8f, camiseta);

    /* Cabeza cenital */
    Vector2 h = { p.x + rx * sway * 0.5f, p.y + ry * sway * 0.5f };
    DrawCircleV(h, 9.8f, Fade(BLACK, 0.35f));
    DrawCircleV((Vector2){ h.x + fx * 1.3f, h.y + fy * 1.3f }, 8.9f, piel);

    /* Ojos en el borde frontal para que la orientación sea inequívoca */
    Vector2 ojoIzq = { h.x + fx * 6.4f - rx * 3.0f, h.y + fy * 6.4f - ry * 3.0f };
    Vector2 ojoDer = { h.x + fx * 6.4f + rx * 3.0f, h.y + fy * 6.4f + ry * 3.0f };
    DrawCircleV(ojoIzq, 1.35f, ojo);
    DrawCircleV(ojoDer, 1.35f, ojo);

    /* Pelo (cubre la coronilla y la parte trasera de la cabeza) */
    DrawCircleV((Vector2){ h.x - fx * 1.9f, h.y - fy * 1.9f }, 8.6f, pelo);
    DrawCircleV((Vector2){ h.x - fx * 0.3f, h.y - fy * 0.3f }, 7.2f, pelo);
    /* Pequeño brillo en el pelo */
    DrawCircleV((Vector2){ h.x - fx * 2.2f - rx * 2.4f, h.y - fy * 2.2f - ry * 2.4f },
                2.0f, Fade(WHITE, 0.14f));
}
