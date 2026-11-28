// Catálogo de objetos del formato classroom-artifact/1 (ARTIFACT_SPEC.md §3).
// Es la fuente única: de aquí salen el validador, el inspector del editor,
// la paleta y la descripción del formato que se le da a la IA.
//
// Tipos de propiedad (kind):
//   texto · markdown · codigo · numero · entero · bool · enum · ref · lista · json

export const FORMATO = 'classroom-artifact/1';

export const LAYOUTS = {
  simple: { zonas: ['main'], uso: 'Texto, preguntas sueltas' },
  'code-state': { zonas: ['left', 'right', 'bottom'], uso: 'left: código · right: estado (variables, arrays, consola) · bottom: notas, preguntas' },
  'two-columns': { zonas: ['left', 'right', 'bottom'], uso: 'Comparaciones, código + consola' },
  card: { zonas: ['center'], uso: 'Flashcards' },
};

export const EMPHASIS = ['normal', 'highlighted', 'dimmed', 'correct', 'error'];

// Propiedades comunes a todos los objetos.
export const COMUNES = [
  { name: 'visible', kind: 'bool', default: true, label: 'Visible' },
  { name: 'emphasis', kind: 'enum', options: EMPHASIS, default: 'normal', label: 'Resalte' },
];

// Propiedades comunes a los interactivos.
const INTERACTIVAS = [
  { name: 'prompt', kind: 'markdown', label: 'Enunciado' },
  { name: 'correctFeedback', kind: 'texto', label: 'Mensaje si acierta' },
  { name: 'hints', kind: 'lista', label: 'Pistas propias', ayuda: '[{ "level": 1, "text": "…" }]' },
  { name: 'knownErrors', kind: 'lista', label: 'Errores esperados', ayuda: '[{ "answer"|"line": …, "misconception": "id-kebab", "feedback": "…" }]' },
];

export const CATALOGO = {
  // --- básicos ---
  title: {
    familia: 'basico', nombre: 'Título', fase: 1,
    props: [{ name: 'content', kind: 'texto', label: 'Texto', default: 'Título' }],
  },
  text: {
    familia: 'basico', nombre: 'Texto', fase: 1,
    props: [{ name: 'content', kind: 'markdown', label: 'Texto', default: 'Escribe aquí la explicación.' }],
  },
  note: {
    familia: 'basico', nombre: 'Nota', fase: 1,
    props: [
      { name: 'content', kind: 'markdown', label: 'Texto', default: 'Una nota.' },
      { name: 'variant', kind: 'enum', options: ['info', 'hint', 'warning', 'success'], default: 'info', label: 'Tipo' },
    ],
  },
  image: {
    familia: 'basico', nombre: 'Imagen', fase: 3,
    props: [{ name: 'asset', kind: 'texto', label: 'Asset', default: '' }, { name: 'alt', kind: 'texto', label: 'Texto alternativo', default: '' }],
  },
  arrow: {
    familia: 'basico', nombre: 'Flecha', fase: 3,
    props: [{ name: 'from', kind: 'texto', label: 'Desde', default: '' }, { name: 'to', kind: 'texto', label: 'Hasta', default: '' }],
  },

  // --- programación ---
  code: {
    familia: 'programacion', nombre: 'Código', fase: 1,
    props: [
      { name: 'source', kind: 'codigo', label: 'Código', default: 'total = 0\nfor n in [1, 2, 3]:\n    total += n\nprint(total)', ayuda: 'Huecos: {{id_del_blank}}' },
      { name: 'activeLine', kind: 'entero', label: 'Línea activa', default: null, nullable: true },
      { name: 'annotations', kind: 'lista', label: 'Anotaciones', default: [], ayuda: '[{ "line": 3, "text": "…" }]' },
      { name: 'bindings', kind: 'lista', label: 'Enlaces', default: [], ayuda: '[{ "name": "total", "object": "v1" }]' },
      { name: 'output', kind: 'ref', label: 'Consola de salida', default: null, nullable: true, refTipo: 'console' },
      { name: 'tests', kind: 'lista', label: 'Tests', default: [], ayuda: '[{ "inputs": [{ "name": "x", "value": 1 }], "expected": "…" }]' },
    ],
  },
  variable: {
    familia: 'programacion', nombre: 'Variable', fase: 1,
    props: [
      { name: 'name', kind: 'texto', label: 'Nombre', default: 'total' },
      { name: 'value', kind: 'json', label: 'Valor', default: null, nullable: true },
      { name: 'dataType', kind: 'texto', label: 'Tipo de dato', default: null, nullable: true },
    ],
  },
  array: {
    familia: 'programacion', nombre: 'Array', fase: 1,
    props: [
      { name: 'name', kind: 'texto', label: 'Nombre', default: 'datos' },
      { name: 'values', kind: 'lista', label: 'Valores', default: [3, 1, 4] },
      { name: 'pointers', kind: 'lista', label: 'Punteros', default: [], ayuda: '[{ "name": "i", "index": 0 }]' },
      { name: 'highlighted', kind: 'lista', label: 'Celdas resaltadas', default: [], ayuda: '[0, 2]' },
    ],
  },
  console: {
    familia: 'programacion', nombre: 'Consola', fase: 2,
    props: [{ name: 'lines', kind: 'lista', label: 'Líneas', default: [] }],
  },
  stack: {
    familia: 'programacion', nombre: 'Pila de llamadas', fase: 2,
    props: [{ name: 'frames', kind: 'lista', label: 'Marcos', default: [{ function: '<módulo>', variables: [] }], ayuda: '[{ "function": "doble", "variables": [{ "name": "x", "value": 4 }] }] · el último es la cima' }],
  },
  trace_table: {
    familia: 'programacion', nombre: 'Tabla de traza', fase: 2,
    props: [
      { name: 'columns', kind: 'lista', label: 'Columnas', default: ['i', 'total'], ayuda: 'Nombres de variables: al generar los pasos se rellenan solas' },
      { name: 'rows', kind: 'lista', label: 'Filas', default: [], ayuda: '[[0, 0], [1, 5]]' },
    ],
  },

  // --- interactivos ---
  choice: {
    familia: 'interactivo', nombre: 'Opciones', fase: 1, interactivo: true,
    props: [
      ...INTERACTIVAS.map((p) => (p.name === 'prompt' ? { ...p, default: '¿Cuál es la respuesta?' } : p)),
      { name: 'multiple', kind: 'bool', label: 'Varias correctas', default: false },
      {
        name: 'options', kind: 'lista', label: 'Opciones',
        default: [{ id: 'a', text: 'Correcta', correct: true }, { id: 'b', text: 'Incorrecta', misconception: 'misconception-id', feedback: 'Por qué no.' }],
        ayuda: '[{ "id", "text", "correct"?: true, "misconception"?, "feedback"? }]',
      },
    ],
  },
  blank: {
    familia: 'interactivo', nombre: 'Hueco', fase: 2, interactivo: true,
    props: [
      ...INTERACTIVAS,
      { name: 'in', kind: 'ref', label: 'Dentro del código', default: null, nullable: true, refTipo: 'code' },
      { name: 'accepted', kind: 'lista', label: 'Respuestas aceptadas', default: ['respuesta'] },
      { name: 'check', kind: 'enum', options: ['text', 'run'], default: 'text', label: 'Corrección' },
    ],
  },
  parsons: {
    familia: 'interactivo', nombre: 'Ordenar código', fase: 2, interactivo: true,
    props: [
      ...INTERACTIVAS.map((p) => (p.name === 'prompt' ? { ...p, default: 'Ordena las líneas.' } : p)),
      { name: 'lines', kind: 'lista', label: 'Líneas', default: [{ id: 'l1', text: 'total = 0', indent: 0 }, { id: 'l2', text: 'print(total)', indent: 0 }], ayuda: '[{ "id", "text", "indent" }]' },
      { name: 'distractors', kind: 'lista', label: 'Distractores', default: [], ayuda: '[{ "id", "text", "misconception" }]' },
      { name: 'solutions', kind: 'lista', label: 'Soluciones', default: [['l1', 'l2']], ayuda: '[["l1", "l2"]]' },
      { name: 'checkIndent', kind: 'bool', label: 'Comprobar sangría', default: true },
    ],
  },
  find_bug: {
    familia: 'interactivo', nombre: 'Encuentra el bug', fase: 2, interactivo: true,
    props: [
      ...INTERACTIVAS.map((p) => (p.name === 'prompt' ? { ...p, default: 'Haz clic en la línea que tiene el error.' } : p)),
      { name: 'in', kind: 'ref', label: 'En el código', default: null, refTipo: 'code' },
      { name: 'bugLine', kind: 'entero', label: 'Línea del bug', default: 1 },
      { name: 'fix', kind: 'json', label: 'Arreglo', default: null, nullable: true, ayuda: '{ "accepted": ["…"], "check": "text" }' },
    ],
  },
  flashcard: {
    familia: 'interactivo', nombre: 'Flashcard', fase: 2, interactivo: true,
    props: [
      { name: 'front', kind: 'markdown', label: 'Anverso', default: 'Pregunta' },
      { name: 'back', kind: 'markdown', label: 'Reverso', default: 'Respuesta' },
      { name: 'selfAssessment', kind: 'bool', label: 'Autoevaluación', default: true },
    ],
  },
  control: {
    familia: 'interactivo', nombre: 'Control', fase: 2,
    props: [
      { name: 'variant', kind: 'enum', options: ['slider', 'number', 'text', 'number_list', 'button'], default: 'number_list', label: 'Tipo' },
      { name: 'label', kind: 'texto', label: 'Etiqueta', default: 'Cambia el valor' },
      { name: 'target', kind: 'ref', label: 'Objetivo', default: null, nullable: true },
      { name: 'min', kind: 'numero', label: 'Mínimo', default: 0, nullable: true },
      { name: 'max', kind: 'numero', label: 'Máximo', default: 10, nullable: true },
    ],
  },
  simulation: {
    familia: 'interactivo', nombre: 'Simula el algoritmo', fase: 2, interactivo: true,
    props: [
      ...INTERACTIVAS.map((p) => (p.name === 'prompt' ? { ...p, default: 'Ordena el array como lo haría el algoritmo: haz clic en dos celdas para intercambiarlas.' } : p)),
      { name: 'on', kind: 'ref', label: 'Array', default: null, refTipo: 'array' },
      { name: 'operations', kind: 'lista', label: 'Operaciones', default: ['swap'] },
      { name: 'verifier', kind: 'enum', options: ['bubble_sort', 'selection_sort', 'insertion_sort', 'expected_states'], default: 'bubble_sort', label: 'Algoritmo' },
      { name: 'states', kind: 'lista', label: 'Estados válidos (expected_states)', default: [], ayuda: '[[3,1,2], [1,3,2], [1,2,3]]' },
    ],
  },
  deck: {
    familia: 'interactivo', nombre: 'Mazo de repaso', fase: 2, interactivo: true,
    props: [
      { name: 'cards', kind: 'lista', label: 'Tarjetas', default: [
        { id: 'c1', front: '¿Qué números produce `range(3)`?', back: '`0, 1, 2`: el final no se incluye.', options: [{ id: 'a', text: '0, 1, 2', correct: true }, { id: 'b', text: '1, 2, 3' }, { id: 'c', text: '0, 1, 2, 3' }] },
        { id: 'c2', front: '`len([4, 8, 15])` vale 3.', back: 'Cuenta elementos, no el último índice.', options: [{ id: 'v', text: 'Verdadero', correct: true }, { id: 'f', text: 'Falso' }] },
        { id: 'c3', front: '¿Qué devuelve una función sin `return`?', back: '`None`' },
      ], ayuda: '[{ "id", "front", "back", "options"?: [{ "id", "text", "correct"? }], "concept"? }]' },
      { name: 'shuffle', kind: 'bool', label: 'Barajar', default: true },
      { name: 'repeatFailed', kind: 'bool', label: 'Repetir las falladas al final', default: true },
    ],
  },
};

export const FAMILIAS = { basico: 'Básicos', programacion: 'Programación', interactivo: 'Interactivos' };

export const EVENTOS_REGLA = ['answer', 'press', 'change', 'enter_step', 'enter_screen', 'hint_requested'];
export const ACCIONES_REGLA = ['show', 'hide', 'set', 'highlight', 'go_to_step', 'go_to_screen', 'next', 'run', 'generate_trace', 'give_hint', 'complete'];

/** Todas las propiedades válidas de un tipo (sin id/type/zone). */
export const propsDe = (tipo) => [...COMUNES, ...(CATALOGO[tipo]?.props ?? [])];

/** Objeto nuevo con los valores por defecto de su tipo. */
export function objetoNuevo(tipo, id, zona) {
  const o = { id, type: tipo };
  if (zona) o.zone = zona;
  for (const p of CATALOGO[tipo].props) if (p.default !== undefined) o[p.name] = structuredClone(p.default);
  return o;
}

export const esInteractivo = (tipo) => !!CATALOGO[tipo]?.interactivo;
