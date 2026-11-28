/* mapa.c - mapa de la planta baja de la EPS. */
#include <stddef.h>
#ifdef MAPA_TEST
#include <stdio.h>
#include <string.h>
#endif
#include "mapa.h"

const char *MAPA[MAPA_H] = {
    "#WW##EWW##WWW#WWW#WWW#WW#WW#WW##WW##WW##",
    "#....P...#o8o#o8o#o8o#hhhhhhhhhi..ieeee#",
    "#......f.#o9o#o9o#o9okhhqhqhqhhi..ieuuu#",
    "#www#....#ooo#ooo#oookhhrhrhrhhi..ieeeeX",
    "#wwwD....ggDgggDgggDgkhhqhqhqhhi..ieuuu#",
    "#www#....kssOOOsOOOsOkhhhhhhhhhi..ieeee#",
    "####.....kssssssssssskhhqhqhqhhi..ieuuu#",
    "#LL......kssOOOsOOsOskhhrhrhrhhi..Deeee#",
    "#........gssssssssssskhhqhqhqhhi..ieuuu#",
    "#1111....gssOOOsOOsOOghhhhhhvvhi..ieeee#",
    "#1111....gggggggggDgggGGGGDGGG##iDiiiii#",
    "#....................................f.#",
    "#...................f...............A..#",
    "#......................................#",
    "########DD####DD####DD####DD####DD######",
    "       #aaBaa#aaBaa#aaBaa#aaBaa#aaBaa#  ",
    "       #aTTTT#aTTTT#aTTTT#aTTTT#aTTTT#  ",
    "       #aaaaa#aaaaa#aaaaa#aaaaa#aaaaa#  ",
    "       #amama#amama#amama#amama#amama#  ",
    "       #aaaaa#aaaaa#aaaaa#aaaaa#aaaaa#  ",
    "       #amama#amama#amama#amama#amama#  ",
    "       #aaaaa#aaaaa#aaaaa#aaaaa#aaaaa#  ",
    "       #amama#amama#amama#amama#amama#  ",
    "       #aaaaa#aaaaa#aaaaa#aaaaa#aaaaa#  ",
    "       WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW  ",
};

typedef enum {
    SIN_ZONA, VESTIBULO, DESPACHO, SALA, SALA_GRANDE, ASEOS, PASILLO, ALA_ESTE,
    AULA_1, AULA_2, AULA_3, AULA_4, AULA_5
} Zona;

static const char *const nombres[] = {
    "", "Vestíbulo", "Despacho", "Sala", "Laboratorio de informática", "Aseos",
    "Pasillo principal", "Ala este", "Aula 1", "Aula 2", "Aula 3", "Aula 4", "Aula 5"
};

static Zona zonas[MAPA_H][MAPA_W];
static const char *carteles[MAPA_H][MAPA_W];
static int aparicion_x = 1;
static int aparicion_y = 1;

static int dentro(int x, int y)
{
    return x >= 0 && y >= 0 && x < MAPA_W && y < MAPA_H;
}

char mapa_tile(int x, int y)
{
    return dentro(x, y) ? MAPA[y][x] : T_EXTERIOR;
}

int mapa_transitable(int x, int y)
{
    switch (mapa_tile(x, y)) {
    case T_PASILLO: case T_AULA: case T_DESPACHO: case T_SALA: case T_SALA_GRANDE:
    case T_SALA_ESTE: case T_ASEOS: case T_PUERTA: case T_ENTRADA: case T_APARICION:
    case T_EMERGENCIA:
        return 1;
    default:
        return 0;
    }
}

static Zona zona_base(int x, int y)
{
    switch (mapa_tile(x, y)) {
    case T_EXTERIOR: case T_PARED: case T_VENTANAS: case T_CRISTAL: case T_CRISTAL_CLARO:
    case T_CRISTAL_ESTE: case T_PUERTA: case T_PIZARRA_IZQ:
        return SIN_ZONA;
    case T_DESPACHO: case T_ESCRITORIO: case T_SILLA_DESPACHO: return DESPACHO;
    case T_SALA: case T_SILLA_OFICINA: return SALA;
    case T_SALA_GRANDE: case T_COLUMNA: case T_BANCO: case T_BANCO_IZQ:
    case T_ORDENADOR: case T_ORDENADOR_IZQ: case T_VITRINA: return SALA_GRANDE;
    case T_SALA_ESTE: case T_PC_FRENTE: case T_BANCO_FRENTE: return ALA_ESTE;
    case T_ASEOS: return ASEOS;
    case T_ENTRADA: return VESTIBULO;
    default: break;
    }

    if (y >= 15 && y <= 23 && x >= 8 && x <= 36 && (x - 8) % 6 < 5)
        return (Zona)(AULA_1 + (x - 8) / 6);
    if (y >= 11 && y <= 13) return PASILLO;
    if (y >= 1 && y <= 10 && x >= 1 && x <= 9) return VESTIBULO;
    if (y >= 1 && y <= 9 && x >= 32) return ALA_ESTE;
    return SIN_ZONA;
}

static Zona zona_puerta(int x, int y)
{
    /* Una estancia tiene prioridad sobre una zona de circulación. */
    static const int vecinos[][2] = {{0, -1}, {1, 0}, {-1, 0}, {0, 1}};
    Zona zona_circulacion = SIN_ZONA;

    for (size_t i = 0; i < sizeof vecinos / sizeof vecinos[0]; i++) {
        int nx = x + vecinos[i][0], ny = y + vecinos[i][1];
        if (!mapa_transitable(nx, ny) || mapa_tile(nx, ny) == T_PUERTA) continue;
        Zona zona = zonas[ny][nx];
        switch (zona) {
        case DESPACHO: case SALA: case SALA_GRANDE: case ASEOS:
            return zona;
        case VESTIBULO: case PASILLO: case ALA_ESTE:
            if (zona_circulacion == SIN_ZONA) zona_circulacion = zona;
            break;
        default:
            break;
        }
    }
    return zona_circulacion;
}

void mapa_init(void)
{
    for (int y = 0; y < MAPA_H; y++) {
        for (int x = 0; x < MAPA_W; x++) {
            zonas[y][x] = zona_base(x, y);
            carteles[y][x] = NULL;
            switch (mapa_tile(x, y)) {
            case T_APARICION: aparicion_x = x; aparicion_y = y; break;
            case T_ENTRADA: carteles[y][x] = "SALIDA"; break;
            case T_EMERGENCIA: carteles[y][x] = "SALIDA DE EMERGENCIA"; break;
            default: break;
            }
        }
    }

    for (int y = 0; y < MAPA_H; y++) {
        for (int x = 0; x < MAPA_W; x++) {
            if (mapa_tile(x, y) != T_PUERTA) continue;
            if (y == 14) {
                zonas[y][x] = zonas[y + 1][x];
                if (mapa_tile(x - 1, y) != T_PUERTA)
                    carteles[y][x] = nombres[zonas[y][x]];
            } else {
                zonas[y][x] = zona_puerta(x, y);
                if (zonas[y][x] == SALA_GRANDE && y == 10)
                    carteles[y][x] = nombres[SALA_GRANDE];
            }
        }
    }
}

const char *mapa_zona(int x, int y)
{
    return dentro(x, y) ? nombres[zonas[y][x]] : nombres[SIN_ZONA];
}

void mapa_aparicion(int *x, int *y)
{
    *x = aparicion_x;
    *y = aparicion_y;
}

const char *mapa_cartel(int x, int y)
{
    return dentro(x, y) ? carteles[y][x] : NULL;
}

const char *mapa_info(int x, int y)
{
    if (mapa_tile(x, y) == T_PIZARRA_IZQ && x < 20) return "Pizarra de la sala acristalada.";
    switch (mapa_tile(x, y)) {
    case T_PIZARRA: return "Pizarra del aula.";
    case T_PIZARRA_IZQ: return "Pizarra del laboratorio.";
    case T_MESA: return "Mesa del profesor.";
    case T_PUPITRE: return "Pupitre con silla.";
    case T_SILLA_OFICINA: return "Silla de oficina ergonómica.";
    case T_ESCRITORIO: return "Escritorio del despacho con ordenador y papeles.";
    case T_SILLA_DESPACHO: return "Silla del despacho.";
    case T_BANCO: case T_BANCO_IZQ: return "Mesa de trabajo del laboratorio.";
    case T_BANCO_FRENTE: return "Mesa de trabajo de la sala acristalada.";
    case T_ORDENADOR: case T_ORDENADOR_IZQ: return "Puesto de informática.";
    case T_PC_FRENTE: return "Puesto de informática de la sala acristalada.";
    case T_VITRINA: return "Exposición de informática histórica. Monitores de tubo y teclados de los primeros ordenadores personales.";
    case T_EXTINTOR: return "Extintor de CO2. Úsalo solo si sabes cómo. Si no, avisa y evacúa.";
    case T_ALARMA: return "Pulsador de alarma de incendios.";
    default: return mapa_aviso(x, y);
    }
}

const char *mapa_aviso(int x, int y)
{
    switch (mapa_tile(x, y)) {
    case T_ESCALERA: case T_ESCALERA_DER: return "Planta 1 - próximamente";
    case T_ASCENSOR: return "No utilizar el ascensor en caso de incendio";
    default: return NULL;
    }
}

#ifdef MAPA_TEST
int main(void)
{
    int apariciones = 0;
    for (int y = 0; y < MAPA_H; y++) {
        if (MAPA[y] == NULL || strlen(MAPA[y]) != MAPA_W) {
            fprintf(stderr, "La fila %d debe medir %d casillas.\n", y, MAPA_W);
            return 1;
        }
        for (int x = 0; x < MAPA_W; x++)
            apariciones += mapa_tile(x, y) == T_APARICION;
    }
    if (apariciones != 1) {
        fprintf(stderr, "Se esperaba una aparición y se encontraron %d.\n", apariciones);
        return 1;
    }

    mapa_init();
    puts("V Vestíbulo | D Despacho | S Sala | G Laboratorio de informática | W Aseos");
    puts("P Pasillo principal | L Ala este | a–e Aulas | . Sin zona");
    for (int y = 0; y < MAPA_H; y++) {
        for (int x = 0; x < MAPA_W; x++)
            putchar(".VDSGWPLabcde"[zonas[y][x]]);
        putchar('\n');
    }
    return 0;
}
#endif
