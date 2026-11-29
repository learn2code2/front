// Asignaturas de ejemplo mientras no hay back. Los document son las plantillas de public/aula/examples.
// Se piden en tiempo de ejecución, como hace cargarPlantilla en public/aula/datos.js: así son los mismos
// archivos que copia el editor y no entran en el bundle. Vite no deja importar JSON de public/ (lo sirve
// como JS y el navegador rechaza el import), y en node no hay servidor: los tests cambian el cargador
// con setTemplateLoader para leerlos del disco. Como en el back, el árbol no lleva los document: se piden
// aparte (mockDocument), igual que GET /artifacts/{id}.
import type { ArtifactNode, SubjectSummary, SubjectTree } from '../types/db.ts'

export const PLANTILLAS = [
  'traza-acumulador', 'traza-tabla', 'pila-funciones', 'explorable-suma', 'flashcards', 'pregunta',
  'ordena-codigo', 'encuentra-bug', 'completa-hueco', 'completa-ejecuta', 'simula-burbuja',
] as const
type Plantilla = typeof PLANTILLAS[number]
type TemplateLoader = (plantilla: Plantilla) => Promise<unknown>

const fetchTemplate: TemplateLoader = async (plantilla) => {
  const response = await fetch(new URL(`/aula/examples/${plantilla}.json`, location.origin))
  if (!response.ok) throw new Error(`No se pudo cargar la plantilla ${plantilla}.`)
  return response.json()
}

let loader = fetchTemplate
const cache = new Map<Plantilla, Promise<unknown>>()

/** Cambia de dónde salen las plantillas (los tests las leen del disco). */
export function setTemplateLoader(next: TemplateLoader) {
  loader = next
  cache.clear()
}

function template(plantilla: Plantilla) {
  let found = cache.get(plantilla)
  if (!found) {
    found = loader(plantilla)
    found.catch(() => cache.delete(plantilla))
    cache.set(plantilla, found)
  }
  return found
}

interface MockSubject {
  join_code: string
  title: string
  description: string
  topics: { title: string; description: string; artifacts: Plantilla[] }[]
  /** [puesto, puesto que exige], con etiquetas "isla-puesto". */
  prerequisites: [string, string][]
}

const MOCKS: MockSubject[] = [
  {
    join_code: 'SOLO-1', title: 'Primeros pasos', description: 'Una sola isla para probar el mapa.',
    topics: [{ title: 'Acumuladores', description: 'Sumar los elementos de una lista.', artifacts: ['traza-acumulador', 'completa-hueco'] }],
    prerequisites: [],
  },
  {
    join_code: 'DUO-2', title: 'Bucles y listas', description: 'Dos islas: recorrer y usar listas.',
    topics: [
      { title: 'Bucles', description: 'El acumulador paso a paso.', artifacts: ['explorable-suma', 'ordena-codigo'] },
      { title: 'Listas y range', description: 'Índices, range y errores típicos.', artifacts: ['pregunta', 'encuentra-bug', 'flashcards'] },
    ],
    prerequisites: [],
  },
  {
    // Tres islas de tres puestos, la forma de la asignatura demo del back.
    join_code: 'TRIO-3', title: 'Introducción a la programación', description: 'Tres islas de tres puestos.',
    topics: [
      { title: 'Bucles y acumuladores', description: 'Recorrer una lista acumulando.', artifacts: ['traza-acumulador', 'ordena-codigo', 'completa-ejecuta'] },
      { title: 'Listas y range', description: 'Índices, errores y ordenación.', artifacts: ['pregunta', 'encuentra-bug', 'simula-burbuja'] },
      { title: 'Funciones', description: 'Llamadas, pila y repaso.', artifacts: ['pila-funciones', 'flashcards', 'traza-tabla'] },
    ],
    prerequisites: [],
  },
  {
    join_code: 'CUATRO-4', title: 'Programación completa', description: 'Cuatro islas de tamaños distintos y prerrequisitos.',
    topics: [
      { title: 'Calentamiento', description: 'Una sola pregunta.', artifacts: ['pregunta'] },
      { title: 'Acumuladores', description: 'Del ejemplo a escribir el código.', artifacts: ['traza-acumulador', 'explorable-suma', 'completa-hueco', 'completa-ejecuta'] },
      { title: 'Depuración', description: 'Encontrar y corregir errores.', artifacts: ['encuentra-bug', 'ordena-codigo'] },
      { title: 'Algoritmos y funciones', description: 'Ordenar, trazar y repasar.', artifacts: ['simula-burbuja', 'traza-tabla', 'pila-funciones', 'flashcards', 'pregunta', 'completa-hueco'] },
    ],
    // 2-3 dentro de su isla; 4-2 cruza islas y exige 2-1.
    prerequisites: [['2-3', '2-1'], ['4-2', '2-1']],
  },
]

// Ids como los del back: prefijo + "_" + 12 caracteres del alfabeto. Salen de un hash de la semilla
// para que sean siempre los mismos entre recargas (el progreso guardado se indexa por ellos).
const ALFABETO = 'abcdefghijkmnpqrstuvwxyz23456789'
export function mockId(prefix: string, seed: string) {
  let hash = 0x811c9dc5
  for (const char of `${prefix}:${seed}`) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0
  let id = ''
  for (let i = 0; i < 12; i++) {
    hash ^= hash << 13; hash ^= hash >>> 17; hash ^= hash << 5; hash >>>= 0
    id += ALFABETO[hash % ALFABETO.length]
  }
  return `${prefix}_${id}`
}

export const MOCK_JOIN_CODES = MOCKS.map(({ join_code }) => join_code)
const teacherId = mockId('usr', 'profe-demo')
// artifact.id → document de la plantilla, según se van construyendo los árboles.
const documents = new Map<string, unknown>()

async function build(mock: MockSubject): Promise<SubjectTree> {
  const subjectId = mockId('sub', mock.join_code)
  const artifactId = (label: string) => mockId('art', `${mock.join_code}/${label}`)
  const topics = await Promise.all(mock.topics.map(async (topic, t) => {
    const topicId = mockId('top', `${mock.join_code}/${t + 1}`)
    const artifacts = await Promise.all(topic.artifacts.map(async (plantilla, a): Promise<ArtifactNode> => {
      const label = `${t + 1}-${a + 1}`
      const document = structuredClone(await template(plantilla)) as { title?: unknown; kind?: unknown }
      const id = artifactId(label)
      // El document lleva el id del artifact, como cuando lo guarde el back.
      documents.set(id, { ...document, id })
      return {
        id, topic_id: topicId, position: a + 1, title: typeof document.title === 'string' ? document.title : plantilla,
        kind: document.kind === 'theory' ? 'theory' : 'practice',
        prerequisite_ids: mock.prerequisites.filter(([of]) => of === label).map(([, needs]) => artifactId(needs)),
        // Sin progreso: lo pone withProgress (worldRules.ts) con lo guardado en localStorage.
        progress: null, locked: false,
      }
    }))
    return { id: topicId, subject_id: subjectId, position: t + 1, title: topic.title, description: topic.description, artifacts }
  }))
  return { id: subjectId, teacher_id: teacherId, title: mock.title, description: mock.description, join_code: mock.join_code, topics }
}

/** Árbol de la asignatura con ese código ya normalizado, sin progreso, o null. */
export async function mockSubjectByJoinCode(code: string) {
  const mock = MOCKS.find(({ join_code }) => join_code === code)
  return mock ? build(mock) : null
}

/** Árbol de la asignatura con ese id, sin progreso, o null. */
export async function mockSubjectById(id: string) {
  const mock = MOCKS.find(({ join_code }) => mockId('sub', join_code) === id)
  return mock ? build(mock) : null
}

/** El document de un artifact de esa asignatura, o undefined si no está. */
export async function mockDocument(subjectId: string, artifactId: string) {
  const tree = await mockSubjectById(subjectId)
  return tree && documents.get(artifactId)
}

/** Lo que daría GET /subjects: con mocks el alumno está en todas. */
export const mockSummaries = (): SubjectSummary[] => MOCKS.map(({ join_code, title, description, topics }) => ({
  id: mockId('sub', join_code), title, description, join_code: null, topic_count: topics.length,
  artifact_count: topics.reduce((count, { artifacts }) => count + artifacts.length, 0), completed_count: null,
}))
