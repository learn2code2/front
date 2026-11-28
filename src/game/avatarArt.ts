import { hairColors, outfits, skins } from './avatar.ts'
import type { Avatar } from './avatar.ts'

const heads = {
  front: [
    '....iiiiii....',
    '...ihhhhhhi...',
    '..ihHhhhhHhi..',
    '..ihhhhhhhhi..',
    '.ihhsssssshhi.',
    '.ihssSssSsshi.',
    '.iTssississTi.',
    '..issssssssi..',
    '...iTTssTTi...',
    '....iiiiii....',
  ],
  side: [
    '....iiiiii....',
    '...ihhhhhhi...',
    '..ihHhhhhHhi..',
    '..ihhhhhhhhi..',
    '.ihhhhssssshi.',
    '.ihhhSsssSssi.',
    '.ihhTssssissi.',
    '..ihhTsssssi..',
    '...iTTssTTi...',
    '....iiiiii....',
  ],
  back: [
    '....iiiiii....',
    '...ihhhhhhi...',
    '..ihHHhhhHhi..',
    '..ihhhhhhhhi..',
    '.ihhHhhhhhhhi.',
    '.ihhhhhhhhhhi.',
    '.iThhhhhhhhTi.',
    '..ihhhhhhhi...',
    '...iTTTTTi....',
    '....iiiiii....',
  ],
}

const jackets = [
  ['....ibbbbi....', '...iBOOOOBi...', '..iBOObOOOBi..', '..iBOObOOOBi..', '..iiooboooii..', '...iooooooi...'],
  ['...ibbbbbi....', '..iBBOOOObi...', '..iBBOOOBOOi..', '..ibBOOOBObi..', '...iooooiii...', '....ioooi.....'],
  ['....ibbbbi....', '...iOBBBBOi...', '..iOBtBBtBOi..', '..iOBBBBBBOi..', '..iioBBBBoii..', '...iooooooi...'],
]

export function drawAvatar(ctx: CanvasRenderingContext2D, avatar: Avatar, x: number, y: number, direction = 1, frame = 1) {
  const side = direction === 0 || direction === 2
  const back = direction === 3
  const { light: skin, shade: skinShade } = skins[avatar.skin]
  const { light: coat, shade: coatShade, trim } = outfits[avatar.outfit]
  const { light: hair, shade: hairShade } = hairColors[avatar.hair]
  const palette: Record<string, string> = {
    i: '#202331', h: hairShade, H: hair, s: skin, T: skinShade, S: skin,
    B: coat, O: coat, o: coatShade, b: trim, t: '#eef2d5',
  }
  ctx.save()
  ctx.translate(Math.round(x), Math.round(y))
  if (direction === 2) ctx.scale(-1, 1)
  ctx.fillStyle = '#14212b55'
  ctx.fillRect(-7, -1, 14, 3)
  const stride = frame === 0 ? -1 : frame === 2 ? 1 : 0
  for (const [offset, step] of [[-4, stride], [1, -stride]]) {
    ctx.fillStyle = '#242536'
    ctx.fillRect(offset, -6, 4, 5 + step)
    ctx.fillStyle = '#586576'
    ctx.fillRect(offset + 1, -6, 2, 2)
    ctx.fillStyle = '#e8c892'
    ctx.fillRect(offset + 1, -2 + step, 3, 1)
  }
  const body = jackets[back ? 2 : side ? 1 : 0]
  const rows = [...heads[back ? 'back' : side ? 'side' : 'front'], ...body]
  rows.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx++) {
      const color = palette[row[dx]]
      if (color) {
        ctx.fillStyle = color
        ctx.fillRect(dx - 7, dy - 21, 1, 1)
      }
    }
  })
  if (avatar.outfit === 1 || avatar.outfit === 2) {
    ctx.fillStyle = '#202331'
    ctx.fillRect(-6, -22, 12, 4)
    ctx.fillStyle = coat
    ctx.fillRect(-5, -22, 10, 2)
    ctx.fillStyle = trim
    ctx.fillRect(side ? 0 : -3, -21, side ? 6 : 3, 1)
  }
  ctx.restore()
}
