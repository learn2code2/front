"""Genera assets/floors/clean_*.png (16x16): grano pixel-art propio y sutil.

Fondo blanco con detalles gris claro; en el juego se dibuja encima del color
de zona con tinte blanco semitransparente (ver dibujar_suelo en render.c):
el blanco no aporta nada y los grises dan textura sin embarrar la paleta.
Solo stdlib (zlib + struct), sin dependencias.
"""
import struct
import zlib
import os

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                   'assets', 'floors')
W = H = 16
BLANCO = (255, 255, 255, 255)


def png(path, px):
    raw = b''.join(b'\x00' + b''.join(bytes(p) for p in row) for row in px)
    ihdr = struct.pack('>IIBBBBB', W, H, 8, 6, 0, 0, 0)
    def chunk(t, d):
        c = t + d
        return struct.pack('>I', len(d)) + c + struct.pack('>I', zlib.crc32(c))
    data = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr)
            + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b''))
    with open(path, 'wb') as f:
        f.write(data)


def base():
    return [[BLANCO for _ in range(W)] for _ in range(H)]


def moteado(px, paso=29, gris=(236, 236, 236, 255)):
    for y in range(H):
        for x in range(W):
            if (x * 7 + y * 13) % paso == 0:
                px[y][x] = gris


def borde(px, gris=(232, 232, 232, 255)):
    for i in range(W):
        px[i][W - 1] = gris
        px[H - 1][i] = gris


# 0 pasillo: rejilla de junta + moteado mínimo
p = base(); borde(p); moteado(p, 37); png(f'{OUT}/clean_0.png', p)
# 1 aula (madera): vetas horizontales cada 4 + juntas verticales alternas
p = base()
for y in range(H):
    if y % 4 == 3:
        for x in range(W):
            p[y][x] = (231, 231, 231, 255)
g = 0
for y0 in range(0, H, 4):
    x = (g * 5 + 3) % W
    for y in range(y0, min(y0 + 4, H)):
        p[y][x] = (233, 233, 233, 255)
    g += 1
png(f'{OUT}/clean_1.png', p)
# 2 despacho: lamas verticales cada 5
p = base()
for x in range(W):
    if x % 5 == 4:
        for y in range(H):
            p[y][x] = (232, 232, 232, 255)
moteado(p, 41)
png(f'{OUT}/clean_2.png', p)
# 3 sala: cruz central sutil
p = base()
for i in range(W):
    p[7][i] = (230, 230, 230, 255)
    p[i][7] = (230, 230, 230, 255)
moteado(p, 43)
png(f'{OUT}/clean_3.png', p)
# 4 laboratorio (baldosa): rejilla completa
p = base(); borde(p); moteado(p, 31)
png(f'{OUT}/clean_4.png', p)
# 5 sala este: rejilla más fina
p = base(); borde(p, (236, 236, 236, 255))
png(f'{OUT}/clean_5.png', p)
# 6 aseos: mosaico 4px
p = base()
for y in range(H):
    for x in range(W):
        if x % 4 == 3 or y % 4 == 3:
            p[y][x] = (226, 226, 226, 255)
png(f'{OUT}/clean_6.png', p)
print('clean_0..6.png OK en', OUT)
