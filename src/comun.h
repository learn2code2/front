/* comun.h - tipos y constantes compartidos por todos los módulos (versión 2D cenital). */
#ifndef COMUN_H
#define COMUN_H

/* Tamaño del mapa en casillas */
#define MAPA_W 40
#define MAPA_H 25

/* Proyección 2D cenital ortogonal: cada casilla mide TILE_SIZE x TILE_SIZE píxeles */
#define TILE_SIZE 48

/* Tipos de casilla (caracteres de MAPA, ver mapa.c) */
#define T_EXTERIOR       ' '
#define T_PARED          '#'
#define T_VENTANAS       'W'
#define T_PASILLO        '.'
#define T_AULA           'a'
#define T_DESPACHO       'o'
#define T_SALA           's'
#define T_SALA_GRANDE    'h'
#define T_CRISTAL        'G'
#define T_CRISTAL_CLARO  'g'
#define T_ORDENADOR      'p'
#define T_BANCO          'b'
#define T_VITRINA        'v'
#define T_COLUMNA        'c'
#define T_ASEOS          'w'
#define T_PUERTA         'D'
#define T_ENTRADA        'E'
#define T_EMERGENCIA     'X'
#define T_ESCALERA       'S'
#define T_ASCENSOR       'L'
#define T_APARICION      'P'
#define T_PIZARRA        'B'
#define T_MESA           'T'
#define T_PUPITRE        'm'
#define T_SILLA_OFICINA  'O'
#define T_EXTINTOR       'f'
#define T_ALARMA         'A'
#define T_PIZARRA_IZQ    'k'
#define T_ORDENADOR_IZQ  'q'
#define T_BANCO_IZQ      'r'
#define T_CRISTAL_ESTE   'i'
#define T_SALA_ESTE      'e'
#define T_PC_FRENTE      'u'
#define T_BANCO_FRENTE   'n'
#define T_ESCRITORIO     '8'
#define T_SILLA_DESPACHO '9'
#define T_ESCALERA_DER   '1'   /* escalera que mira a +x y sube hacia -x */

#define MAX_JUGADORES 64

typedef struct {
    /* Estado "de red" (lo que se sincronizará con el servidor) */
    int activo, id, x, y;
    char nombre[32];
    char voz[32];
    char bocadillo[128];
    double bocadilloHasta;   /* GetTime() hasta el que se muestra el bocadillo */
    /* Estado visual local (no se envía por red; lo gestiona jugador.c) */
    float px, py;            /* posición interpolada, en casillas (float) */
    int dir;                 /* 0 = +x (E), 1 = +y (S), 2 = -x (O), 3 = -y (N) */
    float fase;              /* fase de la animación de andar; 0 = quieto */
} Jugador;

extern Jugador jugadores[MAX_JUGADORES];
extern int miId;             /* índice del jugador local en jugadores[] */

/* Vista de depuración (--debug): casillas transitables, camino de prueba, etc. */
extern int modoDebug;

#endif
