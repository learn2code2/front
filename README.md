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

Las olas, el velero y sus estelas dan vida a la carta. Una rosa de los vientos,
dos islotes y unos bajíos rematan los márgenes del mar en pantallas panorámicas.
El icono de altavoz activa los efectos sintetizados de paso, bloqueo y entrada;
el sonido está apagado por defecto. Si el sistema prefiere movimiento reducido,
la carta es estática y la entrada a la sala es directa.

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

## Editor de contenidos

En [localhost:5173/editor](http://localhost:5173/editor) (enlace **Editor** de la cabecera) el profe crea
asignaturas, temas y artifacts sin escribir HTML ni código. Cada artifact es un documento JSON
(`classroom-artifact/1`, ver `ARTIFACT_SPEC.md`) que dibuja un único player.

| Ruta | Qué hay |
| --- | --- |
| `public/aula/schema/` | catálogo de objetos, validador y estado en cada paso |
| `public/aula/player/` | `player.html`: pinta cualquier artifact (en un iframe) |
| `public/aula/editor/` | el editor: árbol, lienzo, paleta, inspector, pasos, reglas e IA |
| `public/aula/examples/` | artifacts de ejemplo, que también son las plantillas |
| `src/pages/EditorPage.tsx` | la ruta `/editor` dentro de la app |

- Doble clic en el lienzo para editar textos, código y opciones; arrastrar para mover entre zonas.
- Modo grabación: elige un paso en la tira inferior y lo que cambies se guarda como cambio de ese paso.
- «Probar como alumno» abre el player en modo vista previa y muestra los eventos que recibiría la plataforma.
- A la derecha, un chat con la IA: responde dudas, propone cambios sobre el artifact o el objeto seleccionado
  y crea artifacts nuevos. Las propuestas se ven en el lienzo antes de aceptarlas.
- «☰ Propiedades» abre el panel con todas las propiedades del objeto seleccionado.
- «⟳ Generar pasos desde el código» ejecuta el código de verdad (Python con Pyodide, en un Web Worker)
  y crea un paso por línea con los valores reales: variables, arrays, consola, tabla de traza y pila.
- Plantillas de teoría: traza animada con pregunta, traza con tabla, pila de llamadas y explicación
  explorable (el alumno cambia los datos y el código se vuelve a ejecutar).
- Plantillas de práctica: predice y ejecuta, ordenar código, encontrar el bug, completar el hueco
  (también comprobado ejecutando tests) y simular un algoritmo de ordenación a mano.
- Repaso tipo Vaia (`deck`): tarjetas con opciones, verdadero/falso o para girar; las falladas vuelven al final.
- **Narración con ElevenLabs:** en las propiedades del artifact, «🎙 Generar audio con ElevenLabs» crea el
  audio de la narración de cada paso y del texto de cada pantalla (⚙ Voz para elegir la voz). El
  alumno pulsa «🗣 Escuchar» y la teoría se le lee al avanzar; lo que no tiene audio generado se lee con
  la voz del navegador. El audio se guarda en IndexedDB por hash del texto: solo se regenera si cambia.
- **Mapa del juego** (botón en el árbol del editor): elige qué artifact aparece en cada estación del
  archipiélago (Teoría, Taller y Faro de cada isla). En la sala, el alumno juega ese artifact y, al
  completarlo, la estación queda superada y el mapa avanza como siempre. Las estaciones sin artifact
  muestran el minijuego original, que también se puede abrir con el botón «Minijuego».
  Lo comparten el editor y el juego a través de `public/aula/datos.js` y `src/services/aula.ts`.
- Lo creado se guarda en el `localStorage` del navegador hasta que exista la API del back.

### 📊 Mi clase y chat con los alumnos

- En el editor, la pestaña **📊 Mi clase** muestra el mapa de la clase (cada estación en verde, ámbar
  o rojo), los alumnos que hay que revisar y su ficha. **✦ Resumir la clase** pide a la IA los
  patrones, los alumnos a revisar y acciones («Crear refuerzo» lleva el encargo al chat del
  contenido). En la ficha de cada alumno está el chat con él y **✦ Redactar con IA**: un borrador
  que el profe edita antes de enviar. A la IA solo le llegan seudónimos.
- En el juego, el botón **📬 Profe** abre el chat del alumno; desde una sala, la pregunta lleva su
  contexto («Sala 1-2»).
- De momento la clase es **simulada** (`GET /ai/demo/class-results` del back) y los mensajes se
  guardan en este navegador (`public/aula/chat.js`), con un selector «Demo · eres» en vez de login.
  El contrato de las tablas y rutas reales está en `back/docs/ACTIVITY_AND_CHAT.md`.

### IA y voz: necesitan el back

El chat (OpenAI) y la narración (ElevenLabs) los llama el back; las claves solo están en `back/.env`
(`OPENAI_API_KEY`, `ELEVEN_LABS_KEY`) y el navegador nunca las ve. En desarrollo, Vite redirige `/api/*`
al back (`vite.config.ts`; otra dirección con `BACK_URL=...`).

```sh
cd back && uv run python -m uvicorn app.main:app --reload   # http://localhost:8000
cd front && npm run dev                                      # http://localhost:5173/editor
```

En el editor, ⚙ (chat) y «⚙ Voz» (narración) muestran si el back está conectado y configurado.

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
