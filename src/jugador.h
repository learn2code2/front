/* jugador.h - avatar cenital 2D, animación, movimiento y pathfinding. */
#ifndef JUGADOR_H
#define JUGADOR_H

#include "comun.h"

#define MAX_CAMINO (MAPA_W * MAPA_H)

void jugador_init(void);

/* Lee la entrada (clic, WASD, flechas) del jugador local salvo que hud_chat_abierto(),
   avanza por el camino e interpola px/py/dir/fase de TODOS los jugadores activos.
   Si el jugador local llega a 'E' o 'X': hud_mensaje("Has salido del edificio") y
   vuelve a 'P'. */
void jugador_actualizar(float dt);

/* Dibuja el avatar cenital de j en su posición px/py. Se llama desde render_mundo dentro
   de BeginMode2D. No dibuja nombre ni bocadillo (eso es hud.c). */
void jugador_dibujar(const Jugador *j);

/* Dibuja el camino de depuración del jugador local (si modoDebug). */
void jugador_dibujar_camino(const Jugador *j);

/* Único punto que cambia la casilla del jugador local: llama a net_mover(x, y). */
void mover_a(int x, int y);

/* Calcula un camino hasta (x, y) y empieza a seguirlo. Devuelve 0 si no hay camino. */
int jugador_ir_a(int x, int y);

/* Camino de 4 direcciones de (x0,y0) a (x1,y1), sin incluir el origen. Devuelve su
   longitud (0 si no hay camino o origen == destino). */
int jugador_buscar_camino(int x0, int y0, int x1, int y1, int camino[][2], int max);

/* Copia las casillas que le quedan por recorrer al jugador local. Devuelve cuántas. */
int jugador_camino_actual(int camino[][2], int max);

#endif
