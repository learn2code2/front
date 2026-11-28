import type { Concept, Exercise, Quiz, Room, RoomKind, World } from '../types/world.ts'

export const DEMO_ID = 'mundo-1'
export const kindLabel: Record<RoomKind, string> = {
  theory: 'Teoría', practice: 'Ejercicios', exam: 'Examen',
}

export function expected(concept: Concept, data: number[]) {
  return data.reduce((total, value) => total + (concept === 'sum' ? value
    : Number(concept === 'count' ? value > 0 : value % 2 === 0)), 0)
}

const lessons: Record<Concept, { name: string; theory: string; values: number[]; update: string; objective: string }> = {
  sum: {
    name: 'Arrecife Ámbar', theory: 'La sala es la memoria', values: [3, 1, 4, 2, 5],
    update: 'total += datos[i];', objective: 'Sumar todos los elementos de un array.',
  },
  count: {
    name: 'Isla del Musgo', theory: 'Solo los positivos', values: [-2, 4, 0, 3, -1],
    update: 'if (datos[i] > 0) total += 1;', objective: 'Contar los elementos mayores que cero.',
  },
  even: {
    name: 'Cayo Violeta', theory: 'El enigma de los pares', values: [8, 1, -4, 3, 6],
    update: 'if (datos[i] % 2 === 0) total += 1;', objective: 'Contar los números pares, incluido el cero.',
  },
}

function island(id: number, concept: Concept) {
  const { name, theory, values, update, objective } = lessons[concept]
  const lines = ['let total = 0;', 'for (let i = 0; i < datos.length; i++) {', `  ${update}`, '}']
  const code = lines.join('\n')
  const result = expected(concept, values)
  const prediction: Quiz = {
    type: 'quiz', prompt: '¿Qué valor tendrá total al terminar el recorrido?',
    options: [String(result + 1), String(result), '0'], answer: 1,
  }
  const final: Exercise = {
    type: 'code', concept,
    prompt: `${objective} Deja el resultado en la variable total. datos ya está disponible.`,
    starter: 'let total = 0;\n',
  }
  function room(index: number, name: string, kind: RoomKind, puzzles: Exercise[]): Room {
    return { id: `${id}-${index}`, name, kind, objective, values, concept, code, prediction: kind === 'exam' ? null : prediction, puzzles }
  }
  const practice: Exercise[] = [
    { type: 'memory', prompt: 'Reconstruye el puente de memoria: copia datos en orden inverso, desde el último valor hasta el primero.', values },
    { type: 'blocks', prompt: 'Ordena estas líneas para que el acumulador esté listo antes de recorrer el array.',
      lines: [lines[2], lines[0], lines[3], lines[1]], order: [1, 3, 0, 2] },
    { type: 'operator', prompt: 'Completa la condición: el último índice válido es length - 1.',
      before: 'i ', after: ' datos.length', options: ['<=', '<', '===', '>'], answer: '<' },
    { ...final, starter: `let total = 0;\nfor (let i = 0; i < datos.length; i++) {\n  // Completa esta línea\n}\n` },
  ]
  return {
    id, name,
    rooms: [
      room(1, theory, 'theory', [{
        type: 'operator', prompt: 'Si cambiaras la condición del bucle, ¿qué operador mantiene todos los accesos dentro del array?',
        before: 'i ', after: ' datos.length', options: ['<=', '<', '==='], answer: '<',
      }]),
      room(2, 'El taller de código', 'practice', practice),
      room(3, 'La prueba del faro', 'exam', [final]),
    ],
  }
}

export const demoWorld: World = {
  id: DEMO_ID,
  title: 'Islas de la memoria',
  islands: [island(1, 'sum'), island(2, 'count'), island(3, 'even')],
}

export function canVisitIsland(world: World, roomId: string, completed: string[]) {
  const index = world.islands.findIndex(({ rooms }) => rooms.some(({ id }) => id === roomId))
  return index >= 0 && world.islands.slice(0, index).every(({ rooms }) => rooms.every(({ id }) => completed.includes(id)))
}

export function roomLock(world: World, roomId: string, completed: string[]) {
  const index = world.islands.findIndex(({ rooms }) => rooms.some(({ id }) => id === roomId))
  if (index < 0) return 'Esa sala no aparece en el mapa.'
  const island = world.islands[index]
  const blockedBy = world.islands.slice(0, index).find(({ rooms }) => rooms.some(({ id }) => !completed.includes(id)))
  if (blockedBy) {
    const lighthouse = blockedBy.rooms.find(({ kind }) => kind === 'exam')
    return lighthouse ? `Supera el faro ${lighthouse.id} para cruzar.` : 'Completa la isla anterior para cruzar.'
  }
  const isExam = island.rooms.some(({ id, kind }) => id === roomId && kind === 'exam')
  if (isExam && island.rooms.some(({ id, kind }) => kind !== 'exam' && !completed.includes(id))) {
    return 'Completa la teoría y el taller para abrir el faro.'
  }
  return null
}

export function isUnlocked(world: World, roomId: string, completed: string[]) {
  return roomLock(world, roomId, completed) === null
}
