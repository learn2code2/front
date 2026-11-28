export type Direction = 'up' | 'right' | 'down' | 'left'

const routes: Record<string, Partial<Record<Direction, string>>> = {
  '1-1': { right: '1-2', down: '1-3' },
  '1-2': { left: '1-1', down: '1-3', right: '3-1' },
  '1-3': { up: '1-1', right: '1-2', down: '2-3' },
  '2-1': { right: '2-3', down: '2-2' },
  '2-2': { up: '2-1', right: '2-3' },
  '2-3': { up: '1-3', left: '2-1', down: '2-2', right: '3-1' },
  '3-1': { left: '2-3', up: '1-2', right: '3-3', down: '3-2' },
  '3-2': { up: '3-1', right: '3-3' },
  '3-3': { left: '3-1', down: '3-2' },
}

export function nextStation(id: string, direction: Direction) {
  return routes[id]?.[direction]
}
