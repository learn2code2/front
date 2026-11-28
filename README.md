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

Abre [localhost:5173](http://localhost:5173/) para ver la carta de navegación
a pantalla completa. WASD y las flechas mueven al personaje un puesto por
pulsación. En móvil puedes tocar los puestos visibles o usar la cruceta. Pulsa
Intro o **Entrar a la sala** para abrir el puesto seleccionado. Puedes hacer la
teoría y el taller en cualquier orden; completar ambos abre el faro y superar
su prueba abre el puente a la siguiente isla.

Las olas, el velero y sus estelas dan vida a la carta. El icono de altavoz
activa los efectos sintetizados de paso, bloqueo y entrada; el sonido está
apagado por defecto. Si el sistema prefiere movimiento reducido, la carta es
estática y la entrada a la sala es directa.

En las salas usa A/D, las flechas o los botones, y abre los cofres con E desde
su baldosa. En **Vestuario** puedes poner un nombre de usuario y combinar
tono de piel, peinado, color de pelo, atuendo y accesorio. Gira el personaje
o activa la caminata para verlo en movimiento. **Al azar** cambia el aspecto
y conserva tu nombre. El progreso y el personaje se guardan en el navegador.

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

El personaje adapta los sprites de MetroCity que usa Pixel Agents OpenCode,
con atuendos y accesorios de exploración propios de Code2Escape.

![Ficha de personaje con nombre de usuario, vista previa y equipamiento](capturas/web-vestuario.png)

[Créditos del arte y los iconos](assets/CREDITS.md).

## Verificación

```sh
npm run build
npm run lint
npm test
npx playwright install chromium
npm run test:e2e
```
