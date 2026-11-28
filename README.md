# Code2Escape — Islas de la memoria

Juego educativo local para aprender cómo se recorre un array. Explora tres
islas pixel art, construye un puente de memoria y resuelve nueve salas de
teoría, taller y examen.

![Carta de navegación: tres islas, nueve puestos y cruceta de movimiento](capturas/web-mapa.png)

## Jugar

Con Node.js 24 y npm:

```sh
npm ci
npm run dev
```

Abre [localhost:5173](http://localhost:5173/). En el mapa, cada pulsación de
WASD, las flechas o la cruceta mueve al personaje a un puesto vecino. Pulsa
Intro o **Entrar a la sala** para abrir el puesto seleccionado. Puedes hacer la
teoría y el taller en cualquier orden; completar ambos abre el faro y superar
su prueba abre el puente a la siguiente isla.

En las salas usa A/D, las flechas o los botones, y abre los cofres con E desde
su baldosa. En **Vestuario** puedes cambiar el tono de piel, el atuendo y el
pelo, girar la vista o probar una combinación al azar. El progreso y el
personaje se guardan en el navegador.

Cada isla trabaja un tema: suma, filtros o paridad. **Predice** el resultado,
**ejecuta** el código de golpe o paso a paso, **investiga** el estado de las
variables en los cofres y **modifica** el programa. En el taller puedes
arrastrar cubos al puente de memoria, ordenar bloques, cambiar operadores
y escribir código. Los cubos y bloques también se pueden colocar sin arrastrar.

El editor admite un subconjunto de JavaScript (`let`, `for`, `if`,
operaciones y acceso a `datos`). Un intérprete acotado comprueba varias
entradas sin ejecutar código en el entorno de la página. Los exámenes son
actividades locales de práctica.

## Capturas

| Archivo de memoria | Taller de puentes |
| --- | --- |
| ![Sala de teoría con el array, los cofres y la bitácora PRIMM](capturas/web-sala.png) | ![Reto de colocar cubos en las casillas del puente](capturas/web-taller.png) |

### Vestuario

![Vista previa del personaje con controles de piel, atuendo y pelo](capturas/web-vestuario.png)

[Créditos del arte y los iconos](assets/CREDITS.md).

## Verificación

```sh
npm run build
npm run lint
npm test
npx playwright install chromium
npm run test:e2e
```
