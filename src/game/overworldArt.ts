import { drawAvatar, pixelShape, rect } from '../components/PixelCanvas.tsx'
import type { Sprite } from '../components/PixelCanvas.tsx'

export const mapWidth = 440
export const mapHeight = 256
export const nodes = [
  { x: 88, y: 151 }, { x: 135, y: 114 }, { x: 181, y: 137 },
  { x: 274, y: 117 }, { x: 321, y: 86 }, { x: 367, y: 110 },
]
export const spawn = { x: 52, y: 177 }
const terrain: [number, number][] = [[0, 34], [18, 34], [18, 20], [46, 20], [46, 10], [88, 10], [88, 0], [133, 0], [133, 10], [154, 10], [154, 22], [176, 22], [176, 58], [160, 58], [160, 73], [136, 73], [136, 84], [96, 84], [96, 96], [42, 96], [42, 87], [17, 87], [17, 74], [0, 74]]
const origins = [[33, 93], [231, 65]] as const
const bridgeStart = 3

export function canWalk(x: number, y: number) {
  const a = nodes[bridgeStart - 1]
  const b = nodes[bridgeStart]
  if (x >= a.x && x <= b.x && Math.abs(y - (a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x))) <= 6) return true
  return origins.some(([ox, oy]) => {
    let inside = false
    for (let i = 0; i < terrain.length; i++) {
      const [ax, ay] = terrain[i]
      const [bx, by] = terrain[(i + 1) % terrain.length]
      if ((ay > y - oy) !== (by > y - oy) && x - ox < ax + (bx - ax) * (y - oy - ay) / (by - ay)) inside = !inside
    }
    return inside
  })
}

function island(ctx: CanvasRenderingContext2D, x: number, y: number, east: boolean) {
  for (const [shift, color] of [[11, '#143f51'], [7, '#337372'], [4, '#d5a96e'], [0, '#edcb93']] as const)
    pixelShape(ctx, color, terrain.map(([a, b]) => [a + x, b + y + shift]))
  pixelShape(ctx, east ? '#7caa86' : '#93bc78', terrain.map(([a, b]) => [x + 8 + a * .91, y + 7 + b * .84]))
  pixelShape(ctx, east ? '#699779' : '#80ad69', [[x + 14, y + 55], [x + 57, y + 55],
    [x + 57, y + 72], [x + 99, y + 72], [x + 99, y + 84], [x + 36, y + 84], [x + 36, y + 72], [x + 14, y + 72]])
  for (const [dx, dy] of [[25, 41], [45, 73], [69, 29], [106, 18], [145, 32], [148, 62], [117, 66]]) {
    rect(ctx, '#ffefac', x + dx, y + dy, 2, 2)
    rect(ctx, '#608f67', x + dx + 5, y + dy + 3, 4, 1)
  }
}

function palm(ctx: CanvasRenderingContext2D, x: number, y: number) {
  rect(ctx, '#5b8161', x - 7, y + 1, 14, 3)
  rect(ctx, '#916746', x - 1, y - 16, 4, 19)
  rect(ctx, '#ddb080', x, y - 15, 1, 15)
  pixelShape(ctx, '#3b836b', [[x - 13, y - 14], [x - 9, y - 20], [x - 3, y - 20], [x - 3, y - 24],
    [x + 5, y - 24], [x + 5, y - 20], [x + 12, y - 20], [x + 16, y - 14], [x + 7, y - 14],
    [x + 7, y - 10], [x + 3, y - 10], [x, y - 16], [x - 5, y - 12], [x - 10, y - 12], [x - 8, y - 16]])
  rect(ctx, '#72ad78', x - 3, y - 22, 8, 2)
}

export function drawOverworld(ctx: CanvasRenderingContext2D, avatar: Sprite, position: { x: number; y: number; direction: number; frame: number }) {
  rect(ctx, '#245b69', 0, 0, mapWidth, mapHeight)
  for (let band = 0; band < 8; band++) {
    rect(ctx, band % 2 ? '#285f6e' : '#265e6c', 0, band * 32, mapWidth, 32)
    for (let i = 0; i < 10; i++) {
      const x = (i * 47 + band * 63) % mapWidth
      const y = band * 32 + (i * 11) % 26
      rect(ctx, '#397681', x, y, 10 + i % 3 * 3, 1)
      rect(ctx, '#397681', x + 4, y + 2, 6, 1)
    }
  }
  origins.forEach(([x, y], i) => island(ctx, x, y, i > 0))
  const route = [spawn, ...nodes]
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1]
    const b = route[i]
    const bridge = i === bridgeStart + 1
    const count = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (bridge ? 5 : 6))
    for (let part = 0; part <= count; part++) {
      const x = a.x + (b.x - a.x) * part / count
      const y = a.y + (b.y - a.y) * part / count
      if (bridge) rect(ctx, '#31535a', x - 3, y - 4, 8, 13)
      rect(ctx, bridge ? '#c49a6c' : '#e6d297', x - 2, y - 2, bridge ? 4 : 3, bridge ? 8 : 3)
    }
  }
  palm(ctx, 63, 145)
  palm(ctx, 101, 190)
  palm(ctx, 163, 164)
  palm(ctx, 261, 98)
  palm(ctx, 301, 139)
  palm(ctx, 386, 99)
  palm(ctx, 391, 124)
  rect(ctx, '#dbb783', 195, 224, 15, 3)
  rect(ctx, '#8b664c', 198, 227, 9, 2)
  rect(ctx, '#e9e5c8', 199, 216, 7, 7)
  rect(ctx, '#756451', 198, 214, 1, 10)
  drawAvatar(ctx, avatar, position.x, position.y, position.direction, position.frame)
}
