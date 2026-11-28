/* pixel.h - capa fina de texturas pixel-art (assets/ de pixel-agents).
   Si falta un PNG o falla la carga, pixel_ok() es 0 y el render usa el
   dibujo procedural de siempre: nada se rompe. */
#ifndef PIXEL_H
#define PIXEL_H

#include "raylib.h"

void pixel_init(void);
void pixel_unload(void);

/* 1 si hay al menos 1 suelo y 1 personaje cargados. */
int pixel_ok(void);

/* Suelo 16x16 (tinteable: los PNG son patrones de grises). */
Texture2D pixel_floor(int variant);
int pixel_floor_count(void);

/* Hoja de personaje 112x96: 3 filas (down, up, right) x 7 frames de 16x32. */
Texture2D pixel_char(int idx);

#endif
