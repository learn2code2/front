/* pixel.c - carga mínima de PNGs con filtro POINT (pixel nítido).
   Sin manifiestos ni catálogos: raylib ya decodifica el PNG a GPU.
   Rutas probadas: "assets/..." (cwd = raíz) y "../assets/..." (cwd = build/). */
#include <stdio.h>
#include "raylib.h"
#include "pixel.h"

#define MAX_FLOORS 9
#define MAX_CHARS 6

static Texture2D floors[MAX_FLOORS];
static int nFloors = 0;
static Texture2D chars[MAX_CHARS];
static int nChars = 0;

static int existe(const char *p) { return FileExists(p); }

static int cargar(const char *rel, Texture2D *out)
{
    char a[256], b[256];
    snprintf(a, sizeof a, "assets/%s", rel);
    snprintf(b, sizeof b, "../assets/%s", rel);
    const char *ruta = existe(a) ? a : (existe(b) ? b : NULL);
    if (!ruta) return 0;
    Texture2D t = LoadTexture(ruta);
    if (!IsTextureValid(t)) return 0;
    SetTextureFilter(t, TEXTURE_FILTER_POINT);
    *out = t;
    return 1;
}

void pixel_init(void)
{
    char rel[64];
    /* clean_N.png (grano propio, ver tools/gen_floors.py); si falta, floor_N.png. */
    for (int i = 0; i < 7; i++) {
        snprintf(rel, sizeof rel, "floors/clean_%d.png", i);
        if (!cargar(rel, &floors[nFloors])) {
            snprintf(rel, sizeof rel, "floors/floor_%d.png", i);
            if (!cargar(rel, &floors[nFloors])) break;
        }
        nFloors++;
    }
    for (int i = 0; i < MAX_CHARS; i++) {
        snprintf(rel, sizeof rel, "characters/char_%d.png", i);
        if (!cargar(rel, &chars[nChars])) break;
        nChars++;
    }
}

void pixel_unload(void)
{
    for (int i = 0; i < nFloors; i++) UnloadTexture(floors[i]);
    for (int i = 0; i < nChars; i++) UnloadTexture(chars[i]);
    nFloors = nChars = 0;
}

int pixel_ok(void) { return nFloors > 0 && nChars > 0; }

Texture2D pixel_floor(int variant)
{
    static Texture2D vacia = { 0 };
    if (nFloors == 0) return vacia;
    int v = variant % nFloors;
    if (v < 0) v += nFloors;
    return floors[v];
}

int pixel_floor_count(void) { return nFloors; }

Texture2D pixel_char(int idx)
{
    static Texture2D vacia = { 0 };
    if (nChars == 0) return vacia;
    int v = idx % nChars;
    if (v < 0) v += nChars;
    return chars[v];
}
