import { pixelShape, rect } from '../components/PixelCanvas.tsx'
import { drawAvatar } from './avatarArt.ts'
import type { Avatar } from './avatar.ts'
import type { MapGeometry } from './mapViewport.ts'
import type { Biome, BridgeStyle, SpriteId, WorldLayout } from './worldLayout.ts'

type Point = [number, number]
type Colorway = readonly [sand: string, cliff: string, grass: string, shade: string, light: string]
export const mapWidth = 600
export const mapHeight = 360
// El atlas pinta también el mar de los márgenes para que el encuadre panorámico parezca una carta náutica.
export const seaExtent = { left: -150, top: -60, right: 750, bottom: 420 }
export const terrainWidth = seaExtent.right - seaExtent.left
export const terrainHeight = seaExtent.bottom - seaExtent.top

const amber: Colorway = ['#efd499', '#b87559', '#acbd68', '#829f63', '#d9d887']
const moss: Colorway = ['#e3c996', '#a77e68', '#74aa85', '#538b75', '#a3c599']
const violet: Colorway = ['#ead1a8', '#946771', '#a6a2c6', '#7d85ac', '#cec4e0']
const coral: Colorway = ['#f0d2ae', '#a8655c', '#cf9a86', '#a9726d', '#ecbfa6']
const slate: Colorway = ['#ddd3bb', '#7c7885', '#8fa8a4', '#69838a', '#bccfc5']
export const biomes: Record<Biome, Colorway> = { amber, moss, violet, coral, slate }
/** Banderín de cada bioma, el mismo tono que el rótulo de la isla. */
const pennants: Record<Biome, string> = { amber: '#e4ab5e', moss: '#bee39e', violet: '#d5b6ea', coral: '#f2a48c', slate: '#b9d2d4' }

const islands: { x: number; y: number; shore: Point[]; color: Colorway; rooms: Point[]; pedestals: Point[]; grove: Point[] }[] = [
  { x: 220, y: 58, color: amber,
    shore: [[0, 41], [13, 41], [13, 23], [32, 23], [32, 13], [62, 13], [62, 2], [108, 2], [108, 10], [134, 10], [134, 22], [153, 22], [153, 63], [142, 63], [142, 79], [113, 79], [113, 88], [67, 88], [67, 81], [25, 81], [25, 72], [0, 72]],
    rooms: [[55, 40], [115, 33], [68, 69]], pedestals: [[43, 55], [115, 46], [78, 81]],
    grove: [[28, 53], [45, 26], [139, 45], [115, 69]] },
  { x: 65, y: 195, color: moss,
    shore: [[0, 36], [18, 36], [18, 22], [29, 22], [29, 11], [67, 11], [67, 0], [115, 0], [115, 11], [145, 11], [145, 39], [156, 39], [156, 64], [137, 64], [137, 83], [103, 83], [103, 94], [46, 94], [46, 81], [16, 81], [16, 65], [0, 65]],
    rooms: [[37, 43], [76, 69], [117, 36]], pedestals: [[38, 56], [80, 82], [119, 53]],
    grove: [[25, 66], [58, 32], [98, 17], [127, 66], [59, 86]] },
  { x: 370, y: 190, color: violet,
    shore: [[0, 33], [15, 33], [15, 18], [33, 18], [33, 10], [63, 10], [63, 0], [112, 0], [112, 13], [135, 13], [135, 23], [153, 23], [153, 63], [140, 63], [140, 78], [112, 78], [112, 91], [64, 91], [64, 84], [38, 84], [38, 70], [11, 70], [11, 57], [0, 57]],
    rooms: [[40, 43], [79, 65], [116, 29]], pedestals: [[43, 57], [80, 78], [116, 43]],
    grove: [[22, 65], [56, 27], [85, 17], [125, 58], [106, 76]] },
]

export const nodes = Object.fromEntries(islands.flatMap(({ x, y, pedestals }, i) =>
  pedestals.map(([a, b], j) => [`${i + 1}-${j + 1}`, { x: x + a, y: y + b }])))
export const islandLabels = islands.map(({ x, y, shore }) => ({
  x: x + Math.round(Math.max(...shore.map(([a]) => a)) / 2),
  y: y + Math.max(...shore.map(([, b]) => b)) + 16,
}))
export const islandBounds = islands.map(({ x, y, shore }, i) => ({
  left: x - 2,
  right: x + Math.max(...shore.map(([a]) => a)) + 2,
  top: y - 16,
  bottom: islandLabels[i].y + 14,
}))
const tallestIsland = Math.max(...islandBounds.map(({ top, bottom }) => bottom - top))
const violetBounds = islandBounds[2]
/** Geometría de cámara del mapa de la demo: el encuadre panorámico va de la isla 2 a la 3. */
export const islandsGeometry: MapGeometry = {
  width: mapWidth,
  height: mapHeight,
  overview: { left: islandBounds[1].left, right: violetBounds.right, top: islandBounds[0].top, bottom: violetBounds.bottom },
  tallestIsland,
  firstStationY: Math.min(...Object.values(nodes).map(({ y }) => y)),
  island: (id) => islandBounds[Number(id.split('-')[0]) - 1],
  stationPosition: (id) => stationPosition(id),
}
const bridges: { between: [string, string]; ends: [Point, Point]; style: BridgeStyle }[] = [
  { between: ['1', '2'], ends: [[255, 132], [185, 213]], style: 'lights' },
  { between: ['1', '3'], ends: [[342, 131], [403, 213]], style: 'walkway' },
  { between: ['2', '3'], ends: [[207, 253], [383, 245]], style: 'cable' },
]

export function stationPosition(id: string) {
  const { x, y } = nodes[id]
  return { x: x - 18, y: y + 3 }
}

export function routePoints(from: string, to: string) {
  const [a] = from.split('-')
  const [b] = to.split('-')
  const bridge = a === b ? undefined : bridges.find(({ between }) => between.includes(a) && between.includes(b))
  const turns = bridge ? (bridge.between[0] === a ? bridge.ends : [...bridge.ends].reverse()) : []
  return [stationPosition(from), ...turns.map(([x, y]) => ({ x, y })), stationPosition(to)]
}

function segment([ax, ay]: Point, [bx, by]: Point, step: number, draw: (x: number, y: number) => void) {
  const count = Math.ceil(Math.hypot(bx - ax, by - ay) / step)
  for (let i = 0; i <= count; i++) draw(ax + (bx - ax) * i / count, ay + (by - ay) * i / count)
}

function foliage(ctx: CanvasRenderingContext2D, x: number, y: number, color: Colorway, pine: boolean) {
  rect(ctx, color[3], x - 7, y - 1, 15, 5)
  rect(ctx, '#8f6252', x - 1, y - 9, 4, 10)
  rect(ctx, '#c08963', x - 1, y - 7, 1, 8)
  if (pine) {
    for (let i = 0; i < 3; i++) rect(ctx, '#30585c', x - 3 - i * 2, y - 23 + i * 5, 8 + i * 4, 7)
    rect(ctx, color[4], x - 2, y - 22, 3, 7)
  } else {
    rect(ctx, '#3c685d', x - 8, y - 16, 17, 10)
    rect(ctx, '#4c846a', x - 9, y - 20, 18, 9)
    rect(ctx, color[4], x - 5, y - 22, 10, 4)
    rect(ctx, '#44755f', x - 12, y - 15, 7, 6)
    rect(ctx, '#5a9474', x + 6, y - 16, 6, 6)
  }
}

function drawSprite(ctx: CanvasRenderingContext2D, x: number, y: number, rows: readonly string[], palette: Record<string, string>) {
  const ox = Math.round(x)
  const oy = Math.round(y)
  rows.forEach((row, dy) => {
    for (let dx = 0; dx < row.length; dx++) {
      const color = palette[row[dx]]
      if (color) {
        ctx.fillStyle = color
        ctx.fillRect(ox + dx, oy + dy, 1, 1)
      }
    }
  })
}

const indibilPalette: Record<string, string> = {
  o: '#181e26',
  k: '#64544c',
  L: '#f8efdc',
  S: '#ebd9be',
  a: '#d3bd98',
  u: '#aa9272',
  v: '#1c1c28',
  w: '#302c3b',
  d: '#283942',
  b: '#46646e',
  B: '#779a9c',
  h: '#b7d1c8',
  c: '#262e38',
}

const indibilSprite = [
  '..kkkkkkkkkkkkkkkkkkkkkkkkkk..',
  '..kLLLLLLLLLLLLLLLLLLLLLLLLk..',
  '...kSSaSSSSSSSoBhoSSSSSSSSk...',
  '...kSSSSSSSSSoSoBboSSSSSSSk...',
  '...kSSSaSSSSohSoBboSSSaSSSk...',
  '...kSSSSSSSoBoSoBboSSSSSSSk...',
  '...kSSaSSSoBoSSoBboLLLLSSSk...',
  '...kSSSSLoBoBbhBoBoSSLLLSSk...',
  '...kSSLLoBoSBbhbBoSSLLaSSSk...',
  '...kSLLaSoBoBBbBoBboSLLLSSk...',
  '...kLLaSukoBbhbBoBbhkoLLSSk...',
  '...kSSukvvobBbhBoBbhvvkuSSk...',
  '...kSSukvvoBbbBboBbbvvkuSSk...',
  '...kSaakvvoBBhbboBbhBvkuSSk...',
  '...kSSukvvoBbbbooBbhBbkuSSk...',
  '...kSSukvvoBbhbooBBhboBkuSk...',
  '...kSaakvvoBbbboobbbboBkuSk...',
  '...kSSukvvoBbhboobbbvoBkuSk...',
  '...kSSukvvohBBboBvobBovuSSk...',
  '...kSSukoohBBbvoBvoBboBkuSk...',
  '.oohhhhhhuvBBbvoBvoBboBkuSk...',
  'ohBBohkkuvvboBvoBvoBboBkuSk...',
  '.ookSSukvvvboBvoBvoBboBkuSk...',
  '...kSSukwwvboBvoBvoBboBkuSk...',
  '...kSSukvooBBBBBBBBBBbvuSSk...',
  '...kSSukvodbbbbbbbbbbduuSSk...',
  '...kkkkkkooooooooooooookkkk...',
]

const pagesosPalette: Record<string, string> = {
  o: '#1b2227',
  d: '#394340',
  b: '#5e6a60',
  B: '#919d8b',
  h: '#cfd4bf',
  p: '#50423f',
  P: '#e0caa0',
  m: '#bc9f75',
  r: '#8e7556',
}

const pagesosSprite = [
  '.............oooo...........',
  '............oBhhBo..........',
  '............obBBbo..........',
  '.....oooo...oBBBBbo.........',
  '....ohBBho..oBbhbbo.........',
  '...ohBdbBho..obBbo..........',
  '...oBhbbhBo..ooBboooooooo...',
  '....oBhhBo..oBBbBBbBhhhhBBo.',
  '....ooBboo.oBBhBBhBBooBBBhoo',
  '...oBBBBbo.oBbhBbhBbo.oBboo.',
  '..oBboBbhboobhbBBhbBo..oBo..',
  '..oBo.oBbbboBhbBbhbBbo.oBo..',
  '.oBBo.oBbhboBboBbhbBbooBo...',
  'oBhBBbobbbboBboBBBBbboo.....',
  'oBbhBboBhBboBbobbbbbbo......',
  'oBBbBboBhBboBboBBhBBbo......',
  'oBbhBboBhBboBboBbhBbhbo.....',
  '.oBBBboBhBbooo.oBbhBbhbo....',
  '..ooooBhbBBbo..oBboobBbo....',
  '....oBhbBBhbo..oBbo.oBbo....',
  '....oBhbBBhbo..oBbo.oBbo....',
  '....oBhbBBhbo..oBbo.oBbo....',
  '....oBhbBBhbo..oBbo.oBbo....',
  '....oBbbBbbbo..obbo.obbo....',
  '....oBbo.oBbo..oBbo.oBbo....',
  '..pppppppppppppppppppppp....',
  '..pPPPPPPPPPPPPPPPPPPPPp....',
  '..pPmmmmmmmmmmmmmmmmmmPp....',
  '..pPmrrrrrrrrrrrrrrrrrPp....',
  '..pppppppppppppppppppppp....',
]

const seuVellaPalette: Record<string, string> = {
  o: '#4a3632',
  w: '#28212b',
  s: '#8c613e',
  m: '#b98b52',
  g: '#dbb26d',
  l: '#efd392',
  h: '#f8e9bf',
  c: '#494047',
}

const seuVellaSprite = [
  '..........o..o..o..o..............',
  '..........oh.oh.oh.oh.............',
  '..........oloolooloomo............',
  '..........olwglwglwmo.............',
  '..........olwglwglwmo.............',
  '.........oolwglwglwmoo............',
  '.........ohlwglwglwmho............',
  '.........olgglgglggmmo............',
  '........olhhhhhhhhhhlmo...........',
  '........oosssssssssssso...........',
  '.........ollggglggmmo.............',
  '.........olwggwwgmwmo.............',
  '.........olwggwcgmwmo.............',
  '.........olwggwwgmwmo.............',
  '.........olwggwwgmwmo.............',
  '.........ollggglggmmo.............',
  '.........ollggglhgmmo.............',
  '.........olwggghchmmo..ooooo......',
  '.........olwggglhgmmo.olggmmo.ooo.',
  '.........ollggggggmmoolhgwhmoolmo.',
  '.......o.ollggwgmgmmoolhgwhmoolmo.',
  '......ohoollggwgmgmmoolgggmmoogmo.',
  '......olmolgggwgggmmoolggggmoogmo.',
  '..oooooomolgggggggmmooolgggggggmo.',
  '.ollllggmolgggwgggmmooolglglglgmo.',
  '.olgggggmolgggwgggmmooolslglglsmo.',
  '.olggmggmolgggggggmmooolslslglsmo.',
  '.olgggggmolgggggggmmooolglglglwmo.',
  '.olggwwgmolgggggggmmooolslglglwmo.',
  '.olggwwgmolgggggggmmooolslglglgmo.',
  'ollllllllllllllllllllllllllllllllo',
  'ollllllllggggggggggggggggggmmmmmmo',
  'olggggmggggggggggmggggggggmggmmmso',
  'olggmgggggmggggggggmggggmggggmmmso',
  'ommmmmmmmmmmmmmmmmmmmmmmmmmmmmmmso',
  'oooooooooooooooooooooooooooooooooo',
]

const paeriaPalette: Record<string, string> = {
  o: '#2b2426',
  r: '#6b4636',
  L: '#efe2c6',
  S: '#d9c6a2',
  a: '#b29d7a',
  m: '#9c8566',
  u: '#5a4c45',
  w: '#2e3b3f',
  y: '#e2b04a',
  R: '#b23d33',
  g: '#5d5452',
}

const carrerPalette: Record<string, string> = {
  o: '#2a2430',
  L: '#f3e6c8',
  C: '#e8d6b0',
  c: '#c4ab84',
  D: '#d9a86c',
  d: '#b5824f',
  w: '#4c5d78',
  b: '#8fa6c0',
  q: '#5b5268',
  Q: '#7d7290',
  i: '#c9b6d6',
  y: '#ffd27a',
  Y: '#f0a24a',
  l: '#fff1b8',
  s: '#fff6d6',
  p: '#a89c8f',
  P: '#cfc3b2',
  h: '#e8b896',
  k: '#3a3440',
  K: '#8b3f3f',
}

const gardenyPalette: Record<string, string> = {
  o: '#3d2f2a',
  L: '#efd8a6',
  S: '#d6b37c',
  M: '#a98458',
  m: '#bf9a66',
  w: '#2a2228',
  T: '#8a7a70',
  t: '#6a5c56',
}

const paeriaSprite = [
  '.ooooooooooooooooooooooooooooooo.',
  'orrrrrrrrrrrrrrrrrrrrrrrrrrrrrrro',
  '.oLLLLLLLLLLLLLLLLLLLLLLLLLLLLLo.',
  '.oSSSSSSSSSSSSSSSSSSSSSSSSSSSSSo.',
  '.oSSSSSSSSSSSSSSSSSSSSSSSSSSSSSo.',
  '.oSSSuSuSuSSSSuSuSuSSSSuSuSuSSSo.',
  '.oSSuwuwuwuSSuwuwuwuSSuwuwuwuSSo.',
  '.oSSLwLwLwLSSLwLwLwLSSLwLwLwLSSo.',
  '.oSSLwLwLwLSSLwLwLwLSSLwLwLwLSSo.',
  '.oSSLwLwLwLSSLwLwLwLSSLwLwLwLSSo.',
  '.oSSLwLwLwLSSLwLwLwLSSLwLwLwLSSo.',
  '.oSSLwLwLwLSSLwLwLwLSSLwLwLwLSSo.',
  '.oSmmmmmmmmmmmmmmmmmmmmmmmmmmmSo.',
  '.oSSSSSSSSSSSSSSSSSSSSSSSSSSSSSo.',
  '.ommmmmmmmmmmmmmmmmmmmmmmmmmmmmo.',
  '.oLyyyyLyyyyLLLLLLLLLyyyyLyyyyLo.',
  '.oSyRRySyRRySSaaaaaSSyRRySyRRySo.',
  '.oSyRRySyRRySaaoooaaSyRRySyRRySo.',
  '.oayyyySyyyySagogogaayyyySyyyySo.',
  '.oSyRRySyRRySaogogoaSyRRySyRRySo.',
  '.oSyRRySyRRySagogogaSyRRySyRRySo.',
  '.oSyyyySyyyyaaogogoaSyyyySyyyyao.',
  '.oSSyySSSyySSagogogaSSyySSSyySSo.',
  '.oSSSSSSSSSSSaogogoaSSSSSSSSSSSo.',
  '.oaSSaSSaSSaSagogogaaSSaSSaSSaSo.',
  '.oSSSSSSSSSSSaogogoaSSSSSSSSSSSo.',
  '.oSSSSSSSSSSSagogogaSSSSSSSSSSSo.',
  'ooooooooooooooooooooooooooooooooo',
]

const carrerSprite = [
  'oooooooooooo...................',
  'oLLLLLLLLLLo.......oooooooooooo',
  'oooooooooooo.......oLLLLLLLLLLo',
  'oCCCCCCCCCco.......oooooooooooo',
  'oCwwwCwwwCco.......odDDDDDDDDDo',
  'oCwbwCwbwCcooooooooodDwwwDwwwDo',
  'oCwwwCwwwCcoosooosoodDwbwDwbwDo',
  'oowwwowwwocosssQsssodDwwwDwwwDo',
  'ooooooooooooqsQQQsqodowwwowwwoo',
  'oCCCCCCCCCcoiQyQiQioooooooooooo',
  'oCwwwCwwwCcooooooooodDDDDDDDDDo',
  'oCwbwCwbwCcoqQQoQQqodDwwwDwwwDo',
  'oCwwwCwwwCcoiQlllQiodDwbwDwbwDo',
  'oowwwowwwocoqQQYQQqodDwwwDwwwDo',
  'ooooooooooooqQQQQQqodowwwowwwoo',
  'oCCCCCCCCCcoiQyQiQioooooooooooo',
  'oCwwwCwwwCcoqQQQQQqodDDDDDDDDDo',
  'oCwbwCwbwCcoqQQQQQqodDwwwDwwwDo',
  'oCwwwCwwwCcoiQyQiQiodDwbwDwbwDo',
  'oowwwowwwocoqQQQQQqodDwwwDwwwDo',
  'ooooooooooooqQQQQQqodowwwowwwoo',
  'oCCCCCCCCCcoiQyQiQioooooooooooo',
  'ooooooooooooqQQQQQqoooooooooooo',
  'oCYYYYCYYYcoqyYYYyqodYYYDYYYYDo',
  'oCYyyYCYYYcoqhYYYhqodYYYDYyyYDo',
  'oCYyyYCYYYcoqkyyyKqodYYYDYyyYDo',
  'oCYyyYCooocoqkQQQKqodoooDYyyYDo',
  'oCYyyYCYYYcoqkQQQkqodYYYDYyyYDo',
  'oCYYYYCYYYcoppPPPppodYYYDYYYYDo',
  'oCCCCCCCCCcoppPPPppodDDDDDDDDDo',
  'ooooooooooooooooooooooooooooooo',
]

const gardenySprite = [
  '.......................oLoLoLoLoLoLo......',
  '........o..............oLLLLLLLLLLLo......',
  '......oooooo...........oSSSSSSSSMMMo......',
  '......oLLLLo...........oSSSSSSSSMMMo......',
  '......oSSSSo...........oSSSSSSSSMMMo......',
  '......owSwSo...........oSSSwwSSSMMMo......',
  '......owSwSo...........oSSSwwSSSMMMo......',
  '......oSSSSo...........oSSSwwSSSMMMo......',
  '......oSSSSoooooooooooooSSSSSSSSMwMo......',
  '......oSwSSoTTTTTTTTTTToSmSSmSSmMwMo......',
  '......oSwSSoTTTTTTTTTTToSSSSSSSSMwMo......',
  '......oSSSSotttttttttttoSSSwwSSSMMMo......',
  '....oLoSSSSotttttttttttoSSSwwSSSMMMoLo....',
  '....oMooooooooooooooooooSSSwwSSSMMMoMo....',
  '....oMMoMMMMMMMMMMMMMMMoSSSSSSSSMMMoMo....',
  '....ooooSSSSSSSSSSSSSSSoSmSSmSSmMMMooo....',
  'ooooooooSSwSSSoSSSSwSSSoSSSSSSSSMMoooooooo',
  'oLLLLLLoSSwSSoooSSSwSSSoSwSSSSwSMMoLLLLLLo',
  'oSSSSSMoSSSSSoooSSSSSSSoSSSSSSSSMMoSSSSSMo',
  'oSSSSSMoSSSSSoooSSSSSSSoSSSSSSSSMMoSSSSSMo',
  'oSSSSSMooooooooooooooooooooooooooooSSSSSMo',
  'oSSwSSMoLLLLLLLLLLLLLLLLLLLLLLLLLLoSSwSSMo',
  'oSSwSSMoSSSSSSSSSSSSSSSSSSSSSSSSSSoSSwSSMo',
  'oSSSSSMoSSSSSSSSSSSSSSSSSSSSSSSSSSoSSSSSMo',
  'oSSSSSMoSSmSSSmSSSMMooMMSSmSSSmSSSoSSSSSMo',
  'oSSSSSMoSSSSSSSSSSMooooMSSSSSSSSSSoSSSSSMo',
  'oSSSSSMoSSSSSSSSSSMooooMSSSSSSSSSSoSSSSSMo',
  'oSSSSSMomSSSmSSSmSMooooMmSSSmSSSmSoSSSSSMo',
  'oSSSSSMoSSSSSSSSSSMooooMSSSSSSSSSSoSSSSSMo',
  'oSSSSSMoSSSSSSSSSSMooooMSSSSSSSSSSoSSSSSMo',
  'oMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMo',
  'oooooooooooooooooooooooooooooooooooooooooo',
]

const templetePalette: Record<string, string> = {
  o: '#3b3440',
  L: '#f6ecc8',
  C: '#e6d6a6',
  c: '#bfae80',
  t: '#8a6a5c',
  w: '#3c4a8c',
  i: '#6e6a88',
  I: '#58546f',
  k: '#2a2530',
  b: '#2f4fa8',
}

const retaulePalette: Record<string, string> = {
  o: '#2a1f1c',
  R: '#b4402f',
  r: '#7e2a22',
  L: '#efe3c4',
  y: '#c89a3e',
  Y: '#f2cf5a',
  s: '#7fa0b0',
  G: '#c9a04a',
  m: '#8a5a40',
  h: '#e8c090',
  f: '#e2b08c',
  W: '#e9e2cf',
  V: '#5f7a3a',
  k: '#3a2a22',
}

const torrePalette: Record<string, string> = {
  o: '#2f2c36',
  L: '#eee6d2',
  C: '#c9c1ae',
  c: '#9d9584',
  k: '#3e3b46',
  b: '#4d8a6e',
  w: '#2a2f3a',
  h: '#e8c09a',
  R: '#c0394a',
  Y: '#f08a2a',
  y: '#ffd45a',
}

const templeteSprite = [
  '.............ooooo.............',
  '............oLLwLLo............',
  '............oLLwLLo............',
  '............occccco............',
  '.........otcccccccccco.........',
  '.......oLLLLLLLLLLLLLLLL.......',
  '.....ottLtttLtttLttLtttLto.....',
  '....otLLLLLLLLLLLLLLLLLLLLo....',
  '....otttLtttLtttLttLtttLtto....',
  '...otLLLLLLLLLLLLLLLLLLLLLLo...',
  '..oLLLLLLLLLLLLLLLLLLLLLLLLLo..',
  '..oCCCCCCCCCCCCCCCCCCCCCCCCCo..',
  '..oCcCcCcCcCcCcCcCcCcCcCcCcCo..',
  '..occccccccccccccccccccccccco..',
  '..ooooooooooooooooooooooooooo..',
  '....LLLIIILLLIIILLLIIILLLII....',
  '....ILcIIIILcIIIILcIIIILcII....',
  '....iCciiiiCciiiiCciiiiCcii....',
  '....iCciiiiCciiiiCciiiiCcii....',
  '....iCcooooCcooooCcooooCcii....',
  '....iCcokokCcokokCcokokocii....',
  '....iCcoioiCcoioiCcoioiocii....',
  '....iCcoioiCcoioiCcoioiocii....',
  '....LLLLiiLLLLiiLLLLiiLLLLiooo.',
  '....LLLL..LLLL..LLLL..LLLL.ooo.',
  '.oLLLLLLLLLLLLLLLLLLLLLLLLLLLo.',
  '.oCCCCCCCCCCCCCCCCCCCCCCCCCCCo.',
  '.obbwbbbbbbbbbbwbbbbbbbbbbwbbo.',
  '.oCCCCCCCCCCCCCCCCCCCCCCCCCCCo.',
  '.ooooooooooooooooooooooooooooo.',
]

const retauleSprite = [
  '............ooooooo............',
  'ooooooooooooyyyyyyyoooooooooooo',
  'orrrrryyyyyyysssssyyyyyyyrrrrro',
  'oRRRRRysssssysososysssssyRRRRRo',
  'oRRRRRysososysssssysososyRRRRRo',
  'oRRLRRysRsRsysssssysRsRsyRRLRRo',
  'oRLoLRysssssyyyyyyysssssyRLoLRo',
  'oRRLRRyyyyyyyyoyoyyyyyyyyRRLRRo',
  'oRRRRRyGYYYGyGYYYGyGYYYGyRRRRRo',
  'oRRRRRyGGhGGyGGkGGyGGhGGyRRRRRo',
  'oRRRRRyWGfGWyGGfGGyGGfGGyRRRRRo',
  'oRRRRRyWRRRWyGRRRGyGVRVGyRRRRRo',
  'oRRLRRyWRRRWyGRWRGyGVRVGyRRLRRo',
  'oRLoLRyWRRRWyGRRRGyGkVVGyRLoLRo',
  'oRRLRRyWRkRWyGRWRGyGVVVGyRRLRRo',
  'oRRRRRyGRRRGyGRRRGyGVVVGyRRRRRo',
  'oRRRRRyGRRRGyGRWRGyGVVVGyRRRRRo',
  'oRRRRRyGRRRGyVRRRGyGVVVGyRRRRRo',
  'oRRLRRymmVVVyVRRRmymmmmmyRRLRRo',
  'oRLoLRymmVVVVVmmmmymmmmmyRLoLRo',
  'oRRLRRymmmmmymmmmmymmmmmyRRLRRo',
  'oRRRRRyoooooyoooooyoooooyRRRRRo',
  'oRRRRRyyyyyyyyyyyyyyyyyyyRRRRRo',
  'oyyyyyyyyyyyyyyyyyyyyyyyyyyyyyo',
  'oymYYYmymYYYmymYYYmymYYYmymYYYm',
  'oymmfmmymmfmmymmfmmymmfmmymmfmm',
  'oymRRRmymRRRmymWWWmymRRRmymRRRm',
  'oymRRRmymRRRmymWWWmymRRRmymRRRm',
  'oymRRRmymRRRmymWWWmymRRRmymRRRm',
  'oymmmmmymmmmmymmmmmymmmmmymmmmm',
  'oyyyyyyyyyyyyyyyyyyyyyyyyyyyyyo',
  'ooooooooooooooooooooooooooooooo',
]

const torreSprite = [
  '.........ooooo.........',
  '........oLLLLco........',
  '........oLLLLco........',
  '........ooooooo........',
  '..........LCo..........',
  '..........LCo..........',
  '..........Lkk..........',
  '..........LCo..........',
  '..........Lkk..........',
  '..........LCo..........',
  '.......ooooooooo.......',
  '.......obbbbbbbo.......',
  '......oLCCCCCCCco......',
  '......oLCCCCCCCco......',
  '......okkkkkkkkco......',
  '......oLwwCwwCwco......',
  '......oLwwCwwCwco......',
  '......oLCCCCCCkco......',
  '.ooooooooooooooooooooo.',
  '.o.o..oLhoChoCRoo.o..o.',
  '.o.o..oLCoCCoCRoo.o..o.',
  '.okkkkkkkkkkkkkkkkkkko.',
  '.ooooooooooooooooooooo.',
  '..L.oLLLLLLLLLLLLLo.L..',
  '..L.oCcLcCcCcCcLcCo.L..',
  '....oCcCcCcCcCcCcCo....',
  'oooooCcCcCcCcCcCcCo....',
  'oRRRoCcCcCcCcCcCcCo....',
  'oRLRoCcCcCcCcCcCcCo....',
  'oRLRoCcCcCcCcCcCcCo....',
  'oRLRoCcCcCcCcCcCcCo....',
  'oRLRoCcCcCcCcoooooooo..',
  'oRRRoCcCcCcCcokkkkkko..',
  'oRLRoCcCcCcCcokkykkko..',
  'oRRRoCcCcCcCcokYYYYko..',
  'okkkoCcCcCcCcokYYYYko..',
  'oRRRoCcCcCcCcokkkkkko..',
  'oooooCcCcCcCcoooooooo..',
  'occccccccccccccccccccco',
  'ooooooooooooooooooooooo',
]

const monuments: { rows: readonly string[]; palette: Record<string, string>; at: Point; shadow: [number, number, number, number] }[][] = [
  [
    { rows: indibilSprite, palette: indibilPalette, at: [-15, -25], shadow: [-14, -3, 29, 7] },
    { rows: pagesosSprite, palette: pagesosPalette, at: [-11, -28], shadow: [-12, -3, 27, 7] },
    { rows: seuVellaSprite, palette: seuVellaPalette, at: [-10, -34], shadow: [-12, -4, 38, 9] },
  ],
  [
    { rows: paeriaSprite, palette: paeriaPalette, at: [-16, -26], shadow: [-17, -2, 35, 6] },
    { rows: carrerSprite, palette: carrerPalette, at: [-15, -29], shadow: [-16, -1, 33, 5] },
    { rows: gardenySprite, palette: gardenyPalette, at: [-14, -30], shadow: [-15, -1, 44, 6] },
  ],
  [
    { rows: templeteSprite, palette: templetePalette, at: [-15, -29], shadow: [-16, -1, 33, 5] },
    { rows: retauleSprite, palette: retaulePalette, at: [-15, -31], shadow: [-16, -1, 33, 5] },
    { rows: torreSprite, palette: torrePalette, at: [-11, -39], shadow: [-12, -1, 25, 5] },
  ],
]

// Cada sprite del generador apunta a un monumento de Lleida o a una de las casas dibujadas con site().
const buildingArt: Record<SpriteId, typeof monuments[number][number] | number> = {
  indibil: monuments[0][0], pagesos: monuments[0][1], 'seu-vella': monuments[0][2],
  paeria: monuments[1][0], carrer: monuments[1][1], gardeny: monuments[1][2],
  templete: monuments[2][0], retaule: monuments[2][1], torre: monuments[2][2],
  biblioteca: 0, taller: 1, faro: 2,
}

/** Edificio centrado en x con la última fila de píxeles justo encima de base. */
function drawBuilding(ctx: CanvasRenderingContext2D, sprite: SpriteId, x: number, base: number, color: Colorway) {
  const art = buildingArt[sprite]
  if (typeof art === 'number') {
    site(ctx, x, base - (art === 2 ? 2 : 1), art, color)
    return
  }
  const { rows, palette, at: [dx, dy], shadow: [sx, sy, w, h] } = art
  const left = x - (rows[0].length >> 1)
  const top = base - rows.length
  rect(ctx, color[3], left + sx - dx, top + sy - dy, w, h)
  drawSprite(ctx, left, top, rows, palette)
}

function lleidaMonument(ctx: CanvasRenderingContext2D, x: number, y: number, monument: typeof monuments[number][number], color: Colorway) {
  const { rows, palette, at: [dx, dy], shadow: [sx, sy, w, h] } = monument
  rect(ctx, color[3], x + sx, y + sy, w, h)
  drawSprite(ctx, x + dx, y + dy, rows, palette)
}

function site(ctx: CanvasRenderingContext2D, x: number, y: number, kind: number, color: Colorway) {
  rect(ctx, color[3], x - 15, y - 4, 31, 11)
  if (kind === 2) {
    rect(ctx, '#564757', x - 7, y - 29, 14, 31)
    rect(ctx, '#eed6af', x - 5, y - 25, 10, 26)
    rect(ctx, '#bd715d', x - 5, y - 14, 10, 5)
    rect(ctx, '#917663', x - 2, y - 6, 4, 7)
    rect(ctx, '#ffdf84', x - 6, y - 29, 12, 7)
    rect(ctx, '#805364', x - 8, y - 31, 16, 3)
    rect(ctx, '#805364', x - 4, y - 33, 8, 2)
  } else {
    rect(ctx, '#67545b', x - 11, y - 17, 22, 18)
    rect(ctx, kind ? '#cf967b' : '#f1d5a5', x - 9, y - 15, 18, 15)
    rect(ctx, '#443e54', x - 2, y - 9, 5, 9)
    rect(ctx, '#5d777d', x - 8, y - 12, 4, 4)
    rect(ctx, '#eed4a5', x - 8, y - 10, 4, 1)
    const roof = kind ? '#5d6a82' : '#986170'
    for (let row = 0; row < 3; row++) rect(ctx, roof, x - 7 - row * 2, y - 23 + row * 3, 14 + row * 4, 4)
    rect(ctx, '#cf9583', x - 6, y - 23, 11, 1)
  }
}

// Pont de les llums (1-2), passarel·la de fusta (1-3) y pont de la Universitat (2-3)
function drawBridge(ctx: CanvasRenderingContext2D, { ends: [a, b], style }: { ends: [Point, Point]; style: BridgeStyle }) {
  const pass = (draw: (x: number, y: number, i: number) => void) => {
    let step = 0
    segment(a, b, 4, (x, y) => draw(x, y, step++))
  }
  if (style === 'lights') pass((x, y, i) => {
    if (i % 4 !== 2) return
    const glow = ['#3fd6a0', '#7a5cff', '#2f8cff'][i % 3]
    for (let row = 0; row < 4; row++) rect(ctx, glow, x + 3 + row % 2, y + 7 + row * 2, 7 - row, 1)
    rect(ctx, '#bfe9ff', x + 4, y + 7, 4, 1)
  })
  pass((x, y, i) => {
    rect(ctx, '#234950', x - 4, y - 5, 9, 13)
    if (style === 'lights') {
      rect(ctx, '#8d909c', x - 3, y - 4, 7, 8)
      rect(ctx, '#b7b9c3', x - 3, y - 4, 6, 2)
    } else if (style === 'walkway') {
      rect(ctx, '#a2a7ad', x - 3, y - 4, 7, 8)
      rect(ctx, i % 2 ? '#b98a55' : '#a87a48', x - 2, y - 3, 5, 6)
      rect(ctx, '#d9b47c', x - 2, y - 3, 5, 1)
    } else {
      rect(ctx, '#e9ecef', x - 3, y - 4, 7, 7)
      rect(ctx, '#6d7a86', x - 3, y + 3, 7, 2)
      rect(ctx, '#59636e', x - 3, y - 6, 7, 1)
      if (i % 2) rect(ctx, '#59636e', x, y - 5, 1, 1)
    }
  })
  if (style === 'lights') pass((x, y, i) => {
    rect(ctx, '#b8dcff', x + 4, y - 9 + [0, 2, 3, 2][i % 4], 1, 1)
    rect(ctx, '#b8dcff', x - 4, y - 6 + [0, 2, 3, 2][(i + 2) % 4], 1, 1)
    if (i % 4) return
    rect(ctx, '#3a3f4a', x + 4, y - 10, 1, 9)
    rect(ctx, '#3a3f4a', x - 4, y - 7, 1, 7)
    rect(ctx, '#ffe9a8', x + 3, y - 11, 3, 1)
    rect(ctx, '#ffe9a8', x - 5, y - 8, 3, 1)
  })
  if (style === 'walkway') pass((x, y, i) => {
    rect(ctx, '#e0c08e', x + 4, y - 7, 1, 7)
    rect(ctx, '#e0c08e', x + 2, y - 7, 4, 1)
    if (i % 4 !== 1) return
    rect(ctx, '#3b4048', x - 6, y - 17, 4, 16)
    rect(ctx, '#9aa3ae', x - 5, y - 16, 2, 15)
    rect(ctx, '#d0d6dd', x - 5, y - 16, 1, 15)
  })
  if (style !== 'cable') return
  for (const [t, lean] of [[.3, -1], [.7, 1]] as const) {
    const base: Point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    const top: Point = [base[0] + lean * 10, base[1] - 34]
    for (let k = 0; k < 7; k++) {
      const reach = 8 + k * 5
      segment(top, [top[0] - lean * reach, base[1] - 5], 2, (x, y) => rect(ctx, '#d4dde6', x, y, 1, 1))
    }
    segment([base[0], base[1] + 4], top, 1, (x, y) => {
      rect(ctx, '#f4f6f8', x - 1, y, 3, 1)
      rect(ctx, '#b9c2cc', x + 1, y, 1, 1)
    })
    rect(ctx, '#59636e', top[0] - 1, top[1] - 1, 3, 1)
  }
}

function drawSea(ctx: CanvasRenderingContext2D, left: number, top: number, width: number, height: number, time: number) {
  rect(ctx, '#1d4b58', left, top, width, height)
  for (let band = Math.floor(top / 27); band * 27 < top + height; band++) {
    const y = band * 27
    if (band % 2) rect(ctx, '#205461', left, y, width, 27)
    const phase = ((band * 19) % 48 + 48) % 48
    for (let x = Math.floor((left - phase) / 48) * 48 + phase; x < left + width; x += 48) {
      const crest = y + ((x + band * 11) % 21 + 21) % 21
      const phase = Math.floor(time / 160 + x / 96 + band) & 7
      rect(ctx, '#326871', x + phase, crest, 10, 1)
      rect(ctx, '#326871', x + phase + 4, crest + 2, 5, 1)
      if (phase >= 3 && phase <= 5) rect(ctx, '#407780', x + phase + 3, crest, 3, 1)
    }
  }
}

// Adornos del mar: solo colores ya usados en el mapa, sin ámbar ni lima, que son de foco y estado activo.
const chart = { deep: '#3d6f78', star: '#407780', foam: '#659096', wet: '#182e39', sand: '#dcb786', cream: '#f2e0b4' }

function compassRose(ctx: CanvasRenderingContext2D, x: number, y: number) {
  for (let i = 0; i < 32; i++) {
    const angle = i * Math.PI / 16
    rect(ctx, chart.deep, x + Math.round(Math.cos(angle) * 16), y + Math.round(Math.sin(angle) * 16), 1, 1)
  }
  const spike = (ux: number, uy: number, length: number, fill: string) => {
    for (let step = 0; step < length; step++) {
      const wide = Math.max(1, 3 - Math.floor(step * 3 / length))
      if (ux === 0) rect(ctx, fill, x - wide, y + uy * step, wide * 2 + 1, 1)
      else rect(ctx, fill, x + ux * step, y - wide, 1, wide * 2 + 1)
    }
  }
  for (const [ux, uy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    for (let step = 0; step < 10; step++) {
      const size = step > 5 ? 1 : 2
      rect(ctx, chart.deep, x + ux * step - (size >> 1), y + uy * step - (size >> 1), size, size)
    }
  }
  for (const [ux, uy] of [[1, 0], [0, 1], [-1, 0]] as const) spike(ux, uy, 15, chart.star)
  spike(0, -1, 15, chart.sand) // El norte en color arena para que la orientación se lea de lejos.
  rect(ctx, chart.cream, x - 1, y - 1, 3, 3)
}

function islet(ctx: CanvasRenderingContext2D, x: number, y: number, sand: string, cliff: string, tree: boolean) {
  pixelShape(ctx, chart.wet, [[x - 16, y + 2], [x - 8, y - 5], [x + 6, y - 6], [x + 16, y - 1], [x + 13, y + 7], [x - 12, y + 7]])
  pixelShape(ctx, cliff, [[x - 14, y + 2], [x - 7, y - 4], [x + 5, y - 5], [x + 14, y], [x + 11, y + 5], [x - 10, y + 5]])
  pixelShape(ctx, sand, [[x - 11, y + 1], [x - 6, y - 3], [x + 4, y - 3], [x + 11, y], [x + 8, y + 3], [x - 8, y + 3]])
  if (tree) {
    rect(ctx, '#8f6252', x - 1, y - 8, 2, 7)
    rect(ctx, '#3c685d', x - 3, y - 12, 7, 3)
    rect(ctx, '#4c846a', x - 5, y - 10, 11, 3)
    rect(ctx, '#5a9474', x - 7, y - 9, 4, 2)
    rect(ctx, '#5a9474', x + 4, y - 9, 4, 2)
  }
  rect(ctx, chart.foam, x - 18, y + 7, 7, 1)
  rect(ctx, chart.foam, x + 10, y + 7, 8, 1)
}

function rocks(ctx: CanvasRenderingContext2D, x: number, y: number) {
  for (const [dx, dy, width] of [[-7, 0, 6], [2, -3, 8], [11, 1, 5]] as const) {
    rect(ctx, chart.wet, x + dx, y + dy, width, 4)
    rect(ctx, chart.star, x + dx, y + dy - 2, width - 1, 3)
    rect(ctx, chart.foam, x + dx + 1, y + dy - 2, Math.max(1, width - 4), 1)
  }
  rect(ctx, chart.foam, x - 9, y + 4, 27, 1)
}

function drawChartProps(ctx: CanvasRenderingContext2D) {
  compassRose(ctx, -92, 92)
  islet(ctx, -58, 240, amber[0], amber[1], true)
  islet(ctx, 686, 136, moss[0], moss[1], true)
  rocks(ctx, 694, 268)
  rocks(ctx, 636, 314)
}

function drawLand(ctx: CanvasRenderingContext2D, x: number, y: number, shore: Point[], color: Colorway) {
  const [sand, cliff, grass] = color
  for (const [shift, fill] of [[12, '#204d5e'], [9, '#397880'], [5, cliff], [0, sand]] as const) {
    pixelShape(ctx, fill, shore.map(([a, b]) => [a + x, b + y + shift]))
  }
  pixelShape(ctx, grass, shore.map(([a, b]) => [x + 7 + Math.round(a * .90), y + 6 + Math.round(b * .85)]))
}

const drawPath = (ctx: CanvasRenderingContext2D, a: Point, b: Point) => segment(a, b, 5, (u, v) => rect(ctx, '#ead395', u, v, 3, 2))

function drawPedestalBase(ctx: CanvasRenderingContext2D, x: number, y: number, color: Colorway) {
  rect(ctx, color[3], x - 11, y - 4, 22, 9)
  rect(ctx, color[0], x - 10, y - 6, 20, 9)
}

function drawGrove(ctx: CanvasRenderingContext2D, x: number, y: number, color: Colorway, pine: boolean) {
  rect(ctx, color[4], x + 8, y + 4, 2, 2)
  rect(ctx, color[3], x - 11, y + 6, 5, 1)
  foliage(ctx, x, y, color, pine)
}

export function drawTerrain(ctx: CanvasRenderingContext2D) {
  ctx.save()
  ctx.translate(-seaExtent.left, -seaExtent.top)
  drawChartProps(ctx)
  for (const bridge of bridges) drawBridge(ctx, bridge)
  islands.forEach(({ x, y, shore, color, rooms, pedestals, grove }, index) => {
    drawLand(ctx, x, y, shore, color)
    for (const [[a, b], [c, d]] of [[pedestals[0], pedestals[1]], [pedestals[1], pedestals[2]], [pedestals[2], pedestals[0]]]) {
      drawPath(ctx, [x + a, y + b], [x + c, y + d])
    }
    for (const [a, b] of pedestals) drawPedestalBase(ctx, x + a, y + b, color)
    for (const [a, b] of grove) drawGrove(ctx, x + a, y + b, color, index !== 0)
    rooms.forEach(([a, b], kind) => {
      const monument = monuments[index]?.[kind]
      if (monument) lleidaMonument(ctx, x + a, y + b - 6, monument, color)
      else site(ctx, x + a, y + b - 6, kind, color)
    })
  })
  ctx.restore()
}

function drawBoat(ctx: CanvasRenderingContext2D, time: number, { x: cx, y: cy, rx, ry } = { x: 297, y: 311, rx: 53, ry: 13 }) {
  const angle = time * Math.PI * 2 / 38000
  const x = Math.round(cx + Math.sin(angle) * rx)
  const y = Math.round(cy - Math.cos(angle) * ry + Math.sin(time / 630))
  const facing = Math.cos(angle) < 0 ? -1 : 1
  for (let i = 1; i <= 4; i++) {
    const lag = i * .067
    const wakeX = cx + Math.sin(angle - lag) * rx - facing * 11
    const wakeY = cy - Math.cos(angle - lag) * ry + i % 2
    rect(ctx, i < 3 ? '#659096' : '#3d6f78', wakeX - i, wakeY, 3 + i * 2, 1)
  }
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(facing, 1)
  rect(ctx, '#182e39', -11, -1, 22, 4)
  rect(ctx, '#dcb786', -11, -2, 22, 2)
  rect(ctx, '#937051', -8, 1, 16, 2)
  rect(ctx, '#755b45', -2, -19, 1, 17)
  pixelShape(ctx, '#f2e0b4', [[-10, -5], [-3, -19], [-2, -5]])
  pixelShape(ctx, '#d2ab83', [[0, -16], [9, -5], [0, -5]])
  rect(ctx, '#d47d60', -1, -19, 5, 2)
  ctx.restore()
}

export function drawOverworld(ctx: CanvasRenderingContext2D, terrain: HTMLCanvasElement, avatar: Avatar,
  position: { x: number; y: number; direction: number; frame: number },
  { width, height, originX, originY }: { width: number; height: number; originX: number; originY: number }, time: number,
) {
  ctx.save()
  ctx.translate(originX, originY)
  drawSea(ctx, -originX, -originY, width, height, time)
  drawBoat(ctx, time)
  ctx.drawImage(terrain, seaExtent.left, seaExtent.top)
  for (const [i, [x, y, color]] of ([[357, 105, '#e4ab5e'], [164, 209, '#bee39e'], [493, 205, '#d5b6ea']] as const).entries()) {
    drawPennant(ctx, x, y, color, time, i)
  }
  drawAvatar(ctx, avatar, position.x, position.y, position.direction, position.frame)
  ctx.restore()
}

function drawPennant(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, time: number, i: number) {
  const flap = (Math.floor(time / 160) + i) % 3
  rect(ctx, '#334549', x, y - 12, 1, 12)
  rect(ctx, color, x + 1, y - 12, 6 - flap, 2)
  rect(ctx, color, x + 3, y - 10, 3 - flap, 1)
}

// Archipiélago generado (worldLayout.ts): mismas piezas que el mapa de la demo, colocadas por el layout.
export const layoutTerrainSize = (layout: WorldLayout) => ({
  width: layout.extent.right - layout.extent.left, height: layout.extent.bottom - layout.extent.top,
})

export function drawLayoutTerrain(ctx: CanvasRenderingContext2D, layout: WorldLayout) {
  ctx.save()
  ctx.translate(-layout.extent.left, -layout.extent.top)
  for (const { kind, x, y, biome } of layout.props) {
    if (kind === 'compass') compassRose(ctx, x, y)
    else if (kind === 'islet') islet(ctx, x, y, biomes[biome][0], biomes[biome][1], true)
    else rocks(ctx, x, y)
  }
  for (const { ends: [a, b], style } of layout.bridges) drawBridge(ctx, { ends: [[a.x, a.y], [b.x, b.y]], style })
  const crossings = layout.bridges.map(({ ends: [a, b] }) => `${a.x},${a.y}:${b.x},${b.y}`)
  layout.islands.forEach(({ x, y, shore, biome, grove }, index) => {
    const color = biomes[biome]
    const nodes = layout.nodes.filter((node) => node.island === index)
    const ids = new Set(nodes.map(({ id }) => id))
    drawLand(ctx, x, y, shore, color)
    // Caminos: cada tramo una vez y nunca el del puente, que va sobre el agua. El tramo de la otra orilla se
    // tapa al pintar aquella isla, que lo vuelve a dibujar encima.
    const drawn = new Set<string>()
    for (const { from, points } of layout.edges) {
      if (!ids.has(from)) continue
      points.slice(1).forEach((b, i) => {
        const a = points[i]
        const key = [`${a.x},${a.y}`, `${b.x},${b.y}`].sort().join(':')
        if (drawn.has(key) || crossings.includes(`${a.x},${a.y}:${b.x},${b.y}`) || crossings.includes(`${b.x},${b.y}:${a.x},${a.y}`)) return
        drawn.add(key)
        drawPath(ctx, [a.x, a.y], [b.x, b.y])
      })
    }
    for (const { pedestal } of nodes) drawPedestalBase(ctx, pedestal.x, pedestal.y, color)
    const pine = biome !== 'amber' && biome !== 'coral'
    for (const tree of grove) drawGrove(ctx, tree.x, tree.y, color, pine)
    for (const { building } of [...nodes].sort((a, b) => (a.building?.base ?? 0) - (b.building?.base ?? 0))) {
      if (building) drawBuilding(ctx, building.sprite, building.x, building.base, color)
    }
  })
  ctx.restore()
}

export function drawLayoutOverworld(ctx: CanvasRenderingContext2D, terrain: HTMLCanvasElement, layout: WorldLayout, avatar: Avatar,
  position: { x: number; y: number; direction: number; frame: number },
  { width, height, originX, originY }: { width: number; height: number; originX: number; originY: number }, time: number,
) {
  ctx.save()
  ctx.translate(originX, originY)
  drawSea(ctx, -originX, -originY, width, height, time)
  drawBoat(ctx, time, layout.boat)
  ctx.drawImage(terrain, layout.extent.left, layout.extent.top)
  layout.islands.forEach(({ flag, biome }, i) => flag && drawPennant(ctx, flag.x, flag.y, pennants[biome], time, i))
  drawAvatar(ctx, avatar, position.x, position.y, position.direction, position.frame)
  ctx.restore()
}
