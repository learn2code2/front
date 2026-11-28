# Créditos de `assets/`

Los PNG de esta carpeta vienen del proyecto hermano
[pixel-agents-opencode](../..) (`dist/assets/`), que a su vez usa:

- **Personajes**: pack gratuito
  [Metro City TopDown Character](https://jik-a-4.itch.io/metrocity-free-topdown-character)
  de [JIK-A-4](https://jik-a-4.itch.io/) (`characters/char_*.png`).
- **Mobiliario de oficina**: [Office Interior Tileset (16x16)](https://donarg.itch.io/officetileset)
  de [Donarg](https://donarg.itch.io/) (carpeta `furniture/`, previa
  conversión a PNGs individuales + `manifest.json` por pieza).

El juego solo usa directamente `characters/` (pixel-agents) y `floors/clean_*.png`
(grano propio generado con `tools/gen_floors.py`, ver `src/pixel.c`); el resto
(`walls/`, `carpets/`, `furniture/`, `pets/`, `floors/floor_*.png`) se conserva
como reserva para futuras fases. Si publicas el juego, revisa las licencias de
esos packs y mantén esta atribución.
