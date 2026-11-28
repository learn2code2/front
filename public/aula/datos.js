// Datos de la plataforma mientras no existe el back: asignatura → temas → artifacts,
// y qué artifact aparece en cada estación del mapa del juego. Los comparten el editor
// (public/aula/editor) y el juego (src/services/aula.ts), a través del localStorage.
// Cuando exista la API (DATA_MODEL.md), estas funciones serán llamadas a ella.
import { PLANTILLAS } from './examples/index.js';

export const CLAVE = 'mvp-editor.datos';
export const CLAVE_MUNDO = 'aula:v1:mundo';

// Islas y estaciones del mapa. El juego escribe las reales en CLAVE_MUNDO al arrancar;
// esto es solo por si el editor se abre suelto.
export const MUNDO_POR_DEFECTO = [1, 2, 3].map((id) => ({
  id, name: `Isla ${id}`,
  rooms: [{ id: `${id}-1`, name: 'Teoría', kind: 'theory' }, { id: `${id}-2`, name: 'Taller', kind: 'practice' }, { id: `${id}-3`, name: 'Faro', kind: 'exam' }],
}));

// Qué artifact de ejemplo va en cada estación al empezar.
const ESTACIONES_POR_DEFECTO = {
  '1-1': 'art_traza_acumulador', '1-2': 'art_ordena', '1-3': 'art_hueco_run',
  '2-1': 'art_pregunta', '2-2': 'art_bug', '2-3': 'art_burbuja',
  '3-1': 'art_pila', '3-2': 'art_repaso', '3-3': 'art_traza_tabla',
};

const BASE = new URL('./', import.meta.url);
export const cargarPlantilla = async (archivo) => (await fetch(new URL(`examples/${archivo}`, BASE))).json();

export async function semilla() {
  const docs = Object.fromEntries(await Promise.all(PLANTILLAS.map(async (p) => [p.archivo.replace('.json', ''), await cargarPlantilla(p.archivo)])));
  const art = (nombre) => { const d = docs[nombre]; return { id: d.id, title: d.title, kind: d.kind, document: d }; };
  return {
    subjects: [{
      id: 'sub_demo', title: 'Introducción a la programación', description: '', join_code: 'PRG-4K7',
      topics: [
        { id: 'top_bucles', title: 'Bucles y acumuladores', artifacts: ['traza-acumulador', 'explorable-suma', 'traza-tabla', 'ordena-codigo', 'completa-ejecuta', 'completa-hueco'].map(art) },
        { id: 'top_listas', title: 'Listas y range', artifacts: ['pregunta', 'encuentra-bug', 'simula-burbuja', 'flashcards'].map(art) },
        { id: 'top_funciones', title: 'Funciones', artifacts: ['pila-funciones'].map(art) },
      ],
      estaciones: { ...ESTACIONES_POR_DEFECTO },
    }],
  };
}

export const todosLosArtifacts = (datos) => datos.subjects.flatMap((s) => s.topics.flatMap((t) => t.artifacts.map((a) => ({ ...a, tema: t }))));

/** Lee los datos guardados (o crea los de ejemplo). Completa lo que falte en datos antiguos. */
export async function cargarDatos() {
  let datos = null;
  try { datos = JSON.parse(localStorage.getItem(CLAVE)); } catch { /* sin almacenamiento */ }
  if (!datos?.subjects?.length) { datos = await semilla(); guardarDatos(datos); }
  const s = datos.subjects[0];
  if (!s.estaciones) {
    const ids = new Set(todosLosArtifacts(datos).map((a) => a.id));
    s.estaciones = Object.fromEntries(Object.entries(ESTACIONES_POR_DEFECTO).filter(([, id]) => ids.has(id)));
    guardarDatos(datos);
  }
  return datos;
}

export function guardarDatos(datos) {
  try { localStorage.setItem(CLAVE, JSON.stringify(datos)); } catch { /* sin almacenamiento */ }
}

export function leerMundo() {
  try { return JSON.parse(localStorage.getItem(CLAVE_MUNDO)) ?? MUNDO_POR_DEFECTO; } catch { return MUNDO_POR_DEFECTO; }
}

/** El artifact asignado a una estación del mapa (o null: se juega el minijuego original). */
export function artifactDeEstacion(datos, roomId) {
  const id = datos.subjects[0]?.estaciones?.[roomId];
  return id ? todosLosArtifacts(datos).find((a) => a.id === id) ?? null : null;
}
