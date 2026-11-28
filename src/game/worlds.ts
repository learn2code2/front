import type { Concept, Puzzle, Room, RoomKind, World } from '../types/world.ts'

export const DEMO_ID = 'mundo-1'
export const kindLabel: Record<RoomKind, string> = {
  theory: 'Teoría', practice: 'Ejercicios', exam: 'Examen',
}

export function expected(concept: Concept, data: number[]) {
  return data.reduce((total, value) => total + (concept === 'sum' ? value : Number(value > 0)), 0)
}

export const practiceTypes = ['blocks', 'operator', 'code'] as const
export type PracticeType = typeof practiceTypes[number]

function island(id: number, concept: Concept, activities: readonly PracticeType[] = practiceTypes) {
  const sum = concept === 'sum'
  const values = sum ? [3, 1, 4, 2, 5] : [-2, 4, 0, 3, -1]
  const update = sum ? 'total += datos[i];' : 'if (datos[i] > 0) total += 1;'
  const lines = ['let total = 0;', 'for (let i = 0; i < datos.length; i++) {', `  ${update}`, '}']
  const code = lines.join('\n')
  const title = sum ? 'El arrecife del bucle' : 'El islote del filtro'
  const objective = sum ? 'Sumar todos los elementos de un array.' : 'Contar los elementos mayores que cero.'
  const result = expected(concept, values)
  const final: Puzzle = {
    type: 'code', concept,
    prompt: `${objective} Deja el resultado en la variable total. datos ya está disponible.`,
    starter: 'let total = 0;\n',
  }
  function room(index: number, name: string, kind: RoomKind, puzzles: Puzzle[]): Room {
    return { id: `${id}-${index}`, name, kind, objective, values, concept, code, puzzles }
  }
  const practice: Puzzle[] = [
    { type: 'blocks', prompt: 'Ordena estas líneas para que el acumulador esté listo antes de recorrer el array.',
      lines: [lines[2], lines[0], lines[3], lines[1]], order: [1, 3, 0, 2] },
    { type: 'operator', prompt: 'Completa la condición: el último índice válido es length - 1.',
      before: 'i ', after: ' datos.length', options: ['<=', '<', '===', '>'], answer: '<' },
    { ...final, starter: `let total = 0;\nfor (let i = 0; i < datos.length; i++) {\n  // Completa esta línea\n}\n` },
  ]
  return {
    id, name: title,
    rooms: [
      room(1, sum ? 'La sala es la memoria' : 'Solo los positivos', 'theory', [{
        type: 'quiz', prompt: '¿Qué valor tendrá total al terminar el recorrido?',
        options: [String(result + 1), String(result), '0'], answer: 1,
      }]),
      room(2, 'El taller de código', 'practice', practice.filter((puzzle) => activities.some((type) => type === puzzle.type))),
      room(3, 'La prueba del faro', 'exam', [final]),
    ],
  }
}

export const demoWorld: World = {
  id: DEMO_ID,
  title: 'Islas de la memoria',
  description: 'Explora cómo un programa recorre un array, guarda valores y toma decisiones.',
  islands: [island(1, 'sum'), island(2, 'count')],
}

export interface WorldDraft {
  title: string
  description: string
  concept: Concept
  activities: PracticeType[]
}

export function assembleWorld(id: string, draft: WorldDraft): World {
  return { id, title: draft.title, description: draft.description, islands: [
    island(1, draft.concept, draft.activities), island(2, draft.concept === 'sum' ? 'count' : 'sum', draft.activities),
  ] }
}

export function isUnlocked(world: World, roomId: string, completed: string[]) {
  const rooms = world.islands.flatMap(({ rooms }) => rooms)
  const index = rooms.findIndex(({ id }) => id === roomId)
  return index >= 0 && rooms.slice(0, index).every(({ id }) => completed.includes(id))
}
