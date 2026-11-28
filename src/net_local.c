/* net_local.c - implementación de net.h SIN red: los cambios se aplican directamente
   al jugador local (miId = 0). Se sustituirá por net_ws.c (WebSockets + voces) sin
   tocar el resto del código. */
#include <stdio.h>
#include <string.h>
#include "raylib.h"
#include "net.h"
#include "comun.h"
#include "mapa.h"

#define DURACION_BOCADILLO 5.0

Jugador jugadores[MAX_JUGADORES];
int miId = 0;

void net_conectar(const char *nombre)
{
    Jugador *j = &jugadores[0];
    memset(j, 0, sizeof *j);
    miId = 0;
    j->activo = 1;
    j->id = 0;
    snprintf(j->nombre, sizeof j->nombre, "%s", nombre);
    mapa_aparicion(&j->x, &j->y);
    j->px = (float)j->x;
    j->py = (float)j->y;
    j->dir = 1;
}

void net_mover(int x, int y)
{
    jugadores[miId].x = x;
    jugadores[miId].y = y;
}

void net_chat(const char *texto)
{
    Jugador *j = &jugadores[miId];
    snprintf(j->bocadillo, sizeof j->bocadillo, "%s", texto);
    j->bocadilloHasta = GetTime() + DURACION_BOCADILLO;
}

void net_actualizar(void) {}
