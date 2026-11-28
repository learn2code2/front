import { pixelShape, rect } from '../components/PixelCanvas.tsx'
import { drawAvatar } from './avatarArt.ts'
import type { Avatar } from './avatar.ts'
import type { RoomKind } from '../types/world.ts'

export const roomWidth = 380
export const roomHeight = 266
export const tileWidth = 40
export const memoryY = 158
export const memoryX = (length: number) => Math.round((roomWidth - length * tileWidth) / 2)

const themes = {
  theory: { backdrop: '#324b52', wall: '#86abb0', edge: '#bbcbbe', shade: '#57838d', floor: '#d7ba8e', seam: '#c3a578', name: 'ARCHIVO' },
  practice: { backdrop: '#43575d', wall: '#88a48e', edge: '#b9c59a', shade: '#537d77', floor: '#d3af86', seam: '#bd9878', name: 'TALLER' },
  exam: { backdrop: '#4c4861', wall: '#a097b1', edge: '#cfc2ca', shade: '#756d91', floor: '#c6ae9f', seam: '#b79890', name: 'FARO' },
}

function plaque(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, size = 9) {
  ctx.font = `bold ${size}px monospace`
  ctx.textAlign = 'center'
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
}

function window(ctx: CanvasRenderingContext2D, x: number, y: number) {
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

function chest(ctx: CanvasRenderingContext2D, x: number, y: number, name: string, open: boolean) {
  rect(ctx, '#9b775d', x - 14, y + 7, 29, 4)
  rect(ctx, '#624952', x - 13, y - 6, 26, 14)
  rect(ctx, '#a77156', x - 11, y - 4, 22, 10)
  rect(ctx, '#ce9866', x - 11, y - 4, 22, 3)
  rect(ctx, '#e7bc73', x - 2, y - 2, 4, 5)
  if (open) {
    rect(ctx, '#624952', x - 13, y - 11, 26, 6)
    rect(ctx, '#e1b377', x - 11, y - 10, 22, 2)
  }
  plaque(ctx, name, x, y - 15, '#413a43')
}

function furniture(ctx: CanvasRenderingContext2D, kind: RoomKind) {
  if (kind === 'theory') {
    shelf(ctx, 51, 78, false)
    shelf(ctx, 285, 78, false)
    rect(ctx, '#867471', 151, 107, 78, 18)
    rect(ctx, '#c3936e', 151, 105, 78, 13)
    rect(ctx, '#eadcb5', 172, 107, 17, 8)
    rect(ctx, '#dac79e', 189, 107, 17, 8)
    rect(ctx, '#7b705f', 188, 108, 1, 6)
  } else if (kind === 'practice') {
    shelf(ctx, 52, 78, true)
    shelf(ctx, 285, 78, true)
    rect(ctx, '#6a5d59', 138, 84, 104, 38)
    rect(ctx, '#a48c68', 141, 87, 98, 30)
    for (let x = 149; x < 238; x += 8) for (let y = 91; y < 114; y += 6) rect(ctx, '#796c5d', x, y, 1, 1)
    for (const [x, y] of [[152, 93], [177, 91], [185, 97], [215, 93]]) {
      rect(ctx, '#d8c79d', x, y, 3, 15)
      rect(ctx, '#637d7d', x - 2, y, 7, 4)
    }
  } else {
    rect(ctx, '#725e6d', 154, 80, 72, 44)
    rect(ctx, '#40394f', 163, 83, 54, 37)
    rect(ctx, '#e3ab69', 167, 86, 46, 31)
    rect(ctx, '#f1cc87', 177, 86, 26, 31)
    rect(ctx, '#f9e5a9', 184, 90, 12, 19)
    rect(ctx, '#7d6171', 163, 96, 54, 2)
    rect(ctx, '#7d6171', 163, 113, 54, 2)
    for (const x of [61, 298]) {
      rect(ctx, '#77758b', x, 101, 19, 22)
      rect(ctx, '#c3aec2', x + 2, 100, 15, 5)
      rect(ctx, '#e8b587', x + 4, 94, 11, 8)
    }
  }
}

export function drawRoom(ctx: CanvasRenderingContext2D, avatar: Avatar, {
  kind, values, pos, direction, active, opened, fallen, rebuilding,
}: {
  kind: RoomKind; values: number[]; pos: number; direction: number; active: number | null
  opened: string | null; fallen: boolean; rebuilding: boolean
}) {
  const theme = themes[kind]
  rect(ctx, theme.backdrop, 0, 0, roomWidth, roomHeight)
  for (let y = 8; y < roomHeight; y += 12) for (let x = 9 + y % 5; x < roomWidth; x += 16) rect(ctx, '#8fa89819', x, y, 1, 1)
  pixelShape(ctx, '#263641', [[22, 54], [47, 36], [331, 36], [358, 54], [365, 228], [349, 242], [31, 242], [15, 228]])
  rect(ctx, theme.edge, 30, 44, 320, 10)
  rect(ctx, theme.wall, 30, 54, 320, 62)
  rect(ctx, theme.shade, 30, 106, 320, 10)
  rect(ctx, theme.floor, 30, 116, 320, 113)
  for (let y = 118; y < 220; y += 10) {
    rect(ctx, theme.seam, 39, y, 302, 1)
    for (let x = 42 + (y % 3) * 8; x < 341; x += 25) rect(ctx, theme.seam, x, y, 1, 7)
  }
  rect(ctx, theme.shade, 28, 53, 10, 170)
  rect(ctx, theme.shade, 342, 53, 10, 170)
  rect(ctx, theme.edge, 28, 53, 3, 170)
  rect(ctx, theme.edge, 349, 53, 3, 170)
  rect(ctx, theme.edge, 38, 220, 129, 7)
  rect(ctx, theme.edge, 213, 220, 129, 7)
  rect(ctx, '#74695f', 167, 220, 46, 7)
  rect(ctx, '#a78271', 174, 207, 32, 13)
  rect(ctx, '#c7a187', 176, 208, 28, 9)
  for (const x of [107, 247]) window(ctx, x, 61)
  rect(ctx, theme.shade, 158, 60, 64, 14)
  plaque(ctx, theme.name, 190, 70, '#fff0d5', 8)
  furniture(ctx, kind)

  rect(ctx, '#a18472', 44, 147, 292, 53)
  rect(ctx, '#262337', 46, 150, 288, 47)
  rect(ctx, '#332e45', 48, 187, 284, 7)
  const start = memoryX(values.length)
  for (let i = 0; i < values.length; i++) {
    const x = start + i * tileWidth
    if (rebuilding) {
      rect(ctx, '#413b53', x + 1, memoryY, tileWidth - 2, 26)
      rect(ctx, '#6e5b65', x + 1, memoryY, tileWidth - 2, 1)
    } else {
      rect(ctx, '#a2744e', x + 1, memoryY, tileWidth - 2, 29)
      rect(ctx, active === i ? '#fff0a3' : '#edc677', x + 2, memoryY + 1, tileWidth - 4, 20)
      rect(ctx, '#ffdfa2', x + 3, memoryY + 1, tileWidth - 6, 2)
      plaque(ctx, String(values[i]), x + tileWidth / 2, memoryY + 15, '#503e37', 12)
    }
    plaque(ctx, `[${i}]`, x + tileWidth / 2, 195, '#e7c9ad')
  }
  if (kind !== 'exam') {
    chest(ctx, start + tileWidth * .5, 139, 'i', opened === 'i')
    chest(ctx, start + tileWidth * (values.length - .5), 139, 'total', opened === 'total')
  }
  ctx.globalAlpha = fallen ? .32 : 1
  drawAvatar(ctx, avatar, start + tileWidth * (pos + .5), fallen ? 199 : rebuilding ? 210 : memoryY + 4, direction)
  ctx.globalAlpha = 1
}
