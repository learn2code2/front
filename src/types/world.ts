export type Concept = 'sum' | 'count' | 'even'
export type RoomKind = 'theory' | 'practice' | 'exam'
export type Puzzle =
  | { type: 'quiz'; prompt: string; options: string[]; answer: number }
  | { type: 'blocks'; prompt: string; lines: string[]; order: number[] }
  | { type: 'operator'; prompt: string; before: string; after: string; options: string[]; answer: string }
  | { type: 'memory'; prompt: string; values: number[] }
  | { type: 'code'; prompt: string; starter: string; concept: Concept }

export type PuzzleType = Puzzle['type']
export type Quiz = Extract<Puzzle, { type: 'quiz' }>
export type Exercise = Exclude<Puzzle, Quiz>

export interface Room {
  id: string
  name: string
  kind: RoomKind
  objective: string
  values: number[]
  concept: Concept
  code: string
  prediction: Quiz | null
  puzzles: Exercise[]
}

export interface Island {
  id: number
  name: string
  rooms: Room[]
}

export interface World {
  id: string
  title: string
  islands: Island[]
}
