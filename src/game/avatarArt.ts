import { accessories, hairColors, hairstyles, outfits, skins } from './avatar.ts'
import type { Avatar } from './avatar.ts'

const ink = '#232433'
const metal = '#f9cc79'

// Siluetas y rasgos adaptados de MetroCity (JIK-A-4, CC0).
const heads = {
  front: [
    '....iiiiiii.....', '...iHHHhdddiii..', '..idddhdhHhdddi.', '.idHhhddhhHhhhi.',
    '.idHhhdhhdHhdhi.', '.idHhhhhhdhhhhi.', '.idhhhhhhdhhhhi.', '.idhhhhhhdhhhhi.',
    '.idhddHHHhdHHdi.', '.idhddiihiihhhi.', '.ihdiississiidi.', '..iisiissiisti..',
    '...ipwissiwpi...', '...itsmssmsti...', '....itpsspti....',
  ],
  back: [
    '.....iiiiiii....', '..iiidhdhHHHi...', '.idddhHdhdddi...', '.ihhhHdhddhhHdi.',
    '.ihddhdhhdhhHdi.', '.ihhhdhhhhhhHdi.', '.ihhhdhhhhhhHdi.', '.ihhhdhhhhhhHdi.',
    '.idHHdhHHHddhdi.', '.ihhhdhdhhddhdi.', '.idddddddddddhi.', '..idddddddddii..',
    '...itddddddti...', '...ittddddtti...', '....iittttii....',
  ],
  side: [
    '................', '.....iiiiiii....', '...iidhdhHHHi...', '..iddhHdhddddi..',
    '..ihhHdhddhhHdi.', '..ihdhdhhhhhHdi.', '..ihhdhhhhhhHdi.', '..ihhdhhhhhhHdi.',
    '..ihhdhhhhhhHdi.', '..idHdhHHHddhdi.', '..ihhhdhhhddhdi.', '..iddhhhdddiiii.',
    '...idddddspwipi.', '.....ddddsswmsi.', '......ddtsssti..', '.......itttii...',
  ],
}

const curls = [
  '...ii.ii.ii.....', '..iHHihHiHhii...', '.iHhHhHHhHhHhi..',
  '.ihHhhHhhHhhHhi.', '.iHhhHhhhHhhdhi.', '..ihhhhhhdhddi..',
]

const longHair = [
  'i...', 'ihi.', 'iHi.', 'iHdi', 'iHdi', 'ihdi', 'ihdi', 'ihdi', '.idi', '..i.',
]

const frontUniforms = {
  lifevest: [
    '...iiiiiiiiii...', '..iabnnggnnbai..', '.iabagannagabai.',
    '.iagggannagggai.', '.ibaaabnnbaaabi.', '..iaaabnnbaaai..',
    '..idiiimmiiidi..', '...ibbbbbbbbi...', '....iiiiiiii....',
  ],
  overalls: [
    '...iiiiiiiiii...', '..iagannnnagai..', '.iaagannnnagaai.',
    '.ibbagbbbbgabbi.', '.idddgbbbbgdddi.', '..idbbmmbbbdi...',
    '..idbbaaaabbdi..', '...ibbbbbbbbi...', '....iiiiiiii....',
  ],
  flight: [
    '...iiiiiiiiii...', '..iaaagnnaabai..', '.iaaaginbaaaabi.', '.iagmgibaaagabi.',
    '.ibgggibaabgabi.', '..iaaaibaaaaai..', '..iddddggddddi..',
    '...ibbbbbbbbi...', '....iiiiiiii....',
  ],
  utility: [
    '...iiiiiiiiii...', '..iaanggnnabai..', '.iaagabnbaagabi.',
    '.iaaaananaaaabi.', '.ibggaanaaggabi.', '..ibbabnnbabbi..',
    '..idbbimmbbbdi..', '...ibbbbbbbbi...', '....iiiiiiii....',
  ],
  coat: [
    '...iiiiiiiiii...', '..iggannggagai..', '.iagaagganagabi.',
    '.ibaaagnagaaabi.', '.ibaaamnamababi.', '..iaaabnnababi..',
    '..ibabmnnamabi..', '..ibbabnnababi..', '...iiiiiiiiii...',
  ],
  raincoat: [
    '...iiiiiiiiii...', '..iaggnnggabai..', '.iaaabngaabaabi.',
    '.ibaaabnaaaaabi.', '.ibaaabngaababi.', '..iaaabnaaaaai..',
    '..idbabngaabdi..', '..ibbbbbbbbbbi..', '...iiiiiiiiii...',
  ],
}

const backUniform = [
  '...iiiiiiiiii...', '..iaaaggggaabai.', '.iaaagdbbdgaaai.',
  '.ibabdbaabdbabi.', '.ibabdbggbdbabi.', '..iabdbmmbdbai..',
  '..iabdbabbdabi..', '...ibbbbbbbbi...', '....iiiiiiii....',
]

const sideUniform = [
  '....iiiiiii.....', '...idgabaai.....', '..idgabaabai....',
  '..idgbabaaabi...', '..idgbabgaaai...', '...idbabbabi....',
  '....ibgmbabi....', '.....ibbabi.....', '......iiii......',
]

function pixels(ctx: CanvasRenderingContext2D, rows: string[], palette: Record<string, string>, x: number, y: number) {
  rows.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx++) {
      const color = palette[row[dx]]
      if (!color) continue
      ctx.fillStyle = color
      ctx.fillRect(x + dx, y + dy, 1, 1)
    }
  })
}

function drawHead(ctx: CanvasRenderingContext2D, avatar: Avatar, facing: keyof typeof heads) {
  const skin = skins[avatar.skin]
  const hair = hairColors[avatar.hair]
  const style = hairstyles[avatar.hairstyle]
  const buzz = style === 'Rapado'
  const palette = { i: ink, H: hair.light, h: hair.shade, d: hair.deep }
  pixels(ctx, heads[facing], {
    ...palette,
    h: buzz ? skin.shade : hair.shade, H: buzz ? skin.light : hair.light, d: buzz ? skin.light : palette.d,
    t: skin.shade, s: skin.light, p: skin.light, m: '#7d4c4b', w: '#fff0d6',
  }, -8, -28)

  if (buzz) {
    pixels(ctx, ['...hhh.hhh....', '..hdhhhdhhh...', '..hhhhhhhhhh..', '..h.h.h.h.h...'], palette, -7, -27)
  } else if (style === 'Rizado') {
    pixels(ctx, curls, palette, -8, -30)
  } else if (style === 'Melena') {
    pixels(ctx, longHair, palette, -8, -21)
    if (facing !== 'side') {
      ctx.save()
      ctx.scale(-1, 1)
      pixels(ctx, longHair, palette, -7, -21)
      ctx.restore()
    }
  } else if (style === 'Coleta') {
    pixels(ctx, ['.ii..', 'imHi.', '.iHdi', '..ihi', '..iHi', '..idi', '...i.'], { ...palette, m: metal }, facing === 'side' ? -9 : 5, -23)
  }
}

function uniformPalette(outfit: typeof outfits[number]) {
  return { i: ink, a: outfit.light, b: outfit.shade, g: outfit.trim, m: metal, d: '#394855', n: '#e8e1c9' }
}

function drawAccessory(ctx: CanvasRenderingContext2D, avatar: Avatar, facing: keyof typeof heads) {
  const { light, shade, trim } = outfits[avatar.outfit]
  const side = facing === 'side'
  const back = facing === 'back'
  ctx.fillStyle = ink
  switch (accessories[avatar.accessory]) {
    case 'Gafas':
      if (!back) {
        ctx.fillRect(side ? -3 : -6, -17, side ? 10 : 12, 1)
        for (const x of side ? [2] : [-6, 1]) {
          pixels(ctx, ['.iii.', 'ilLli', 'illli', '.iii.'], { i: ink, l: '#589a9c', L: '#dcf0c9' }, x, -18)
        }
      }
      break
    case 'Auriculares':
      ctx.fillRect(-6, -29, 12, 2)
      ctx.fillRect(-8, -22, 4, 6)
      if (!side) ctx.fillRect(5, -22, 3, 6)
      ctx.fillStyle = trim
      ctx.fillRect(-5, -29, 10, 1)
      ctx.fillRect(-7, -21, 2, 4)
      if (!side) ctx.fillRect(6, -21, 1, 4)
      break
    case 'Pañuelo':
      pixels(ctx, ['.iiiiiiiiii.', 'iaaggaaaaaai', '.ibabbbbabi.', '...iiiii....'], { i: ink, a: '#ed9976', b: '#b4564d', g: '#ffcd9a' }, -6, -15)
      pixels(ctx, ['iaai', 'iabi', 'ibbi', '.ii.'], { i: ink, a: '#ed9976', b: '#b4564d' }, side ? -6 : 2, -12)
      break
    case 'Gorro':
      pixels(ctx, [
        '....iiiiiiii....', '...iaabaaabai...', '..iaabaaaabaai..', '..iabbabbabbai..',
        '.iggggggggggggi.', '.iggggmmggggggi.', '..iiiiiiiiiiii..',
      ], { i: ink, a: light, b: shade, g: light, m: trim }, -8, -30)
      break
    case 'Linterna':
      ctx.fillRect(-7, -23, 14, 2)
      if (!back) pixels(ctx, ['.iiii.', 'imLLmi', 'imLLmi', '.iiii.'], { i: ink, m: metal, L: '#fff2bb' }, side ? 2 : -3, -24)
      break
  }
}

export function drawAvatar(ctx: CanvasRenderingContext2D, avatar: Avatar, x: number, y: number, direction = 1, frame = 1) {
  const facing = direction === 3 ? 'back' : direction === 1 ? 'front' : 'side'
  const skin = skins[avatar.skin]
  const outfit = outfits[avatar.outfit]
  const step = frame === 0 ? -1 : frame === 2 ? 1 : 0
  ctx.save()
  ctx.translate(Math.round(x), Math.round(y))
  if (direction === 2) ctx.scale(-1, 1)
  ctx.fillStyle = '#15273359'
  ctx.fillRect(-6, 0, 12, 2)
  ctx.fillRect(-4, -1, 8, 1)

  const boot = { i: ink, d: '#364656', t: '#83725f' }
  if (facing === 'side') {
    pixels(ctx, ['iddi', 'iddi', 'idti', '.iiii'], boot, -2 - step * 2, -5)
    pixels(ctx, ['iddi.', 'iddi.', 'idtti', '.iiii'], boot, -1 + step * 2, -5)
  } else {
    pixels(ctx, ['iddi', 'iddi', 'idti', '.iii'], boot, -4, -5 + Math.min(step, 0))
    pixels(ctx, ['iddi', 'iddi', 'itdi', 'iii.'], boot, 0, -5 - Math.max(step, 0))
  }

  if (step) ctx.translate(0, -1)
  const uniform = facing === 'side' ? sideUniform : facing === 'back' ? backUniform : frontUniforms[outfit.cut]
  pixels(ctx, uniform, uniformPalette(outfit), -8, -14)
  const hand = { i: ink, t: skin.shade, s: skin.light }
  if (facing === 'side') {
    pixels(ctx, ['isi', 'iti', '.i.'], hand, -1 - step * 2, -10)
  } else {
    pixels(ctx, ['isi', 'iti', '.i.'], hand, -7, -9 + step)
    pixels(ctx, ['isi', 'iti', '.i.'], hand, 4, -9 - step)
  }
  drawHead(ctx, avatar, facing)
  drawAccessory(ctx, avatar, facing)
  ctx.restore()
}

export function drawOutfitIcon(ctx: CanvasRenderingContext2D, outfit: number) {
  ctx.clearRect(0, 0, 20, 16)
  const uniform = outfits[outfit]
  pixels(ctx, frontUniforms[uniform.cut], uniformPalette(uniform), 2, 3)
}
