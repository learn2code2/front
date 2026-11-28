/* mapa.h - datos del mapa de la planta baja de la EPS. */
#ifndef MAPA_H_
#define MAPA_H_

#include "comun.h"

extern const char *MAPA[MAPA_H];

void mapa_init(void);

/* Carácter de la casilla; T_EXTERIOR si está fuera del mapa. 'P' se devuelve como 'P'. */
char mapa_tile(int x, int y);

/* 1 si se puede andar por la casilla (. a o s h e w D E P X), 0 si no o si está fuera. */
int mapa_transitable(int x, int y);

/* Nombre de la zona para el HUD: "Vestíbulo", "Aula 3", "Pasillo principal"... */
const char *mapa_zona(int x, int y);

/* Posición de aparición del jugador (la casilla 'P'). */
void mapa_aparicion(int *x, int *y);

/* Texto del cartel flotante de la casilla ("SALIDA", "Aula 3"...) o NULL si no tiene. */
const char *mapa_cartel(int x, int y);

/* Texto informativo al pulsar E junto a la casilla (pizarra, mesa, extintor, alarma,
   ascensor, escalera) o NULL si la casilla no es interactiva. */
const char *mapa_info(int x, int y);

/* Aviso automático al acercarse (escalera: "Planta 1 - próximamente", ascensor: "No
   utilizar el ascensor en caso de incendio") o NULL. */
const char *mapa_aviso(int x, int y);

#endif
