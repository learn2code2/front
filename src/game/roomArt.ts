import { pixelShape, rect } from '../components/PixelCanvas.tsx'
import { drawAvatar } from './avatarArt.ts'
import type { Avatar } from './avatar.ts'
import type { RoomKind } from '../types/world.ts'

export type RoomFocus = 'i' | 'total' | 'data' | { tile: number } | null

export const roomWidth = 360
export const roomHeight = 232
export const tileWidth = 40
export const memoryY = 134
export const chestY = 115
export const memoryX = (length: number) => Math.round((roomWidth - length * tileWidth) / 2)

const shiftX = -10
const shiftY = -24

const themes = {
  theory: { backdrop: '#15323b', wall: '#86abb0', edge: '#bbcbbe', shade: '#57838d', floor: '#d7ba8e', seam: '#c3a578', name: 'ARCHIVO' },
  practice: { backdrop: '#15323b', wall: '#88a48e', edge: '#b9c59a', shade: '#537d77', floor: '#d3af86', seam: '#bd9878', name: 'TALLER' },
  exam: { backdrop: '#15323b', wall: '#a097b1', edge: '#cfc2ca', shade: '#756d91', floor: '#c6ae9f', seam: '#b79890', name: 'FARO' },
}

function plaque(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, size = 9) {
  ctx.font = `bold ${size}px monospace`
  ctx.textAlign = 'center'
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
}

function drawFocusFrame(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  rect(ctx, '#f4b942', x, y, w, 2)
  rect(ctx, '#f4b942', x, y + h - 2, w, 2)
  rect(ctx, '#f4b942', x, y, 2, h)
  rect(ctx, '#f4b942', x + w - 2, y, 2, h)
  rect(ctx, '#fff3b8', x, y, 3, 2)
  rect(ctx, '#fff3b8', x + w - 3, y, 3, 2)
  rect(ctx, '#fff3b8', x, y + h - 2, 3, 2)
  rect(ctx, '#fff3b8', x + w - 3, y + h - 2, 3, 2)
}

function windowFrame(ctx: CanvasRenderingContext2D, x: number, y: number) {
  rect(ctx, '#425a64', x, y, 27, 31)
  rect(ctx, '#b8d9d5', x + 3, y + 3, 21, 23)
  rect(ctx, '#79acb2', x + 3, y + 16, 21, 10)
  rect(ctx, '#d5e6da', x + 5, y + 7, 8, 2)
  rect(ctx, '#688893', x + 12, y + 3, 2, 24)
  rect(ctx, '#d0b39c', x - 2, y + 27, 31, 4)
  rect(ctx, '#887b7b', x - 2, y + 31, 31, 2)
}

function shelf(ctx: CanvasRenderingContext2D, x: number, y: number, equipment: boolean) {
  rect(ctx, '#604d54', x, y, 42, 42)
  rect(ctx, '#a4775e', x + 2, y + 2, 38, 36)
  for (let row = 0; row < 2; row++) {
    rect(ctx, '#704f56', x + 4, y + 4 + row * 17, 34, 15)
    for (let i = 0; i < 5; i++) {
      const color = (equipment ? ['#aac2ab', '#7f9eaa', '#e0b06e'] : ['#cf8766', '#90aaa1', '#dbb775'])[i % 3]
      const h = 7 + (i * 3 + row) % 5
      rect(ctx, color, x + 6 + i * 6, y + 18 + row * 17 - h, equipment ? 5 : 4, h)
      rect(ctx, '#e8c6a0', x + 7 + i * 6, y + 17 + row * 17 - h, 2, 1)
    }
  }
  rect(ctx, '#bc9170', x, y, 42, 3)
}

function chest(ctx: CanvasRenderingContext2D, x: number, y: number, name: string, open: boolean, highlighted: boolean, pulsing: boolean) {
  const showOpen = open || pulsing
  rect(ctx, '#9b775d', x - 14, y + 7, 29, 4)
  if (highlighted || pulsing) drawFocusFrame(ctx, x - 16, showOpen ? y - 14 : y - 9, 32, showOpen ? 25 : 20)
  rect(ctx, '#624952', x - 13, y - 6, 26, 14)
  rect(ctx, '#a77156', x - 11, y - 4, 22, 10)
  rect(ctx, pulsing ? '#f4b942' : '#ce9866', x - 11, y - 4, 22, 3)
  rect(ctx, pulsing ? '#fff3b8' : '#e7bc73', x - 2, y - 2, 4, 5)
  if (showOpen) {
    rect(ctx, '#624952', x - 13, y - 11, 26, 6)
    rect(ctx, pulsing ? '#fff0a3' : '#e1b377', x - 11, y - 10, 22, 2)
    if (pulsing) rect(ctx, '#f4b942', x - 10, y - 6, 20, 2)
  }
  if (highlighted || pulsing) {
    const pad = name.length * 4 + 8
    rect(ctx, '#14262c', x - pad / 2, y - 24, pad, 10)
    plaque(ctx, name, x, y - 16, '#f4b942', 8)
  } else {
    plaque(ctx, name, x, y - 15, '#413a43')
  }
}

function furniture(ctx: CanvasRenderingContext2D, kind: RoomKind) {
  if (kind === 'theory') {
    shelf(ctx, 51 + shiftX, 78 + shiftY, false)
    shelf(ctx, 285 + shiftX, 78 + shiftY, false)
    rect(ctx, '#867471', 151 + shiftX, 107 + shiftY, 78, 18)
    rect(ctx, '#c3936e', 151 + shiftX, 105 + shiftY, 78, 13)
    rect(ctx, '#eadcb5', 172 + shiftX, 107 + shiftY, 17, 8)
    rect(ctx, '#dac79e', 189 + shiftX, 107 + shiftY, 17, 8)
    rect(ctx, '#7b705f', 188 + shiftX, 108 + shiftY, 1, 6)
  } else if (kind === 'practice') {
    shelf(ctx, 52 + shiftX, 78 + shiftY, true)
    shelf(ctx, 285 + shiftX, 78 + shiftY, true)
    rect(ctx, '#6a5d59', 138 + shiftX, 84 + shiftY, 104, 38)
    rect(ctx, '#a48c68', 141 + shiftX, 87 + shiftY, 98, 30)
    for (let x = 149; x < 238; x += 8) for (let y = 91; y < 114; y += 6) rect(ctx, '#796c5d', x + shiftX, y + shiftY, 1, 1)
    for (const [x, y] of [[152, 93], [177, 91], [185, 97], [215, 93]]) {
      rect(ctx, '#d8c79d', x + shiftX, y + shiftY, 3, 15)
      rect(ctx, '#637d7d', x - 2 + shiftX, y + shiftY, 7, 4)
    }
  } else {
    rect(ctx, '#725e6d', 154 + shiftX, 80 + shiftY, 72, 44)
    rect(ctx, '#40394f', 163 + shiftX, 83 + shiftY, 54, 37)
    rect(ctx, '#e3ab69', 167 + shiftX, 86 + shiftY, 46, 31)
    rect(ctx, '#f1cc87', 177 + shiftX, 86 + shiftY, 26, 31)
    rect(ctx, '#f9e5a9', 184 + shiftX, 90 + shiftY, 12, 19)
    rect(ctx, '#7d6171', 163 + shiftX, 96 + shiftY, 54, 2)
    rect(ctx, '#7d6171', 163 + shiftX, 113 + shiftY, 54, 2)
    for (const x of [61, 298]) {
      rect(ctx, '#77758b', x + shiftX, 101 + shiftY, 19, 22)
      rect(ctx, '#c3aec2', x + 2 + shiftX, 100 + shiftY, 15, 5)
      rect(ctx, '#e8b587', x + 4 + shiftX, 94 + shiftY, 11, 8)
    }
  }
}

export function roomHitTest(x: number, y: number, length: number, allowInspect: boolean): RoomFocus {
  const start = memoryX(length)
  if (allowInspect && y >= chestY - 14 && y <= chestY + 12) {
    const iX = start + tileWidth * .5
    const totalX = start + tileWidth * (length - .5)
    if (Math.abs(x - iX) <= 17) return 'i'
    if (Math.abs(x - totalX) <= 17) return 'total'
  }
  if (y >= memoryY - 2 && y <= memoryY + 38) {
    const index = Math.floor((x - start) / tileWidth)
    if (index >= 0 && index < length) return { tile: index }
  }
  return null
}

export function drawRoom(ctx: CanvasRenderingContext2D, avatar: Avatar, {
  kind, values, pos, direction, frame = 1, active, opened, fallen, rebuilding, highlight = null, pulse = null,
}: {
  kind: RoomKind; values: number[]; pos: number; direction: number; frame?: number; active: number | null
  opened: string | null; fallen: boolean; rebuilding: boolean; highlight?: RoomFocus; pulse?: 'i' | 'total' | 'data' | null
}) {
  const theme = themes[kind]
  rect(ctx, theme.backdrop, 0, 0, roomWidth, roomHeight)
  for (let y = 6; y < roomHeight; y += 12) for (let x = 7 + y % 5; x < roomWidth; x += 16) rect(ctx, '#8fa89814', x, y, 1, 1)
  pixelShape(ctx, '#0f232b', [
    [22 + shiftX, 54 + shiftY], [47 + shiftX, 36 + shiftY], [331 + shiftX, 36 + shiftY], [358 + shiftX, 54 + shiftY],
    [365 + shiftX, 228 + shiftY], [349 + shiftX, 242 + shiftY], [31 + shiftX, 242 + shiftY], [15 + shiftX, 228 + shiftY],
  ])
  rect(ctx, theme.edge, 30 + shiftX, 44 + shiftY, 320, 10)
  rect(ctx, theme.wall, 30 + shiftX, 54 + shiftY, 320, 62)
  rect(ctx, theme.shade, 30 + shiftX, 106 + shiftY, 320, 10)
  rect(ctx, theme.floor, 30 + shiftX, 116 + shiftY, 320, 113)
  for (let y = 118; y < 220; y += 10) {
    rect(ctx, theme.seam, 39 + shiftX, y + shiftY, 302, 1)
    for (let x = 42 + (y % 3) * 8; x < 341; x += 25) rect(ctx, theme.seam, x + shiftX, y + shiftY, 1, 7)
  }
  rect(ctx, theme.shade, 28 + shiftX, 53 + shiftY, 10, 170)
  rect(ctx, theme.shade, 342 + shiftX, 53 + shiftY, 10, 170)
  rect(ctx, theme.edge, 28 + shiftX, 53 + shiftY, 3, 170)
  rect(ctx, theme.edge, 349 + shiftX, 53 + shiftY, 3, 170)
  rect(ctx, theme.edge, 38 + shiftX, 220 + shiftY, 129, 7)
  rect(ctx, theme.edge, 213 + shiftX, 220 + shiftY, 129, 7)
  rect(ctx, '#74695f', 167 + shiftX, 220 + shiftY, 46, 7)
  rect(ctx, '#a78271', 174 + shiftX, 207 + shiftY, 32, 13)
  rect(ctx, '#c7a187', 176 + shiftX, 208 + shiftY, 28, 9)
  for (const x of [107, 247]) windowFrame(ctx, x + shiftX, 61 + shiftY)
  rect(ctx, theme.shade, 158 + shiftX, 60 + shiftY, 64, 14)
  plaque(ctx, theme.name, 190 + shiftX, 70 + shiftY, '#fff0d5', 8)
  furniture(ctx, kind)

  rect(ctx, '#a18472', 44 + shiftX, 147 + shiftY, 292, 53)
  rect(ctx, '#262337', 46 + shiftX, 150 + shiftY, 288, 47)
  rect(ctx, '#332e45', 48 + shiftX, 187 + shiftY, 284, 7)
  const start = memoryX(values.length)
  const currentTile = active !== null && active >= 0 && active < values.length
    ? active : (pos >= 0 && pos < values.length ? pos : null)
  const focusedTile = highlight === 'data' || pulse === 'data'
    ? currentTile
    : typeof highlight === 'object' && highlight !== null ? highlight.tile : null

  for (let i = 0; i < values.length; i++) {
    const x = start + i * tileWidth
    const tileHighlighted = !rebuilding && focusedTile === i
    if (rebuilding) {
      rect(ctx, '#413b53', x + 1, memoryY, tileWidth - 2, 26)
      rect(ctx, '#6e5b65', x + 1, memoryY, tileWidth - 2, 1)
    } else {
      rect(ctx, '#a2744e', x + 1, memoryY, tileWidth - 2, 29)
      rect(ctx, active === i || tileHighlighted ? '#fff0a3' : '#edc677', x + 2, memoryY + 1, tileWidth - 4, 20)
      rect(ctx, tileHighlighted ? '#f4b942' : '#ffdfa2', x + 3, memoryY + 1, tileWidth - 6, 2)
      if (tileHighlighted) drawFocusFrame(ctx, x, memoryY - 1, tileWidth, 31)
      plaque(ctx, String(values[i]), x + tileWidth / 2, memoryY + 15, '#503e37', 12)
    }
    plaque(ctx, `[${i}]`, x + tileWidth / 2, memoryY + 37, tileHighlighted || active === i ? '#f4b942' : '#e7c9ad')
  }
  if (kind !== 'exam') {
    chest(ctx, start + tileWidth * .5, chestY, 'i', opened === 'i', highlight === 'i', pulse === 'i')
    chest(ctx, start + tileWidth * (values.length - .5), chestY, 'total', opened === 'total', highlight === 'total', pulse === 'total')
  }
  ctx.globalAlpha = fallen ? .32 : 1
  drawAvatar(ctx, avatar, start + tileWidth * (pos + .5), fallen ? memoryY + 41 : rebuilding ? memoryY + 52 : memoryY + 4, direction, frame)
  ctx.globalAlpha = 1
}
