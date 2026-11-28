/* render.h - dibujo cenital 2D ortogonal del mundo (dentro de BeginMode2D). */
#ifndef RENDER_H
#define RENDER_H

#include "raylib.h"

void render_init(void);

/* Dibuja suelo, sombras, paredes, cristales, mobiliario, jugadores y carteles en vista
   cenital 2D ortogonal. Se llama entre BeginMode2D y EndMode2D. Con modoDebug muestra
   las casillas transitables y el camino del jugador local. */
void render_mundo(void);

/* Coordenadas de mundo (píxeles, antes de la cámara) del centro de la casilla (x, y).
   Acepta casillas fraccionarias para posiciones interpoladas. */
Vector2 casilla_a_mundo(float x, float y);

/* Inversa: punto de mundo -> casilla en coordenadas fraccionarias. Usar floorf(+0.5f)
   para obtener la casilla entera. */
Vector2 mundo_a_casilla(Vector2 mundo);

#endif
