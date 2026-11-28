/* hud.h - cámara, HUD, minimapa, interacción (E), mensajes y chat local. */
#ifndef HUD_H
#define HUD_H

#include "raylib.h"

void hud_init(void);

/* Fija el zoom inicial de la cámara (clamped entre ZOOM_MIN y ZOOM_MAX). */
void hud_fijar_zoom(float zoom);

/* Cámara que sigue al jugador local con suavizado, zoom con la rueda (0.5x - 2x),
   tecla E, avisos de proximidad y caja de chat (Enter -> net_chat). */
void hud_actualizar(float dt);

Camera2D hud_camara(void);

/* 1 si el punto en pantalla cae sobre el minimapa. */
int hud_sobre_minimapa(Vector2 pos);

/* Dibuja en espacio de pantalla (fuera de BeginMode2D): nombres y bocadillos de todos
   los jugadores activos, zona, casilla, controles, minimapa, textos de info, mensajes
   y caja de chat. */
void hud_dibujar(void);

/* Muestra un mensaje centrado durante 'segundos'. */
void hud_mensaje(const char *texto, float segundos);

/* 1 mientras la caja de chat está abierta (el resto del juego no debe leer teclas). */
int hud_chat_abierto(void);

#endif
