/* render.c - render cenital 2D ortogonal del campus EPS con primitivas de raylib.
   Cada casilla (x, y) ocupa el cuadrado [(x-0.5)*S, (x+0.5)*S] x [(y-0.5)*S, (y+0.5)*S]
   con S = TILE_SIZE.
   Orden de pintado:
     1. Suelo (con texturas por zona, luz de ventanas y sombras al pie de paredes)
     2. Depuración (--debug: transitabilidad y camino)
     3. Mobiliario, escaleras, ascensores, columnas y seguridad
     4. Paredes, ventanas, mamparas de cristal, puertas y pizarras
     5. Jugadores activos (los carteles se dibujan en pantalla en hud.c) */
#include <math.h>
#include "render.h"
#include "comun.h"
#include "mapa.h"
#include "jugador.h"
#include "pixel.h"

#define S ((float)TILE_SIZE)

/* Paleta clara del campus EPS: luminosa, bordes suaves, nada soviético. */
static const Color COL_PASILLO    = { 235, 233, 227, 255 };
static const Color COL_PASILLO2   = { 229, 227, 221, 255 };
static const Color COL_MADERA     = { 227, 200, 158, 255 };
static const Color COL_BALDOSA1   = { 233, 235, 239, 255 };
static const Color COL_BALDOSA2   = { 227, 230, 235, 255 };
static const Color COL_SALA_ESTE1 = { 212, 221, 231, 255 };
static const Color COL_SALA_ESTE2 = { 206, 216, 227, 255 };
static const Color COL_SALA       = { 170, 190, 212, 255 };
static const Color COL_DESPACHO   = { 233, 217, 189, 255 };
static const Color COL_ASEOS      = { 206, 229, 239, 255 };
static const Color COL_UMBRAL     = { 203, 196, 185, 255 };
static const Color COL_PARED      = { 249, 247, 243, 255 };
static const Color COL_REMATE     = { 224, 220, 212, 255 };
static const Color COL_BORDE_PAR  = { 162, 160, 154, 255 };
static const Color COL_CRISTAL    = { 148, 208, 236, 255 };
static const Color COL_COBRE      = { 166,  99,  68, 255 };
static const Color COL_PERFIL     = { 122, 132, 140, 255 };
static const Color COL_COLUMNA    = { 233, 233, 237, 255 };
static const Color COL_MARCO      = { 172, 134,  94, 255 };
static const Color COL_METAL      = { 192, 197, 204, 255 };
static const Color COL_PELDANO    = { 203, 208, 211, 255 };
static const Color COL_VERDE_PIZ  = {  44,  95,  66, 255 };
static const Color COL_ALUMINIO   = { 196, 198, 202, 255 };
static const Color COL_MESA       = { 152, 114,  80, 255 };
static const Color COL_TABLERO    = { 234, 216, 180, 255 };
static const Color COL_SILLA      = {  86, 150, 208, 255 };
static const Color COL_PATA       = {  76,  80,  86, 255 };
static const Color COL_ROJO       = { 204,  34,  38, 255 };
static const Color COL_SENAL      = {   0, 138,  72, 255 };

/* ---------- utilidades geométricas en coordenadas de casilla ---------- */

static Color tinte(Color c, float f)
{
    int r = (int)(c.r * f); if (r > 255) r = 255;
    int g = (int)(c.g * f); if (g > 255) g = 255;
    int b = (int)(c.b * f); if (b > 255) b = 255;
    return (Color){ (unsigned char)r, (unsigned char)g, (unsigned char)b, c.a };
}

static Vector2 W(float x, float y) { return (Vector2){ x * S, y * S }; }

static Rectangle R(float x0, float y0, float x1, float y1)
{
    return (Rectangle){ x0 * S, y0 * S, (x1 - x0) * S, (y1 - y0) * S };
}

static void rect(float x0, float y0, float x1, float y1, Color col)
{
    DrawRectangleRec(R(x0, y0, x1, y1), col);
}

static void rect_red(float x0, float y0, float x1, float y1, float radio, Color col)
{
    DrawRectangleRounded(R(x0, y0, x1, y1), radio, 6, col);
}

static void rect_borde(float x0, float y0, float x1, float y1, float grosor, Color col)
{
    DrawRectangleLinesEx(R(x0, y0, x1, y1), grosor, col);
}

static void linea(float x0, float y0, float x1, float y1, float grosor, Color col)
{
    DrawLineEx(W(x0, y0), W(x1, y1), grosor, col);
}

/* ---------- clasificación de casillas ---------- */

static int es_muro(char t)
{
    return t == T_PARED || t == T_VENTANAS || t == T_PIZARRA_IZQ;
}

static int es_cristal(char t)
{
    return t == T_CRISTAL || t == T_CRISTAL_CLARO || t == T_CRISTAL_ESTE;
}

static int es_umbral(char t)
{
    return t == T_PUERTA || t == T_ENTRADA || t == T_EMERGENCIA;
}

static int es_suelo(char t)
{
    return t == T_PASILLO || t == T_APARICION || t == T_AULA || t == T_DESPACHO ||
           t == T_SALA || t == T_SALA_GRANDE || t == T_SALA_ESTE || t == T_ASEOS;
}

static int conecta_cristal_claro(char t)
{
    return t == T_CRISTAL_CLARO || t == T_CRISTAL || t == T_PARED ||
           t == T_VENTANAS || t == T_PIZARRA_IZQ || t == T_PUERTA ||
           t == T_ENTRADA || t == T_EMERGENCIA;
}

static int conecta_cristal_este(int x, int y)
{
    char t = mapa_tile(x, y);
    return t == T_CRISTAL_ESTE || t == T_PARED || t == T_VENTANAS ||
           t == T_PUERTA || t == T_CRISTAL;
}

/* Tipo de suelo bajo cada casilla (0 = exterior / muro macizo). */
static char suelo[MAPA_H][MAPA_W];

static char calcular_suelo(int x, int y)
{
    static const int d[4][2] = { { 0, 1 }, { 1, 0 }, { 0, -1 }, { -1, 0 } };
    char t = mapa_tile(x, y);
    if (t == T_APARICION) return T_PASILLO;
    if (t == T_SILLA_OFICINA) return T_SALA;
    if (t == T_CRISTAL_CLARO || t == T_CRISTAL || t == T_CRISTAL_ESTE) return t;
    if (es_suelo(t) || es_umbral(t)) return t;
    if (t == T_EXTERIOR || es_muro(t) || t == T_ESCALERA || t == T_ESCALERA_DER) return 0;
    for (int i = 0; i < 4; i++) {
        char v = mapa_tile(x + d[i][0], y + d[i][1]);
        if (v == T_APARICION) v = T_PASILLO;
        if (es_suelo(v) && v != T_PASILLO) return v;
    }
    return T_PASILLO;
}

/* ---------- suelo ---------- */

static Color color_suelo(char t, int x, int y)
{
    switch (t) {
    case T_AULA:        return COL_MADERA;
    case T_SALA_GRANDE: return ((x + y) & 1) ? COL_BALDOSA2 : COL_BALDOSA1;
    case T_SALA_ESTE:   return ((x + y) & 1) ? COL_SALA_ESTE2 : COL_SALA_ESTE1;
    case T_SALA:        return COL_SALA;
    case T_DESPACHO:    return COL_DESPACHO;
    case T_ASEOS:       return COL_ASEOS;
    case T_PASILLO:     return ((x + y) & 1) ? COL_PASILLO2 : COL_PASILLO;
    default:            return COL_UMBRAL;
    }
}

static char suelo_vecino(int x, int y)
{
    if (x < 0 || y < 0 || x >= MAPA_W || y >= MAPA_H) return 0;
    char s = suelo[y][x];
    if (!s || es_cristal(s) || es_umbral(s)) return 0;
    return s;
}

static char cuadrante_suelo(int x, int y, int qx, int qy)
{
    char s = suelo_vecino(x + qx, y);
    if (s) return s;
    s = suelo_vecino(x, y + qy);
    if (s) return s;
    s = suelo_vecino(x + qx, y + qy);
    return s ? s : T_PASILLO;
}

static void dibujar_suelo(int x, int y)
{
    char t = suelo[y][x];
    if (!t) return;
    float x0 = x - 0.5f, y0 = y - 0.5f, x1 = x + 0.5f, y1 = y + 0.5f;
    char tile = mapa_tile(x, y);

    int puerta_cristal = tile == T_PUERTA && (
        es_cristal(mapa_tile(x - 1, y)) || es_cristal(mapa_tile(x + 1, y)) ||
        es_cristal(mapa_tile(x, y - 1)) || es_cristal(mapa_tile(x, y + 1)));

    if (es_cristal(tile) || puerta_cristal) {
        int h = es_cristal(mapa_tile(x - 1, y)) || es_cristal(mapa_tile(x + 1, y));
        int v = es_cristal(mapa_tile(x, y - 1)) || es_cristal(mapa_tile(x, y + 1));
        if (tile == T_CRISTAL) { h = 1; v = 0; }
        if (h && !v) {
            char sn = suelo_vecino(x, y - 1);
            char ss = suelo_vecino(x, y + 1);
            rect(x0, y0, x1, (float)y, color_suelo(sn ? sn : T_PASILLO, x, y));
            rect(x0, (float)y, x1, y1, color_suelo(ss ? ss : T_PASILLO, x, y));
        } else if (v && !h) {
            char sw = suelo_vecino(x - 1, y);
            char se = suelo_vecino(x + 1, y);
            rect(x0, y0, (float)x, y1, color_suelo(sw ? sw : T_PASILLO, x, y));
            rect((float)x, y0, x1, y1, color_suelo(se ? se : T_PASILLO, x, y));
        } else {
            rect(x0, y0, (float)x, (float)y, color_suelo(cuadrante_suelo(x, y, -1, -1), x, y));
            rect((float)x, y0, x1, (float)y, color_suelo(cuadrante_suelo(x, y,  1, -1), x, y));
            rect(x0, (float)y, (float)x, y1, color_suelo(cuadrante_suelo(x, y, -1,  1), x, y));
            rect((float)x, (float)y, x1, y1, color_suelo(cuadrante_suelo(x, y,  1,  1), x, y));
        }
        Color borde = Fade(BLACK, 0.08f);
        linea(x0, y0, x1, y0, 1.0f, borde);
        linea(x0, y0, x0, y1, 1.0f, borde);
        return;
    }

    Color base = color_suelo(t, x, y);
    rect(x0, y0, x1, y1, base);
    if (pixel_ok()) {
        /* Pixel-art propio y sutil: el color de zona manda y el grano aclara. */
        int n = pixel_floor_count();
        int variant = 0;
        switch (t) {
        case T_AULA: variant = 1 % n; break;
        case T_DESPACHO: variant = 2 % n; break;
        case T_SALA: variant = 3 % n; break;
        case T_SALA_GRANDE: variant = 4 % n; break;
        case T_SALA_ESTE: variant = 5 % n; break;
        case T_ASEOS: variant = 6 % n; break;
        default: variant = 0; break;
        }
        Texture2D f = pixel_floor(variant);
        DrawTexturePro(f, (Rectangle){ 0, 0, 16, 16 }, R(x0, y0, x1, y1),
                       (Vector2){ 0, 0 }, 0.0f, Fade(WHITE, 0.30f));
    }

    /* Grano procedural solo sin texturas (el PNG ya trae grano). */
    if (!pixel_ok()) {
        Color veta = Fade(BLACK, 0.13f);
        if (t == T_AULA) {
            for (int k = 1; k < 4; k++)
                linea(x0, y0 + k * 0.25f, x1, y0 + k * 0.25f, 1.0f, veta);
            float j = (y & 1) ? 0.30f : 0.70f;
            linea(x0 + j, y0, x0 + j, y0 + 0.25f, 1.0f, veta);
            linea(x0 + 1.0f - j, y0 + 0.50f, x0 + 1.0f - j, y0 + 0.75f, 1.0f, veta);
        } else if (t == T_DESPACHO) {
            for (int k = 1; k < 3; k++)
                linea(x0 + k / 3.0f, y0, x0 + k / 3.0f, y1, 1.0f, veta);
        } else if (t == T_SALA) {
            Color junta = Fade(WHITE, 0.08f);
            linea(x0 + 0.5f, y0, x0 + 0.5f, y1, 1.0f, junta);
            linea(x0, y0 + 0.5f, x1, y0 + 0.5f, 1.0f, junta);
        } else if (t == T_ASEOS) {
            Color junta = Fade(WHITE, 0.52f);
            linea(x0 + 0.5f, y0, x0 + 0.5f, y1, 1.0f, junta);
            linea(x0, y0 + 0.5f, x1, y0 + 0.5f, 1.0f, junta);
        } else if (es_umbral(t)) {
            rect(x0 + 0.10f, y0 + 0.10f, x1 - 0.10f, y1 - 0.10f, Fade(BLACK, 0.12f));
            rect_borde(x0 + 0.10f, y0 + 0.10f, x1 - 0.10f, y1 - 0.10f, 1.0f, Fade(WHITE, 0.16f));
        }
    }

    /* Felpudo de entrada en el vestíbulo */
    if (t == T_PASILLO && x == 5 && y == 1) {
        rect(x0 + 0.06f, y0 + 0.04f, x1 - 0.06f, y0 + 0.50f, (Color){ 54, 53, 51, 255 });
        rect_borde(x0 + 0.06f, y0 + 0.04f, x1 - 0.06f, y0 + 0.50f, 1.0f,
                   (Color){ 88, 86, 82, 255 });
        for (int i = 1; i <= 3; i++)
            linea(x0 + 0.12f, y0 + 0.04f + i * 0.11f, x1 - 0.12f, y0 + 0.04f + i * 0.11f,
                  1.0f, Fade(WHITE, 0.08f));
    }

    /* Luz natural proyectada desde las ventanas norte y sur */
    if (mapa_tile(x, y - 1) == T_VENTANAS) {
        rect(x0 + 0.08f, y0, x1 - 0.08f, y1 - 0.15f, Fade((Color){ 214, 238, 250, 255 }, 0.24f));
    }
    if (mapa_tile(x, y + 1) == T_VENTANAS) {
        rect(x0 + 0.08f, y0 + 0.22f, x1 - 0.08f, y1, Fade((Color){ 214, 238, 250, 255 }, 0.20f));
    }

    /* Oclusión ambiental al pie de muros macizos (suave: estética limpia) */
    Color sombra = Fade(BLACK, 0.12f);
    if (es_muro(mapa_tile(x, y - 1))) rect(x0, y0, x1, y0 + 0.16f, sombra);
    if (es_muro(mapa_tile(x - 1, y))) rect(x0, y0, x0 + 0.16f, y1, sombra);
    Color sombraSuave = Fade(BLACK, 0.06f);
    if (es_muro(mapa_tile(x, y + 1))) rect(x0, y1 - 0.10f, x1, y1, sombraSuave);
    if (es_muro(mapa_tile(x + 1, y))) rect(x1 - 0.10f, y0, x1, y1, sombraSuave);

    /* Junta fina entre baldosas (solo sin texturas; el PNG ya trae rejilla) */
    if (!pixel_ok()) {
        Color borde = Fade(BLACK, 0.08f);
        linea(x0, y0, x1, y0, 1.0f, borde);
        linea(x0, y0, x0, y1, 1.0f, borde);
    }
}

static void dibujar_debug(int x, int y)
{
    char t = mapa_tile(x, y);
    if (t == T_EXTERIOR) return;
    Color c = mapa_transitable(x, y) ? Fade((Color){ 40, 220, 80, 255 }, 0.30f)
                                     : Fade((Color){ 230, 40, 40, 255 }, 0.16f);
    rect(x - 0.5f, y - 0.5f, x + 0.5f, y + 0.5f, c);
}

/* ---------- paredes, ventanas y pizarras de pared ---------- */

static void pared(int x, int y, char t)
{
    float x0 = x - 0.5f, y0 = y - 0.5f, x1 = x + 0.5f, y1 = y + 0.5f;
    int n = es_muro(mapa_tile(x, y - 1));
    int s = es_muro(mapa_tile(x, y + 1));
    int w = es_muro(mapa_tile(x - 1, y));
    int e = es_muro(mapa_tile(x + 1, y));
    int atrio = y == 0 && x >= 1 && x <= 8;

    /* Base de muro y remate interior claro */
    Color base = atrio && t == T_VENTANAS ? COL_COBRE : COL_REMATE;
    rect(x0, y0, x1, y1, base);
    float inset = 0.12f;
    rect(x0 + (w ? 0 : inset), y0 + (n ? 0 : inset),
         x1 - (e ? 0 : inset), y1 - (s ? 0 : inset),
         atrio && t == T_VENTANAS ? tinte(COL_COBRE, 1.12f) : COL_PARED);

    /* Listones de cobre característicos del vestíbulo norte */
    if (atrio && t == T_PARED) {
        rect(x0, y1 - 0.24f, x1, y1, tinte(COL_PATA, 0.72f));
        for (int i = 0; i < 6; i++) {
            float xa = x0 + 0.04f + i * 0.16f;
            rect(xa, y1 - 0.26f, xa + 0.08f, y1, COL_COBRE);
        }
    }

    /* Detalle perforado de la pared del laboratorio en el pasillo principal */
    if (y == 10 && t == T_PARED && !s) {
        for (int i = 0; i < 5; i++) {
            for (int j = 0; j < 2; j++)
                DrawCircleV(W(x0 + 0.14f + i * 0.18f, y1 - 0.12f - j * 0.16f), 1.8f,
                            (Color){ 53, 63, 79, 255 });
        }
    }

    /* Ventanas exteriores (corte arquitectónico en el muro) */
    if (t == T_VENTANAS) {
        int horizontal = (mapa_tile(x - 1, y) != T_EXTERIOR && mapa_tile(x + 1, y) != T_EXTERIOR) ||
                         y == 0 || y == MAPA_H - 1;
        Color marco = (Color){ 78, 86, 94, 255 };
        Color brillo = Fade(WHITE, 0.55f);
        if (horizontal) {
            rect(x0 + 0.05f, y - 0.24f, x1 - 0.05f, y + 0.24f, marco);
            rect(x0 + 0.09f, y - 0.16f, x1 - 0.09f, y + 0.16f, COL_CRISTAL);
            linea((float)x, y - 0.22f, (float)x, y + 0.22f, 2.0f, marco);
            linea(x0 + 0.16f, y - 0.09f, x0 + 0.42f, y + 0.09f, 1.5f, brillo);
            linea(x + 0.10f, y - 0.09f, x + 0.36f, y + 0.09f, 1.5f, brillo);
        } else {
            rect(x - 0.24f, y0 + 0.05f, x + 0.24f, y1 - 0.05f, marco);
            rect(x - 0.16f, y0 + 0.09f, x + 0.16f, y1 - 0.09f, COL_CRISTAL);
            linea(x - 0.22f, (float)y, x + 0.22f, (float)y, 2.0f, marco);
            linea(x - 0.09f, y0 + 0.16f, x + 0.09f, y0 + 0.42f, 1.5f, brillo);
        }
    }

    /* Contorno nítido solo en aristas expuestas */
    if (!n) linea(x0, y0, x1, y0, 2.0f, COL_BORDE_PAR);
    if (!s) linea(x0, y1, x1, y1, 2.0f, COL_BORDE_PAR);
    if (!w) linea(x0, y0, x0, y1, 2.0f, COL_BORDE_PAR);
    if (!e) linea(x1, y0, x1, y1, 2.0f, COL_BORDE_PAR);

    /* Pizarra montada en la cara interior (+x) de la pared oeste ('k') */
    if (t == T_PIZARRA_IZQ && !e) {
        int inicio = mapa_tile(x, y - 1) != T_PIZARRA_IZQ;
        int fin = mapa_tile(x, y + 1) != T_PIZARRA_IZQ;
        float ya = y - (inicio ? 0.38f : 0.50f);
        float yb = y + (fin ? 0.38f : 0.50f);
        /* Sombra proyectada en el suelo */
        rect(x1 + 0.02f, ya + 0.03f, x1 + 0.22f, yb + 0.03f, Fade(BLACK, 0.22f));
        /* Marco de aluminio adosado a la pared + superficie verde visible en planta */
        rect(x1 - 0.12f, ya, x1 + 0.12f, yb, COL_ALUMINIO);
        rect(x1 - 0.06f, ya + (inicio ? 0.06f : 0.0f),
             x1 + 0.08f, yb - (fin ? 0.06f : 0.0f), COL_VERDE_PIZ);
        /* Bandeja de tizas sobresaliendo hacia +x */
        rect(x1 + 0.10f, ya, x1 + 0.18f, yb, tinte(COL_ALUMINIO, 0.90f));
        linea(x1 + 0.18f, ya, x1 + 0.18f, yb, 1.2f, Fade(BLACK, 0.35f));

        int idx = 0;
        while (mapa_tile(x, y - 1 - idx) == T_PIZARRA_IZQ) idx++;
        /* Pequeñas tizas y borrador sobre la bandeja */
        if (idx == 0 || idx == 2 || idx == 5)
            rect(x1 + 0.11f, y - 0.14f, x1 + 0.16f, y + 0.08f, RAYWHITE);
        if (idx == 1 || idx == 4)
            rect(x1 + 0.11f, y - 0.12f, x1 + 0.17f, y + 0.14f, (Color){ 165, 115, 68, 255 });
    }
}

/* ---------- mamparas y paredes de cristal ---------- */

static void segmento_cristal_h(float xa, float xb, float yc, Color vidrio)
{
    float th = 0.10f;
    rect(xa, yc - th, xb, yc + th, COL_PERFIL);
    rect(xa, yc - th * 0.55f, xb, yc + th * 0.55f, vidrio);
    linea(xa + 0.08f, yc - th * 0.25f, xb - 0.08f, yc - th * 0.25f, 1.2f, Fade(WHITE, 0.55f));
}

static void segmento_cristal_v(float xc, float ya, float yb, Color vidrio)
{
    float th = 0.10f;
    rect(xc - th, ya, xc + th, yb, COL_PERFIL);
    rect(xc - th * 0.55f, ya, xc + th * 0.55f, yb, vidrio);
    linea(xc - th * 0.25f, ya + 0.08f, xc - th * 0.25f, yb - 0.08f, 1.2f, Fade(WHITE, 0.50f));
}

static void poste_cristal(float xc, float yc, float r)
{
    rect(xc - r, yc - r, xc + r, yc + r, COL_PERFIL);
    rect(xc - r * 0.45f, yc - r * 0.45f, xc + r * 0.45f, yc + r * 0.45f, COL_ALUMINIO);
}

/* Mampara del laboratorio ('G') con vinilos circulares amarillos y magenta. */
static void mampara_lab(int x, int y)
{
    float xa = x - 0.5f, xb = x + 0.5f, yc = (float)y;
    segmento_cristal_h(xa, xb, yc, (Color){ 148, 212, 228, 210 });
    poste_cristal(xa + 0.04f, yc, 0.08f);
    poste_cristal(xb - 0.04f, yc, 0.08f);
    if (x % 3 != 0) {
        Color vin = x % 3 == 1 ? (Color){ 236, 171, 52, 235 } : (Color){ 173, 68, 131, 235 };
        DrawCircleV(W(x - 0.10f, yc), 5.0f, vin);
        DrawCircleV(W(x + 0.22f, yc), 3.0f, vin);
    }
}

static void cristal_claro(int x, int y)
{
    int n = conecta_cristal_claro(mapa_tile(x, y - 1));
    int s = conecta_cristal_claro(mapa_tile(x, y + 1));
    int w = conecta_cristal_claro(mapa_tile(x - 1, y));
    int e = conecta_cristal_claro(mapa_tile(x + 1, y));
    Color vidrio = (Color){ 152, 218, 244, 210 };

    if (w && e && !n && !s) {
        segmento_cristal_h(x - 0.5f, x + 0.5f, (float)y, vidrio);
        if (mapa_tile(x + 1, y) == T_CRISTAL_CLARO) poste_cristal(x + 0.48f, (float)y, 0.07f);
        return;
    }
    if (n && s && !w && !e) {
        segmento_cristal_v((float)x, y - 0.5f, y + 0.5f, vidrio);
        if (mapa_tile(x, y + 1) == T_CRISTAL_CLARO) poste_cristal((float)x, y + 0.48f, 0.07f);
        return;
    }
    if (n) segmento_cristal_v((float)x, y - 0.5f, (float)y, vidrio);
    if (s) segmento_cristal_v((float)x, (float)y, y + 0.5f, vidrio);
    if (w) segmento_cristal_h(x - 0.5f, (float)x, (float)y, vidrio);
    if (e) segmento_cristal_h((float)x, x + 0.5f, (float)y, vidrio);
    poste_cristal((float)x, (float)y, 0.11f);
}

static void mampara_este(int x, int y)
{
    int cn = conecta_cristal_este(x, y - 1), cs = conecta_cristal_este(x, y + 1);
    int cw = conecta_cristal_este(x - 1, y), ce = conecta_cristal_este(x + 1, y);
    Color vidrio = (Color){ 142, 206, 232, 210 };

    if ((cn || cs) && !cw && !ce) {
        segmento_cristal_v((float)x, y - 0.5f, y + 0.5f, vidrio);
        poste_cristal((float)x, y - 0.46f, 0.065f);
        poste_cristal((float)x, y + 0.46f, 0.065f);
    } else if ((cw || ce) && !cn && !cs) {
        segmento_cristal_h(x - 0.5f, x + 0.5f, (float)y, vidrio);
        poste_cristal(x - 0.46f, (float)y, 0.065f);
        poste_cristal(x + 0.46f, (float)y, 0.065f);
    } else {
        if (cn) segmento_cristal_v((float)x, y - 0.5f, (float)y, vidrio);
        if (cs) segmento_cristal_v((float)x, (float)y, y + 0.5f, vidrio);
        if (cw) segmento_cristal_h(x - 0.5f, (float)x, (float)y, vidrio);
        if (ce) segmento_cristal_h((float)x, x + 0.5f, (float)y, vidrio);
        poste_cristal((float)x, (float)y, 0.11f);
    }
}

/* ---------- puertas y salidas ---------- */

static void puerta(int x, int y, char t)
{
    float x0 = x - 0.5f, y0 = y - 0.5f, x1 = x + 0.5f, y1 = y + 0.5f;
    char tn = mapa_tile(x, y - 1), ts = mapa_tile(x, y + 1);
    char tw = mapa_tile(x - 1, y), te = mapa_tile(x + 1, y);

    int cristal_h = es_cristal(tw) || es_cristal(te);
    int cristal_v = es_cristal(tn) || es_cristal(ts);
    int horizontal = (es_muro(tw) || es_cristal(tw) || tw == T_PUERTA) &&
                     (es_muro(te) || es_cristal(te) || te == T_PUERTA);
    if (t == T_ENTRADA) horizontal = 1;
    if (t == T_EMERGENCIA) horizontal = 0;

    if (t == T_ENTRADA) {
        /* Entrada principal acristalada con dos hojas abiertas hacia dentro */
        rect(x0, y0, x0 + 0.12f, y1, COL_PERFIL);
        rect(x1 - 0.12f, y0, x1, y1, COL_PERFIL);
        rect(x0 + 0.12f, y - 0.04f, x1 - 0.12f, y + 0.04f, Fade(COL_ALUMINIO, 0.65f));
        /* Hojas abiertas contra las jambas */
        rect(x0 + 0.12f, y0 + 0.10f, x0 + 0.21f, y1 + 0.25f, (Color){ 140, 206, 228, 195 });
        rect_borde(x0 + 0.12f, y0 + 0.10f, x0 + 0.21f, y1 + 0.25f, 1.2f, COL_PERFIL);
        rect(x1 - 0.21f, y0 + 0.10f, x1 - 0.12f, y1 + 0.25f, (Color){ 140, 206, 228, 195 });
        rect_borde(x1 - 0.21f, y0 + 0.10f, x1 - 0.12f, y1 + 0.25f, 1.2f, COL_PERFIL);
        return;
    }

    if (t == T_EMERGENCIA) {
        /* Salida de emergencia en la pared este */
        rect(x0, y0, x1, y0 + 0.13f, COL_PERFIL);
        rect(x0, y1 - 0.13f, x1, y1, COL_PERFIL);
        rect(x - 0.08f, y0 + 0.13f, x + 0.08f, y1 - 0.13f, Fade(COL_SENAL, 0.50f));
        linea(x + 0.08f, y0 + 0.16f, x + 0.08f, y1 - 0.16f, 2.5f, COL_SENAL);
        return;
    }

    if (cristal_h && !cristal_v) {
        rect(x0, y - 0.05f, x1, y + 0.05f, Fade(COL_ALUMINIO, 0.72f));
        poste_cristal(x0 + 0.06f, (float)y, 0.085f);
        poste_cristal(x1 - 0.06f, (float)y, 0.085f);
        /* Hoja de cristal abierta y arco arquitectónico sutil */
        DrawRingLines(W(x0 + 0.08f, (float)y), 0.44f * S, 0.46f * S, 0.0f, 65.0f, 12,
                      Fade(WHITE, 0.22f));
        linea(x0 + 0.08f, (float)y, x0 + 0.26f, y + 0.42f, 3.0f, (Color){ 126, 194, 222, 230 });
        return;
    }
    if (cristal_v && !cristal_h) {
        rect(x - 0.05f, y0, x + 0.05f, y1, Fade(COL_ALUMINIO, 0.72f));
        poste_cristal((float)x, y0 + 0.06f, 0.085f);
        poste_cristal((float)x, y1 - 0.06f, 0.085f);
        DrawRingLines(W((float)x, y0 + 0.08f), 0.44f * S, 0.46f * S, 25.0f, 90.0f, 12,
                      Fade(WHITE, 0.22f));
        linea((float)x, y0 + 0.08f, x + 0.42f, y0 + 0.26f, 3.0f, (Color){ 126, 194, 222, 230 });
        return;
    }

    /* Puerta de madera (aulas y aseos) */
    if (horizontal) {
        int dobleIzq = te == T_PUERTA;
        int dobleDer = tw == T_PUERTA;
        if (!dobleDer) rect(x0, y0 + 0.06f, x0 + 0.12f, y1 - 0.06f, COL_MARCO);
        if (!dobleIzq) rect(x1 - 0.12f, y0 + 0.06f, x1, y1 - 0.06f, COL_MARCO);
        /* Hoja abierta en el lado de la jamba */
        if (!dobleDer) {
            DrawRingLines(W(x0 + 0.12f, (float)y), 0.44f * S, 0.46f * S, 0.0f, 90.0f, 12,
                          Fade(COL_MARCO, 0.30f));
            rect(x0 + 0.12f, y, x0 + 0.20f, y + 0.46f, tinte(COL_MARCO, 1.18f));
            rect_borde(x0 + 0.12f, y, x0 + 0.20f, y + 0.46f, 1.0f, tinte(COL_MARCO, 0.7f));
        } else {
            DrawRingLines(W(x1 - 0.12f, (float)y), 0.44f * S, 0.46f * S, 90.0f, 180.0f, 12,
                          Fade(COL_MARCO, 0.30f));
            rect(x1 - 0.20f, y, x1 - 0.12f, y + 0.46f, tinte(COL_MARCO, 1.18f));
            rect_borde(x1 - 0.20f, y, x1 - 0.12f, y + 0.46f, 1.0f, tinte(COL_MARCO, 0.7f));
        }
    } else {
        rect(x0 + 0.06f, y0, x1 - 0.06f, y0 + 0.12f, COL_MARCO);
        rect(x0 + 0.06f, y1 - 0.12f, x1 - 0.06f, y1, COL_MARCO);
        DrawRingLines(W((float)x, y0 + 0.12f), 0.44f * S, 0.46f * S, 0.0f, 90.0f, 12,
                      Fade(COL_MARCO, 0.30f));
        rect(x, y0 + 0.12f, x + 0.46f, y0 + 0.20f, tinte(COL_MARCO, 1.18f));
        rect_borde(x, y0 + 0.12f, x + 0.46f, y0 + 0.20f, 1.0f, tinte(COL_MARCO, 0.7f));
    }
}

/* ---------- mobiliario y equipamiento en vista cenital ---------- */

static void columna(int x, int y)
{
    rect(x - 0.30f, y - 0.28f, x + 0.36f, y + 0.38f, Fade(BLACK, 0.22f));
    rect(x - 0.32f, y - 0.32f, x + 0.32f, y + 0.32f, tinte(COL_COLUMNA, 0.85f));
    rect(x - 0.24f, y - 0.24f, x + 0.24f, y + 0.24f, COL_COLUMNA);
    rect_borde(x - 0.32f, y - 0.32f, x + 0.32f, y + 0.32f, 1.5f, COL_BORDE_PAR);
}

/* Escalera 'S': sube hacia el norte (-y). */
static void escalera(int x, int y)
{
    int ys = y, ye = y;
    while (mapa_tile(x, ys - 1) == T_ESCALERA) ys--;
    while (mapa_tile(x, ye + 1) == T_ESCALERA) ye++;
    const int porCasilla = 3;
    int total = (ye - ys + 1) * porCasilla;
    int primero = (ye - y) * porCasilla;

    for (int i = 0; i < porCasilla; i++) {
        int idx = primero + i;
        float yb = y + 0.5f - (float)i / porCasilla;
        float ya = yb - 1.0f / porCasilla;
        float brillo = 0.82f + 0.24f * ((float)(idx + 1) / total);
        rect(x - 0.5f, ya, x + 0.5f, yb, tinte(COL_PELDANO, brillo));
        linea(x - 0.5f, yb, x + 0.5f, yb, 1.8f, (Color){ 78, 74, 70, 220 });
    }
    if (mapa_tile(x + 1, y) != T_ESCALERA) {
        rect(x + 0.40f, y - 0.5f, x + 0.50f, y + 0.5f, (Color){ 116, 178, 198, 220 });
        linea(x + 0.45f, y - 0.5f, x + 0.45f, y + 0.5f, 2.2f, COL_PERFIL);
    }
}

/* Escalera '1' del vestíbulo: mira hacia +x (derecha) y sube hacia -x (izquierda). */
static void escalera_der(int x, int y)
{
    int xs = x, xe = x;
    while (mapa_tile(xs - 1, y) == T_ESCALERA_DER) xs--;
    while (mapa_tile(xe + 1, y) == T_ESCALERA_DER) xe++;
    const int porCasilla = 3;
    int total = (xe - xs + 1) * porCasilla;
    int primero = (xe - x) * porCasilla;
    int esSur = mapa_tile(x, y + 1) != T_ESCALERA_DER;
    int esNorte = mapa_tile(x, y - 1) != T_ESCALERA_DER;

    for (int i = 0; i < porCasilla; i++) {
        int idx = primero + i;
        float xb = x + 0.5f - (float)i / porCasilla;
        float xa = xb - 1.0f / porCasilla;
        float brillo = 0.80f + 0.26f * ((float)(idx + 1) / total);
        rect(xa, y - 0.5f, xb, y + 0.5f, tinte(COL_PELDANO, brillo));
        /* Mamperlán antideslizante en el borde delantero (+x) de cada peldaño */
        linea(xb, y - 0.5f, xb, y + 0.5f, 2.0f, (Color){ 74, 70, 66, 210 });
    }

    /* Barandilla de cristal y metal en el borde sur (+y) y remate norte */
    if (esSur) {
        rect(x - 0.5f, y + 0.40f, x + 0.5f, y + 0.50f, (Color){ 116, 178, 198, 220 });
        linea(x - 0.5f, y + 0.45f, x + 0.5f, y + 0.45f, 2.4f, COL_PERFIL);
        DrawCircleV(W((float)x, y + 0.45f), 2.5f, COL_PERFIL);
    }
    if (esNorte) {
        linea(x - 0.5f, y - 0.48f, x + 0.5f, y - 0.48f, 2.0f, Fade(COL_PERFIL, 0.75f));
    }

    /* Flecha centrada indicando que la escalera sube hacia la izquierda (-x),
       pintada en la última casilla del tramo para que ningún peldaño la tape. */
    if (x == xe && esSur) {
        float cx = (xs + xe) * 0.5f;
        float cy = mapa_tile(x, y - 1) == T_ESCALERA_DER ? (y - 0.5f) : (float)y;
        Color flecha = Fade((Color){ 54, 62, 70, 255 }, 0.72f);
        linea(cx + 0.55f, cy, cx - 0.45f, cy, 2.2f, flecha);
        linea(cx - 0.45f, cy, cx - 0.14f, cy - 0.24f, 2.2f, flecha);
        linea(cx - 0.45f, cy, cx - 0.14f, cy + 0.24f, 2.2f, flecha);
    }
}

/* Dos ascensores metálicos en el vestíbulo ('L'), con puertas abriendo al sur (+y). */
static void ascensor(int x, int y)
{
    float x0 = x - 0.5f, y0 = y - 0.5f, x1 = x + 0.5f, y1 = y + 0.5f;
    rect(x0, y0, x1, y1, tinte(COL_METAL, 0.84f));
    rect(x0 + 0.08f, y0 + 0.08f, x1 - 0.08f, y1 - 0.12f, COL_METAL);
    rect(x0 + 0.16f, y0 + 0.16f, x1 - 0.16f, y1 - 0.20f, tinte(COL_METAL, 0.90f));
    rect_borde(x0, y0, x1, y1, 1.8f, (Color){ 68, 72, 80, 255 });

    /* Marco y puertas correderas en la cara sur (+y) */
    rect(x0 + 0.10f, y1 - 0.14f, x1 - 0.10f, y1, (Color){ 62, 66, 74, 255 });
    rect(x0 + 0.14f, y1 - 0.11f, x - 0.015f, y1 - 0.02f, (Color){ 204, 210, 218, 255 });
    rect(x + 0.015f, y1 - 0.11f, x1 - 0.14f, y1 - 0.02f, (Color){ 194, 200, 208, 255 });

    /* Indicador luminoso de planta y símbolo sutil de flechas arriba/abajo */
    rect(x - 0.12f, y1 - 0.25f, x + 0.12f, y1 - 0.17f, (Color){ 30, 32, 36, 255 });
    rect(x - 0.05f, y1 - 0.23f, x + 0.05f, y1 - 0.19f, (Color){ 255, 185, 50, 255 });
    /* Botonera a la derecha de las puertas */
    DrawCircleV(W(x1 - 0.07f, y1 - 0.06f), 2.0f, (Color){ 255, 210, 90, 255 });
}

/* Pizarra del aula ('B'), ancha (2.6 casillas) pegada a la pared norte (-y). */
static void pizarra_aula(int bx, int by)
{
    float L = bx - 1.30f, R = bx + 1.30f;
    float y0 = by - 0.50f, y1 = by - 0.24f;
    /* Sombra sobre el suelo */
    rect(L + 0.04f, y1, R + 0.04f, y1 + 0.10f, Fade(BLACK, 0.22f));
    /* Marco de aluminio */
    rect(L, y0, R, y1, COL_ALUMINIO);
    /* Superficie verde de la pizarra + trazos de tiza */
    rect(L + 0.06f, y0 + 0.04f, R - 0.06f, y1 - 0.06f, COL_VERDE_PIZ);
    Color tiza = Fade(WHITE, 0.65f);
    linea(bx - 0.55f, y0 + 0.10f, bx + 0.15f, y0 + 0.10f, 1.3f, tiza);
    linea(bx - 0.45f, y0 + 0.15f, bx + 0.40f, y0 + 0.15f, 1.2f, tiza);
    /* Bandeja inferior de tizas */
    rect(L + 0.04f, y1 - 0.06f, R - 0.04f, y1 + 0.02f, tinte(COL_ALUMINIO, 0.90f));
    rect(bx - 0.16f, y1 - 0.05f, bx + 0.04f, y1, RAYWHITE);
    rect(bx + 0.22f, y1 - 0.05f, bx + 0.44f, y1 + 0.01f, (Color){ 165, 115, 68, 255 });
    rect_borde(L, y0, R, y1, 1.2f, Fade(BLACK, 0.35f));
}

/* Mesa del profesor ('T') en las aulas 1-5: tramo corrido con silla al norte, PC y papeles. */
static void mesa_profesor(int x, int y)
{
    int ini = mapa_tile(x - 1, y) != T_MESA;
    int fin = mapa_tile(x + 1, y) != T_MESA;
    float xa = x - 0.5f + (ini ? 0.08f : 0.0f);
    float xb = x + 0.5f - (fin ? 0.08f : 0.0f);
    float ya = y - 0.26f, yb = y + 0.30f;

    /* Silla del profesor al norte (-y), mirando hacia el sur (+y) */
    if (ini) {
        rect_red(x + 0.02f, y - 0.46f, x + 0.38f, y - 0.22f, 0.3f, (Color){ 56, 62, 72, 255 });
        rect_red(x + 0.02f, y - 0.48f, x + 0.38f, y - 0.38f, 0.3f, (Color){ 36, 40, 48, 255 });
    }

    /* Sombra + tablero corrido */
    rect(xa + 0.04f, ya + 0.05f, xb + (fin ? 0.05f : 0.0f), yb + 0.06f, Fade(BLACK, 0.20f));
    rect(xa, ya, xb, yb, COL_TABLERO);
    linea(xa, yb, xb, yb, 2.0f, COL_MESA);
    linea(xa, ya, xb, ya, 1.5f, tinte(COL_MESA, 1.1f));
    if (ini) linea(xa, ya, xa, yb, 2.0f, COL_MESA);
    if (fin) linea(xb, ya, xb, yb, 2.0f, COL_MESA);

    if (ini) {
        /* Monitor mirando hacia el profesor (-y) */
        Color carcasa = (Color){ 40, 44, 52, 255 };
        rect(x - 0.06f, y - 0.06f, x + 0.36f, y + 0.06f, carcasa);
        linea(x - 0.02f, y + 0.05f, x + 0.32f, y + 0.05f, 2.0f, (Color){ 78, 138, 196, 255 });
        rect(x - 0.02f, y - 0.18f, x + 0.26f, y - 0.10f, (Color){ 58, 62, 70, 255 });
    } else if (fin) {
        /* Hojas de apuntes */
        rect(x - 0.22f, y - 0.12f, x + 0.12f, y + 0.14f, RAYWHITE);
        rect_borde(x - 0.22f, y - 0.12f, x + 0.12f, y + 0.14f, 1.0f, Fade(BLACK, 0.25f));
        linea(x - 0.16f, y - 0.04f, x + 0.06f, y - 0.04f, 1.0f, Fade(BLACK, 0.3f));
        linea(x - 0.16f, y + 0.03f, x + 0.02f, y + 0.03f, 1.0f, Fade(BLACK, 0.3f));
    }
}

/* Pupitre de alumno ('m'): mesa al norte (-y) y silla azul al sur (+y) mirando a la pizarra. */
static void pupitre(int x, int y)
{
    /* Sombra y mesa */
    float mx0 = x - 0.36f, mx1 = x + 0.36f, my0 = y - 0.40f, my1 = y - 0.02f;
    rect(mx0 + 0.04f, my0 + 0.05f, mx1 + 0.04f, my1 + 0.05f, Fade(BLACK, 0.20f));
    rect(mx0, my0, mx1, my1, COL_TABLERO);
    rect_borde(mx0, my0, mx1, my1, 1.4f, COL_MESA);

    /* Silla azul mirando hacia el norte (-y), con respaldo en el borde sur (+y) */
    float sx0 = x - 0.21f, sx1 = x + 0.21f, sy0 = y + 0.06f, sy1 = y + 0.38f;
    rect(sx0 + 0.03f, sy0 + 0.04f, sx1 + 0.03f, sy1 + 0.04f, Fade(BLACK, 0.18f));
    rect_red(sx0, sy0, sx1, sy1, 0.25f, COL_SILLA);
    rect_red(sx0 - 0.01f, sy1 - 0.10f, sx1 + 0.01f, sy1 + 0.01f, 0.3f, tinte(COL_SILLA, 0.72f));
}

/* Puesto de laboratorio orientado hacia el norte ('p', 'b') y vitrina histórica ('v'). */
static void puesto_laboratorio(int x, int y, char tipo)
{
    char ant = mapa_tile(x - 1, y), sig = mapa_tile(x + 1, y);
    int vitrina = tipo == T_VITRINA;
    int ini = ant != T_BANCO && ant != T_ORDENADOR && (!vitrina || ant != T_VITRINA);
    int fin = sig != T_BANCO && sig != T_ORDENADOR && (!vitrina || sig != T_VITRINA);
    float xa = x - (ini ? 0.44f : 0.50f), xb = x + (fin ? 0.44f : 0.50f);
    float ya = y - 0.36f, yb = y + 0.12f;

    rect(xa + 0.03f, ya + 0.04f, xb + 0.03f, yb + 0.04f, Fade(BLACK, 0.18f));
    rect(xa, ya, xb, yb, COL_TABLERO);
    rect_borde(xa, ya, xb, yb, 1.2f, COL_MESA);

    if (tipo == T_ORDENADOR || vitrina) {
        Color carcasa = vitrina ? (Color){ 214, 206, 182, 255 } : COL_PERFIL;
        Color pantalla = vitrina ? (Color){ 49, 86, 74, 255 } : (Color){ 64, 126, 184, 255 };
        float fondo = vitrina ? 0.22f : 0.10f;
        /* Monitor */
        rect(x - 0.22f, ya + 0.04f, x + 0.22f, ya + 0.04f + fondo, carcasa);
        rect_borde(x - 0.22f, ya + 0.04f, x + 0.22f, ya + 0.04f + fondo, 1.0f, Fade(BLACK, 0.35f));
        linea(x - 0.18f, ya + 0.04f + fondo, x + 0.18f, ya + 0.04f + fondo, 2.2f, pantalla);
        /* Teclado retro o moderno */
        rect(x - 0.18f, yb - 0.14f, x + 0.18f, yb - 0.04f, carcasa);
        rect_borde(x - 0.18f, yb - 0.14f, x + 0.18f, yb - 0.04f, 0.9f, Fade(BLACK, 0.30f));
    }

    if (vitrina) {
        /* Urna de cristal protectora sobre la exposición histórica */
        rect(xa - 0.01f, ya - 0.02f, xb + 0.01f, yb + 0.02f, (Color){ 166, 220, 234, 88 });
        rect_borde(xa - 0.01f, ya - 0.02f, xb + 0.01f, yb + 0.02f, 1.8f, COL_PERFIL);
        linea(xa + 0.08f, ya + 0.06f, xa + 0.30f, yb - 0.06f, 1.4f, Fade(WHITE, 0.60f));
        linea(xb - 0.26f, ya + 0.06f, xb - 0.08f, yb - 0.08f, 1.2f, Fade(WHITE, 0.45f));
    } else {
        /* Silla de madera al sur mirando al norte */
        Color madera = (Color){ 195, 150, 90, 255 };
        rect_red(x - 0.19f, y + 0.16f, x + 0.19f, y + 0.42f, 0.25f, madera);
        rect_red(x - 0.20f, y + 0.34f, x + 0.20f, y + 0.43f, 0.3f, tinte(madera, 0.72f));
    }
}

/* Puesto del laboratorio orientado hacia la izquierda (-x, hacia la pizarra):
   mesa vertical continua en el lado -x, monitor mirando a +x y silla en +x mirando a -x. */
static void puesto_laboratorio_izq(int x, int y, char tipo)
{
    char ant = mapa_tile(x, y - 1), sig = mapa_tile(x, y + 1);
    int ini = ant != T_BANCO_IZQ && ant != T_ORDENADOR_IZQ;
    int fin = sig != T_BANCO_IZQ && sig != T_ORDENADOR_IZQ;
    float ya = y - (ini ? 0.44f : 0.50f), yb = y + (fin ? 0.44f : 0.50f);
    float xa = x - 0.38f, xb = x + 0.06f;

    /* Sombra y tablero corrido verticalmente */
    rect(xa + 0.04f, ya + 0.04f, xb + 0.04f, yb + (fin ? 0.04f : 0.0f), Fade(BLACK, 0.18f));
    rect(xa, ya, xb, yb, COL_TABLERO);
    linea(xa, ya, xa, yb, 1.6f, COL_MESA);
    linea(xb, ya, xb, yb, 1.6f, COL_MESA);
    if (ini) linea(xa, ya, xb, ya, 1.6f, COL_MESA);
    if (fin) linea(xa, yb, xb, yb, 1.6f, COL_MESA);

    if (tipo == T_ORDENADOR_IZQ) {
        Color carcasa = (Color){ 44, 50, 58, 255 };
        Color pantalla = (Color){ 72, 140, 200, 255 };
        /* Monitor en el borde izquierdo (-x) mirando hacia la derecha (+x) */
        rect(xa + 0.05f, y - 0.22f, xa + 0.16f, y + 0.22f, carcasa);
        linea(xa + 0.16f, y - 0.18f, xa + 0.16f, y + 0.18f, 2.2f, pantalla);
        /* Teclado y ratón a la derecha del monitor */
        rect(x - 0.14f, y - 0.12f, x - 0.01f, y + 0.20f, (Color){ 58, 64, 72, 255 });
        rect(x - 0.12f, y - 0.25f, x - 0.03f, y - 0.17f, (Color){ 58, 64, 72, 255 });
    }

    /* Silla de madera en +x mirando hacia -x (respaldo en el borde derecho +x) */
    Color madera = (Color){ 195, 150, 90, 255 };
    rect(x + 0.15f, y - 0.18f, x + 0.42f, y + 0.22f, Fade(BLACK, 0.16f));
    rect_red(x + 0.12f, y - 0.20f, x + 0.39f, y + 0.20f, 0.25f, madera);
    rect_red(x + 0.31f, y - 0.21f, x + 0.41f, y + 0.21f, 0.3f, tinte(madera, 0.70f));
}

/* Puesto de la sala de ordenadores del Ala este ('u', 'n'):
   mesa horizontal continua en -y, PC mirando a +y y silla azul mirando a -y. */
static void puesto_frente(int x, int y, char tipo)
{
    char ant = mapa_tile(x - 1, y), sig = mapa_tile(x + 1, y);
    int ini = ant != T_PC_FRENTE && ant != T_BANCO_FRENTE;
    int fin = sig != T_PC_FRENTE && sig != T_BANCO_FRENTE;
    float xa = x - (ini ? 0.44f : 0.50f), xb = x + (fin ? 0.44f : 0.50f);
    float ya = y - 0.38f, yb = y + 0.06f;

    rect(xa + 0.04f, ya + 0.04f, xb + (fin ? 0.04f : 0.0f), yb + 0.05f, Fade(BLACK, 0.18f));
    rect(xa, ya, xb, yb, COL_TABLERO);
    linea(xa, ya, xb, ya, 1.6f, COL_MESA);
    linea(xa, yb, xb, yb, 1.6f, COL_MESA);
    if (ini) linea(xa, ya, xa, yb, 1.6f, COL_MESA);
    if (fin) linea(xb, ya, xb, yb, 1.6f, COL_MESA);

    if (tipo == T_PC_FRENTE) {
        Color carcasa = (Color){ 40, 44, 52, 255 };
        Color teclado = (Color){ 58, 62, 70, 255 };
        /* Monitor panorámico mirando al sur (+y) */
        rect(x - 0.24f, ya + 0.06f, x + 0.24f, ya + 0.16f, carcasa);
        linea(x - 0.20f, ya + 0.16f, x + 0.20f, ya + 0.16f, 2.2f, (Color){ 72, 146, 208, 255 });
        /* Teclado y ratón */
        rect(x - 0.20f, y - 0.12f, x + 0.10f, y - 0.01f, teclado);
        rect(x + 0.15f, y - 0.10f, x + 0.24f, y - 0.01f, teclado);
        /* Indicador de torre en esquina derecha */
        rect(x + 0.28f, ya + 0.06f, x + 0.40f, ya + 0.24f, (Color){ 46, 50, 58, 255 });
        DrawCircleV(W(x + 0.34f, ya + 0.21f), 1.4f, (Color){ 90, 210, 245, 255 });
    }

    /* Silla azul al sur mirando hacia el norte (-y) */
    rect(x - 0.19f, y + 0.14f, x + 0.23f, y + 0.42f, Fade(BLACK, 0.16f));
    rect_red(x - 0.21f, y + 0.12f, x + 0.21f, y + 0.39f, 0.25f, COL_SILLA);
    rect_red(x - 0.22f, y + 0.30f, x + 0.22f, y + 0.40f, 0.3f, tinte(COL_SILLA, 0.70f));
}

/* Silla ergonómica de oficina en el Aula de cristal ('O'), mirando hacia -x (pizarra). */
static void silla_oficina(int x, int y)
{
    const Color colBase    = {  36,  40,  46, 255 };
    const Color colTapiz   = {  54,  64,  82, 255 };
    const Color colCarcasa = {  38,  42,  50, 255 };
    const Color colApoya   = {  30,  34,  40, 255 };
    float fx = (float)x, fy = (float)y;

    /* Sombra y puntas de la estrella de 5 ruedas */
    DrawCircleV(W(fx + 0.03f, fy + 0.04f), 0.31f * S, Fade(BLACK, 0.22f));
    for (int i = 0; i < 5; i++) {
        float a = i * (2.0f * PI / 5.0f) + 0.3f;
        float tx = fx + cosf(a) * 0.30f, ty = fy + sinf(a) * 0.30f;
        linea(fx, fy, tx, ty, 2.2f, colBase);
        DrawCircleV(W(tx, ty), 2.3f, (Color){ 24, 26, 30, 255 });
    }

    /* Reposabrazos superior (-y) e inferior (+y) */
    rect_red(fx - 0.16f, fy - 0.28f, fx + 0.16f, fy - 0.19f, 0.4f, colApoya);
    rect_red(fx - 0.16f, fy + 0.19f, fx + 0.16f, fy + 0.28f, 0.4f, colApoya);

    /* Asiento acolchado */
    rect_red(fx - 0.22f, fy - 0.21f, fx + 0.18f, fy + 0.21f, 0.28f, colTapiz);
    rect_red(fx - 0.16f, fy - 0.15f, fx + 0.11f, fy + 0.15f, 0.25f, Fade(WHITE, 0.08f));

    /* Respaldo ergonómico en el lado este (+x) -> la silla mira claramente hacia -x */
    rect_red(fx + 0.13f, fy - 0.23f, fx + 0.27f, fy + 0.23f, 0.35f, colCarcasa);
    rect_red(fx + 0.14f, fy - 0.16f, fx + 0.21f, fy + 0.16f, 0.35f, (Color){ 76, 90, 114, 255 });
}

/* Escritorio de despacho ('8') contra la pared norte, monitor hacia el sur (+y). */
static void escritorio(int x, int y)
{
    const Color madera  = { 150, 104,  66, 255 };
    const Color carcasa = {  40,  44,  52, 255 };
    float xa = x - 0.44f, xb = x + 0.44f, ya = y - 0.44f, yb = y + 0.10f;

    rect(xa + 0.04f, ya + 0.05f, xb + 0.04f, yb + 0.06f, Fade(BLACK, 0.20f));
    rect(xa, ya, xb, yb, COL_TABLERO);
    rect_borde(xa, ya, xb, yb, 1.8f, madera);

    /* Monitor panorámico hacia el sur (+y) */
    rect(x - 0.24f, ya + 0.06f, x + 0.18f, ya + 0.17f, carcasa);
    linea(x - 0.20f, ya + 0.17f, x + 0.14f, ya + 0.17f, 2.2f, (Color){ 72, 146, 208, 255 });

    /* Teclado y ratón */
    rect(x - 0.22f, y - 0.12f, x + 0.08f, y - 0.01f, (Color){ 56, 60, 68, 255 });
    rect(x + 0.13f, y - 0.10f, x + 0.21f, y - 0.01f, (Color){ 56, 60, 68, 255 });

    /* Papeles a la izquierda */
    rect(xa + 0.05f, y - 0.26f, xa + 0.19f, y - 0.02f, RAYWHITE);
    rect_borde(xa + 0.05f, y - 0.26f, xa + 0.19f, y - 0.02f, 0.9f, Fade(BLACK, 0.25f));
    linea(xa + 0.08f, y - 0.18f, xa + 0.16f, y - 0.18f, 1.0f, Fade(BLACK, 0.28f));
    linea(xa + 0.08f, y - 0.11f, xa + 0.15f, y - 0.11f, 1.0f, Fade(BLACK, 0.28f));

    /* Taza roja a la derecha */
    DrawCircleV(W(xb - 0.11f, ya + 0.16f), 4.2f, (Color){ 196, 64, 52, 255 });
    DrawCircleV(W(xb - 0.11f, ya + 0.16f), 2.1f, (Color){ 78, 46, 30, 255 });
}

/* Silla de despacho ('9') mirando al norte (-y), hacia el escritorio. */
static void silla_despacho(int x, int y)
{
    const Color colBase     = {  36,  40,  46, 255 };
    const Color colTapiz    = {  46,  52,  64, 255 };
    const Color colRespaldo = {  30,  34,  42, 255 };
    float fx = (float)x, fy = y - 0.22f;

    DrawCircleV(W(fx + 0.03f, fy + 0.04f), 0.28f * S, Fade(BLACK, 0.22f));
    for (int i = 0; i < 5; i++) {
        float a = -2.36f + i * (2.0f * PI / 5.0f);
        float tx = fx + cosf(a) * 0.27f, ty = fy + sinf(a) * 0.27f;
        linea(fx, fy, tx, ty, 2.0f, colBase);
        DrawCircleV(W(tx, ty), 2.1f, (Color){ 24, 26, 30, 255 });
    }

    /* Reposabrazos izquierdo y derecho */
    rect_red(fx - 0.27f, fy - 0.14f, fx - 0.18f, fy + 0.14f, 0.4f, colBase);
    rect_red(fx + 0.18f, fy - 0.14f, fx + 0.27f, fy + 0.14f, 0.4f, colBase);

    /* Asiento */
    rect_red(fx - 0.20f, fy - 0.19f, fx + 0.20f, fy + 0.18f, 0.28f, colTapiz);

    /* Respaldo en el lado sur (+y) -> mira al norte (-y) */
    rect_red(fx - 0.22f, fy + 0.13f, fx + 0.22f, fy + 0.26f, 0.35f, colRespaldo);
    linea(fx - 0.15f, fy + 0.19f, fx + 0.15f, fy + 0.19f, 1.5f, Fade(WHITE, 0.18f));
}

static void extintor(int x, int y)
{
    Vector2 c = W((float)x, (float)y);
    DrawCircleV((Vector2){ c.x + 2.0f, c.y + 2.5f }, 9.5f, Fade(BLACK, 0.26f));
    DrawCircleV(c, 8.8f, tinte(COL_ROJO, 0.72f));
    DrawCircleV(c, 7.2f, COL_ROJO);
    DrawCircleV((Vector2){ c.x - 2.0f, c.y - 2.0f }, 2.3f, (Color){ 242, 118, 118, 255 });
    /* Válvula y manguera vistas desde arriba */
    DrawCircleV(c, 2.5f, (Color){ 32, 34, 38, 255 });
    DrawLineEx(c, (Vector2){ c.x + 7.5f, c.y - 3.0f }, 2.2f, (Color){ 32, 34, 38, 255 });
}

static void alarma(int x, int y)
{
    rect(x - 0.18f, y - 0.16f, x + 0.22f, y + 0.24f, Fade(BLACK, 0.24f));
    rect_red(x - 0.20f, y - 0.20f, x + 0.20f, y + 0.20f, 0.25f, COL_ROJO);
    rect(x - 0.11f, y - 0.11f, x + 0.11f, y + 0.11f, RAYWHITE);
    DrawCircleV(W((float)x, (float)y), 3.0f, (Color){ 175, 22, 26, 255 });
}

static void dibujar_mobiliario(int x, int y)
{
    char t = mapa_tile(x, y);
    switch (t) {
    case T_COLUMNA:        columna(x, y); break;
    case T_ESCALERA:       escalera(x, y); break;
    case T_ESCALERA_DER:   escalera_der(x, y); break;
    case T_ASCENSOR:       ascensor(x, y); break;
    case T_MESA:           mesa_profesor(x, y); break;
    case T_PUPITRE:        pupitre(x, y); break;
    case T_SILLA_OFICINA:  silla_oficina(x, y); break;
    case T_ESCRITORIO:     escritorio(x, y); break;
    case T_SILLA_DESPACHO: silla_despacho(x, y); break;
    case T_BANCO: case T_ORDENADOR: case T_VITRINA:
        puesto_laboratorio(x, y, t);
        break;
    case T_BANCO_IZQ: case T_ORDENADOR_IZQ:
        puesto_laboratorio_izq(x, y, t);
        break;
    case T_BANCO_FRENTE: case T_PC_FRENTE:
        puesto_frente(x, y, t);
        break;
    case T_EXTINTOR:       extintor(x, y); break;
    case T_ALARMA:         alarma(x, y); break;
    default: break;
    }
}

static void dibujar_estructura(int x, int y)
{
    char t = mapa_tile(x, y);
    switch (t) {
    case T_PARED: case T_VENTANAS: case T_PIZARRA_IZQ:
        pared(x, y, t);
        break;
    case T_CRISTAL:       mampara_lab(x, y); break;
    case T_CRISTAL_CLARO: cristal_claro(x, y); break;
    case T_CRISTAL_ESTE:  mampara_este(x, y); break;
    case T_PUERTA: case T_ENTRADA: case T_EMERGENCIA:
        puerta(x, y, t);
        break;
    default: break;
    }
}

/* ---------- API ---------- */

void render_init(void)
{
    for (int y = 0; y < MAPA_H; y++)
        for (int x = 0; x < MAPA_W; x++)
            suelo[y][x] = calcular_suelo(x, y);
}

Vector2 casilla_a_mundo(float x, float y)
{
    return (Vector2){ x * S, y * S };
}

Vector2 mundo_a_casilla(Vector2 m)
{
    return (Vector2){ m.x / S, m.y / S };
}

void render_mundo(void)
{
    /* 1. Suelo */
    for (int y = 0; y < MAPA_H; y++)
        for (int x = 0; x < MAPA_W; x++)
            dibujar_suelo(x, y);

    /* 2. Vista de depuración */
    if (modoDebug) {
        for (int y = 0; y < MAPA_H; y++)
            for (int x = 0; x < MAPA_W; x++)
                dibujar_debug(x, y);
        jugador_dibujar_camino(&jugadores[miId]);
    }

    /* 3. Mobiliario, escaleras, ascensores y seguridad */
    for (int y = 0; y < MAPA_H; y++)
        for (int x = 0; x < MAPA_W; x++)
            dibujar_mobiliario(x, y);

    /* 4. Paredes, ventanas, cristales y puertas */
    for (int y = 0; y < MAPA_H; y++)
        for (int x = 0; x < MAPA_W; x++)
            dibujar_estructura(x, y);

    /* 4b. Pizarras de las aulas (sobre el borde interior del muro norte) */
    for (int y = 0; y < MAPA_H; y++)
        for (int x = 0; x < MAPA_W; x++)
            if (mapa_tile(x, y) == T_PIZARRA) pizarra_aula(x, y);

    /* 5. Jugadores activos */
    for (int i = 0; i < MAX_JUGADORES; i++)
        if (jugadores[i].activo) jugador_dibujar(&jugadores[i]);
}
