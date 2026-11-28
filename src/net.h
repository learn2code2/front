/* net.h - capa de red. Ahora: net_local.c (sin red). Más adelante: net_ws.c. */
#ifndef NET_H
#define NET_H

/* Da de alta al jugador local (miId) en jugadores[] en la casilla de aparición. */
void net_conectar(const char *nombre);

/* Pide mover al jugador local a la casilla (x, y). */
void net_mover(int x, int y);

/* Envía un mensaje de chat: aparece como bocadillo sobre el jugador local. */
void net_chat(const char *texto);

/* Procesa mensajes pendientes (una vez por frame). */
void net_actualizar(void);

#endif
