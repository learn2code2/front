# Learn2Code — Islas de la memoria

Juego educativo para aprender a programar. Cada **asignatura** (subject) es un
**archipiélago**: sus **temas** (topics) son las islas, en orden, y los **niveles**
de cada tema (artifacts) son los puestos de esa isla. El profe crea el
archipiélago en su menú y da el código de clase; el alumno lo recorre y entra
en cada puesto, que se juega con el player de `public/aula/`. El juego es solo
para PC.

![Archipiélago de una asignatura: islas, puestos y un nivel bloqueado con su motivo](capturas/web-mapa.png)

## Arrancar

El front habla con el back (FastAPI) a través de `/api`: Vite hace de proxy sin
el prefijo `/api` y con la cookie de sesión. Por defecto apunta al puerto 8000;
`API_PROXY` lo cambia. En NixOS, todo con `nix develop`:

```sh
npm ci
# el back, desde su checkout, contra su Postgres local migrada y con seed:
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/code2escape uv run uvicorn app.main:app --reload --port 8002
# el front, en otra terminal:
API_PROXY=http://localhost:8002 npm run dev -- --port 5178 --strictPort
```

Abre [localhost:5178](http://localhost:5178/). Sin sesión se ve la pantalla de título: **Entrar con Auth0** si el
back lo tiene configurado, o el acceso rápido demo: **Profe
demo**, **Alumno demo 1/2** (usuarios del seed, `POST /auth/demo`). El seed trae «Programación 1» (`sub_demo`, código
`PRG-4K7`): tres temas y nueve niveles con prerrequisitos.

Sin back, `VITE_USE_MOCKS=true npm run dev` juega como un alumno anónimo con las
asignaturas de ejemplo (`SOLO-1`, `DUO-2`, `TRIO-3`, `CUATRO-4`) y guarda el
progreso en el navegador. El menú del profe y el editor necesitan el back.

## Rutas

| Ruta | Qué hay |
| --- | --- |
| `/` | El único home, según la sesión: sin sesión, la pantalla de título a pantalla completa (el archipiélago de fondo, Auth0, login demo y «Tengo un código», que guarda el código en `/join/:código`); el profe va a `/profe`; el alumno, en el mismo marco y con su propia cabecera (Explorador y sonido, sin el menú del profe), ve sus archipiélagos (`GET /subjects`) y puede unirse con un código. |
| `/join`, `/join/:código` | Compatibilidad con los enlaces ya repartidos: `/join` lleva a `/`; `/join/:código` es el home entrando directamente con ese código. |
| `/profe` | Menú del profe, en el mismo marco que la portada (el archipiélago de fondo y la cabecera flotante): sus asignaturas (copiar el código, ver el mapa, abrirla) y crear una nueva. Sin sesión de profe (o al salir) se vuelve a la portada. |
| `/profe/:subjectId` | Una asignatura: título, descripción, código de clase (copiar), borrar; sus temas (crear, renombrar, subir/bajar, borrar) y, en cada tema, sus niveles (crear vacío o desde una plantilla, renombrar, subir/bajar, mover a otro tema, prerrequisitos, **Editar contenido**, borrar). **Ver archipiélago** abre el mapa sin bloqueos. |
| `/w/:subjectId` | El archipiélago (`GET /subjects/:id`): un tema = una isla, un artifact = un puesto. |
| `/w/:subjectId/:artifactId` | La sala de un puesto: el document llega con `GET /artifacts/:id`. |
| `/editor?subject=…&artifact=…` | El editor de contenidos abierto en ese nivel. |

**Bloqueos**: solo bloquean los prerrequisitos de cada nivel. Todas las islas se
pueden recorrer y los puentes nunca se cierran; un puesto bloqueado enseña su
candado y qué nivel falta («Antes completa el puesto 1-1…»). El back lo decide
(`locked` en el árbol, 403 `artifact_locked` al pedir el document) y
`src/game/worldRules.ts` lo explica. El profe dueño no tiene bloqueos.

| Archivo | Qué hace |
| --- | --- |
| `src/services/worldApi.ts` | Lo que usa el juego (asignaturas, árbol, artifact, progreso), con mocks. |
| `src/services/teacherApi.ts` | Lo que solo hace el profe y los mensajes de error en castellano. |
| `src/game/worldRules.ts` | Etiquetas, orden y motivos de bloqueo. |
| `src/game/worldLayout.ts` | El archipiélago procedural que sale del árbol. |
| `src/pages/TeacherPage.tsx` | El menú del profe. |
| `src/pages/DynamicMap.tsx` | El mapa: WASD o flechas para moverse, Intro para entrar. |

En **Vestuario** puedes poner un nombre de usuario y combinar tono de piel,
peinado, color de pelo, atuendo y accesorio; se guarda en el navegador. El icono
de altavoz activa los efectos de sonido (apagados por defecto).

## Editor de contenidos

Desde el menú del profe, **Editar contenido** abre `/editor?subject=…&artifact=…`: el editor carga
ese nivel (`GET /artifacts/:id`) y guarda solo (`PUT /artifacts/:id`, con el indicador de guardado y
deshacer). A la izquierda están los niveles de la asignatura por isla, para cambiar de uno a otro, y
«+ Nivel» crea uno en ese tema (plantilla, lienzo en blanco o IA). Los temas, el orden, mover niveles
y los prerrequisitos se cambian en el menú del profe; «← Menú del profe» vuelve a él. Cada artifact es
un documento JSON (`classroom-artifact/1`, ver `ARTIFACT_SPEC.md`) que dibuja un único player.

| Ruta | Qué hay |
| --- | --- |
| `public/aula/schema/` | catálogo de objetos, validador y estado en cada paso |
| `public/aula/player/` | `player.html`: pinta cualquier artifact (en un iframe) |
| `public/aula/editor/` | el editor: niveles, lienzo, paleta, inspector, pasos, reglas e IA |
| `public/aula/datos.js` | las llamadas del editor al back |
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

![Menú del profe: una asignatura con su código de clase, sus temas y sus niveles](capturas/web-profe.png)

### Vestuario

El personaje adapta los sprites de MetroCity que usa Pixel Agents OpenCode,
con atuendos y accesorios de exploración propios de Learn2Code.

![Ficha de personaje con nombre de usuario, vista previa y equipamiento](capturas/web-vestuario.png)

[Créditos del arte y los iconos](assets/CREDITS.md).

## Verificación

```sh
npm run build
npm run lint
npm test
```
