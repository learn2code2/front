// Generador del archipiélago: de un SubjectTree sale un WorldLayout serializable (islas, puestos, puentes y
// grafo de vecinos). Determinista: la forma sale de hash(subject.id) y el bioma de cada isla de hash(topic.id).
// Todo puro y en enteros, sin canvas: el dibujo vive en overworldArt.ts y la cámara en mapViewport.ts.
import type { ArtifactKind, SubjectTree } from '../types/db.ts'
import { sortedTopics, stationLabel } from './worldRules.ts'

export type Direction = 'up' | 'right' | 'down' | 'left'
export type Point = { x: number; y: number }
export type Rect = { left: number; top: number; right: number; bottom: number }
export type Biome = 'amber' | 'moss' | 'violet' | 'coral' | 'slate'
export type BridgeStyle = 'lights' | 'walkway' | 'cable'
export type SpriteId = 'indibil' | 'pagesos' | 'paeria' | 'templete' | 'retaule' | 'biblioteca'
  | 'torre' | 'seu-vella' | 'gardeny' | 'carrer' | 'faro' | 'taller'

export interface LayoutIsland {
  topicId: string
  title: string
  biome: Biome
  x: number
  y: number
  width: number
  height: number
  /** Contorno relativo a (x, y), como los de overworldArt.ts. */
  shore: [number, number][]
  /** Hueco que ocupa la isla con su acantilado y su rótulo: no se solapa con ninguna otra. */
  bounds: Rect
  label: Point
  labelSide: 'above' | 'below'
  grove: Point[]
  flag: Point | null
  /** Sendero de la isla con las curvas ya redondeadas: une los puestos y baja a los puentes; el avatar va por él. */
  road: Point[][]
}

export interface LayoutNode {
  /** artifact.id, o `isla-<topic.id>` en una isla sin puestos (solo es un sitio donde pararse). */
  id: string
  island: number
  artifactId: string | null
  label: string
  pedestal: Point
  pedestalRect: Rect
  /** Donde se planta el avatar, a la izquierda del pedestal como en el mapa de la demo. */
  stand: Point
  building: { sprite: SpriteId; kind: ArtifactKind; x: number; base: number; rect: Rect } | null
}

export interface LayoutBridge { from: number; to: number; ends: [Point, Point]; style: BridgeStyle }
export interface LayoutEdge { from: string; to: string; direction: Direction; points: Point[] }
export type SeaProp = { kind: 'compass' | 'islet' | 'rocks'; x: number; y: number; biome: Biome }

export interface WorldLayout {
  subjectId: string
  /** Zona de mapa (islas + mar navegable); extent añade el mar de los márgenes que pinta el atlas. */
  width: number
  height: number
  extent: Rect
  islands: LayoutIsland[]
  nodes: LayoutNode[]
  bridges: LayoutBridge[]
  edges: LayoutEdge[]
  neighbors: Record<string, Partial<Record<Direction, string>>>
  start: string
  boat: Point & { rx: number; ry: number }
  props: SeaProp[]
}

export const BIOMES: readonly Biome[] = ['amber', 'moss', 'violet', 'coral', 'slate']
export const MAX_STATIONS = 6
/** Tamaño del marcador HTML del pedestal en píxeles de mundo a escala 1, el peor caso. */
export const PEDESTAL = { width: 30, height: 24 }

// Medidas de los sprites de overworldArt.ts (ancho × alto en píxeles de mundo).
export const SPRITES: Record<SpriteId, { kind: ArtifactKind; width: number; height: number }> = {
  indibil: { kind: 'theory', width: 30, height: 27 },
  pagesos: { kind: 'theory', width: 28, height: 30 },
  paeria: { kind: 'theory', width: 33, height: 28 },
  templete: { kind: 'theory', width: 31, height: 30 },
  retaule: { kind: 'theory', width: 31, height: 32 },
  biblioteca: { kind: 'theory', width: 22, height: 24 },
  torre: { kind: 'practice', width: 23, height: 40 },
  'seu-vella': { kind: 'practice', width: 34, height: 36 },
  gardeny: { kind: 'practice', width: 42, height: 32 },
  carrer: { kind: 'practice', width: 31, height: 31 },
  faro: { kind: 'practice', width: 16, height: 35 },
  taller: { kind: 'practice', width: 22, height: 24 },
}
const spritesOf = (kind: ArtifactKind) => (Object.keys(SPRITES) as SpriteId[]).filter((id) => SPRITES[id].kind === kind)

// Medidas de una isla: los puestos se apoyan en columnas a EDGE de la orilla y en dos filas; cada fila deja hueco
// al edificio y, debajo, al pedestal sobre el sendero.
const EDGE = 45
const ROW = 96
const TOP = 12
const BUILDING = 40
const FOOT = 48
/** Curva de las esquinas del sendero y distancia entre el centro de un puesto y el carril que baja a su lado. */
const BEND = 14
const LANE = 29
const MARGIN = 70
const SEA = 150
const opposite: Record<Direction, Direction> = { up: 'down', down: 'up', left: 'right', right: 'left' }

/** FNV-1a de 32 bits, como mockId. */
export function hashString(text: string) {
  let hash = 0x811c9dc5
  for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0
  return hash
}

/** mulberry32: números en [0, 1) a partir de una semilla de 32 bits. */
export function mulberry32(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
type Random = ReturnType<typeof mulberry32>
const between = (random: Random, min: number, max: number) => min + Math.floor(random() * (max - min + 1))
function shuffle<T>(random: Random, items: readonly T[]) {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

/** Bioma de cada isla: sale de hash(topic.id) y nunca repite el de la isla anterior. */
export function islandBiomes(topicIds: string[]) {
  const biomes: Biome[] = []
  for (const id of topicIds) {
    let index = hashString(id) % BIOMES.length
    if (BIOMES[index] === biomes.at(-1)) index = (index + 1) % BIOMES.length
    biomes.push(BIOMES[index])
  }
  return biomes
}

// Contorno escalonado: cada esquina se recorta con dos peldaños y los lados llevan alguna muesca poco honda,
// siempre dentro del margen de la rejilla para que ningún edificio quede sobre el acantilado.
function shoreline(random: Random, width: number, height: number): [number, number][] {
  const corner = () => {
    const a = between(random, 10, 18)
    const b = between(random, 8, 13)
    return { a, b, a1: between(random, 3, a - 5), b1: between(random, 2, b - 4) }
  }
  const [tl, tr, br, bl] = [corner(), corner(), corner(), corner()]
  const dent = (length: number, depth: number) => {
    const size = between(random, 14, Math.max(14, Math.floor(length / 3)))
    return { from: between(random, 0, length - size), size, depth: random() < .7 ? between(random, 2, depth) : 0 }
  }
  const top = dent(width - tl.a - tr.a, 4)
  const right = dent(height - tr.b - br.b, 5)
  const bottom = dent(width - bl.a - br.a, 4)
  const left = dent(height - tl.b - bl.b, 5)
  const W = width
  const H = height
  return [
    [0, tl.b], [tl.a1, tl.b], [tl.a1, tl.b1], [tl.a, tl.b1], [tl.a, 0],
    ...(top.depth ? [[tl.a + top.from, 0], [tl.a + top.from, top.depth], [tl.a + top.from + top.size, top.depth], [tl.a + top.from + top.size, 0]] as [number, number][] : []),
    [W - tr.a, 0], [W - tr.a, tr.b1], [W - tr.a1, tr.b1], [W - tr.a1, tr.b], [W, tr.b],
    ...(right.depth ? [[W, tr.b + right.from], [W - right.depth, tr.b + right.from], [W - right.depth, tr.b + right.from + right.size], [W, tr.b + right.from + right.size]] as [number, number][] : []),
    [W, H - br.b], [W - br.a1, H - br.b], [W - br.a1, H - br.b1], [W - br.a, H - br.b1], [W - br.a, H],
    ...(bottom.depth ? [[W - br.a - bottom.from, H], [W - br.a - bottom.from, H - bottom.depth], [W - br.a - bottom.from - bottom.size, H - bottom.depth], [W - br.a - bottom.from - bottom.size, H]] as [number, number][] : []),
    [bl.a, H], [bl.a, H - bl.b1], [bl.a1, H - bl.b1], [bl.a1, H - bl.b], [0, H - bl.b],
    ...(left.depth ? [[0, H - bl.b - left.from], [left.depth, H - bl.b - left.from], [left.depth, H - bl.b - left.from - left.size], [0, H - bl.b - left.from - left.size]] as [number, number][] : []),
  ]
}

type Slot = { row: number; col: number }
// Reparto de cada isla según sus puestos: siempre en las esquinas y los bordes, en el orden del sendero (en el
// sentido de las agujas del reloj), para que el centro quede libre para el camino, los árboles y la bandera.
// Las columnas son el centro de cada puesto, de izquierda a derecha; la isla acaba a EDGE de la última.
const PLANS: { columns: number[]; slots: Slot[] }[] = [
  { columns: [45, 95, 145], slots: [] },
  { columns: [45, 105], slots: [{ row: 0, col: 0 }] },
  { columns: [45, 185], slots: [{ row: 0, col: 0 }, { row: 1, col: 1 }] },
  { columns: [45, 125, 205], slots: [{ row: 1, col: 0 }, { row: 0, col: 1 }, { row: 1, col: 2 }] },
  { columns: [45, 185], slots: [{ row: 0, col: 0 }, { row: 0, col: 1 }, { row: 1, col: 1 }, { row: 1, col: 0 }] },
  { columns: [45, 125, 205], slots: [{ row: 0, col: 0 }, { row: 0, col: 1 }, { row: 0, col: 2 }, { row: 1, col: 2 }, { row: 1, col: 0 }] },
  { columns: [45, 125, 205], slots: [{ row: 0, col: 0 }, { row: 0, col: 1 }, { row: 0, col: 2 }, { row: 1, col: 2 }, { row: 1, col: 1 }, { row: 1, col: 0 }] },
]
function plan(random: Random, count: number) {
  const { columns, slots } = PLANS[count]
  // Con dos puestos la diagonal sube o baja según la isla.
  const mirrored = count === 2 && random() < .5
  return {
    columns, rows: count < 2 ? 1 : 2, waypoint: count ? null : { row: 0, col: 1 } as Slot | null,
    slots: mirrored ? slots.map(({ row, col }) => ({ row: 1 - row, col })) : slots,
  }
}

const rect = (left: number, top: number, width: number, height: number): Rect => ({ left, top, right: left + width, bottom: top + height })
const baseOf = (row: number) => TOP + BUILDING + row * ROW

type DraftNode = LayoutNode & { row: number; col: number }
interface Draft {
  island: LayoutIsland
  nodes: DraftNode[]
  rows: number
  columns: number[]
}

function draftIsland(random: Random, topic: ReturnType<typeof sortedTopics>[number], topicIndex: number, biome: Biome): Draft {
  let artifacts = topic.artifacts
  if (artifacts.length > MAX_STATIONS) {
    console.warn(`La isla ${topicIndex + 1} (${topic.title}) tiene ${artifacts.length} puestos; el mapa solo dibuja ${MAX_STATIONS}.`)
    artifacts = artifacts.slice(0, MAX_STATIONS)
  }
  const { columns, rows, slots, waypoint } = plan(random, artifacts.length)
  const width = columns.at(-1)! + EDGE
  const height = baseOf(rows - 1) + FOOT
  const pools = { theory: shuffle(random, spritesOf('theory')), practice: shuffle(random, spritesOf('practice')) }
  const node = (slot: Slot, id: string, artifactId: string | null, label: string) => {
    const x = columns[slot.col]
    const base = baseOf(slot.row)
    const pedestal = { x, y: base + 14 }
    return {
      id, island: topicIndex, artifactId, label, row: slot.row, col: slot.col, pedestal,
      pedestalRect: rect(x - PEDESTAL.width / 2, pedestal.y - PEDESTAL.height / 2, PEDESTAL.width, PEDESTAL.height),
      stand: { x: x - 18, y: pedestal.y + 3 }, building: null as LayoutNode['building'],
    }
  }
  const nodes = artifacts.map((artifact, i) => {
    const slot = slots[i]
    const placed = node(slot, artifact.id, artifact.id, stationLabel(topicIndex, i))
    const sprite = pools[artifact.kind].shift()!
    const { width: w, height: h } = SPRITES[sprite]
    placed.building = { sprite, kind: artifact.kind, x: placed.pedestal.x, base: baseOf(slot.row), rect: rect(placed.pedestal.x - (w >> 1), baseOf(slot.row) - h, w, h) }
    return placed
  })
  if (waypoint) nodes.push(node(waypoint, `isla-${topic.id}`, null, String(topicIndex + 1)))
  // Jardín: dos árboles en cada esquina libre y, si el sendero da la vuelta a la isla, otros dos y la bandera en
  // el centro. Si el centro de abajo tiene edificio, los árboles van a sus lados y la bandera encima.
  const used = new Set(nodes.map(({ row, col }) => `${row}:${col}`))
  const free = Array.from({ length: rows }, (_, row) => [0, columns.length - 1].map((col) => ({ row, col })))
    .flat().filter(({ row, col }) => !used.has(`${row}:${col}`))
  const grove = free.flatMap(({ row, col }) => [{ x: columns[col] - 10, y: baseOf(row) - 6 }, { x: columns[col] + 10, y: baseOf(row) + 2 }])
  const flagCell = free.find(({ row }) => row === 0) ?? free[0]
  let flag = flagCell ? { x: columns[flagCell.col] + 2, y: baseOf(flagCell.row) - 24 } : null
  if (artifacts.length >= 3) {
    const middle = width >> 1
    const midway = (baseOf(0) + baseOf(1) >> 1) + 17
    if (columns.length === 3 && used.has('1:1')) {
      grove.push({ x: middle - 34, y: baseOf(1) - 8 }, { x: middle + 34, y: baseOf(1) - 8 })
      flag = { x: middle, y: baseOf(1) - 50 }
    } else {
      grove.push({ x: middle - 16, y: midway + 9 }, { x: middle + 16, y: midway + 33 })
      flag = { x: middle + 10, y: midway - 17 }
    }
  }
  const island: LayoutIsland = {
    topicId: topic.id, title: topic.title, biome, x: 0, y: 0, width, height, shore: shoreline(random, width, height),
    bounds: rect(0, 0, 0, 0), label: { x: 0, y: 0 }, labelSide: 'below', grove, flag, road: [],
  }
  return { island, nodes, rows, columns }
}

// Coloca la isla en (x, y) y recalcula su hueco y su rótulo; las coordenadas de la rejilla pasan a ser de mundo.
function place({ island }: Draft, x: number, y: number, labelSide: 'above' | 'below') {
  island.x = x
  island.y = y
  island.labelSide = labelSide
  const middle = x + (island.width >> 1)
  island.label = labelSide === 'below' ? { x: middle, y: y + island.height + 16 } : { x: middle, y: y - 26 }
  island.bounds = labelSide === 'below'
    ? { left: x - 2, right: x + island.width + 2, top: y - 16, bottom: island.label.y + 14 }
    : { left: x - 2, right: x + island.width + 2, top: island.label.y - 2, bottom: y + island.height + 14 }
}

function shiftPoint(point: Point, dx: number, dy: number) {
  point.x += dx
  point.y += dy
}
function shiftRect(box: Rect, dx: number, dy: number) {
  box.left += dx
  box.right += dx
  box.top += dy
  box.bottom += dy
}
// Pasa los nodos y adornos de la isla de coordenadas de rejilla a coordenadas de mundo.
function settle({ island, nodes }: Draft) {
  for (const node of nodes) {
    shiftPoint(node.pedestal, island.x, island.y)
    shiftPoint(node.stand, island.x, island.y)
    shiftRect(node.pedestalRect, island.x, island.y)
    if (node.building) {
      node.building.x += island.x
      node.building.base += island.y
      shiftRect(node.building.rect, island.x, island.y)
    }
  }
  for (const tree of island.grove) shiftPoint(tree, island.x, island.y)
  if (island.flag) shiftPoint(island.flag, island.x, island.y)
}

// Puesto por el que sale un puente: el más extremo en esa dirección dentro de la fila que se pide.
function gate(draft: Draft, direction: Direction, row: 'top' | 'bottom') {
  const wanted = row === 'top' ? 0 : draft.rows - 1
  const inRow = draft.nodes.filter((node) => node.row === wanted || node.artifactId === null)
  const candidates = inRow.length ? inRow : draft.nodes
  const sorted = [...candidates].sort((a, b) => a.pedestal.x - b.pedestal.x)
  if (direction === 'left') return sorted[0]
  if (direction === 'right' || direction === 'up') return sorted.at(-1)!
  return sorted[0]
}

// Tramo entre el avatar plantado en el puesto y la orilla por la que sale el puente. Hacia arriba se sube por el
// hueco de la derecha del edificio para no atravesarlo.
function landing(draft: Draft, node: DraftNode, direction: Direction): Point[] {
  const { island } = draft
  const { stand } = node
  if (direction === 'right') return smooth([stand, { x: island.x + island.width - 4, y: stand.y }])
  if (direction === 'left') return smooth([stand, { x: island.x + 4, y: stand.y }])
  if (direction === 'down') return smooth([stand, { x: stand.x, y: island.y + island.height - 6 }])
  const gap = node.pedestal.x + 27
  return smooth([stand, { x: gap, y: stand.y }, { x: gap, y: island.y + 6 }])
}

// Redondea cada esquina de una polilínea con tres puntos sobre un cuarto de círculo de radio BEND (o menos si el
// tramo es corto). Todo en enteros, como el resto del layout.
function smooth(points: Point[]): Point[] {
  const out: Point[] = [{ ...points[0] }]
  for (let i = 1; i < points.length - 1; i++) {
    const [a, c, b] = [points[i - 1], points[i], points[i + 1]]
    const before = Math.hypot(c.x - a.x, c.y - a.y)
    const after = Math.hypot(b.x - c.x, b.y - c.y)
    const d = Math.floor(Math.min(BEND, i === 1 ? before : before / 2, i === points.length - 2 ? after : after / 2))
    const u = { x: (c.x - a.x) / before, y: (c.y - a.y) / before }
    const v = { x: (b.x - c.x) / after, y: (b.y - c.y) / after }
    const k = d * .293
    out.push(
      { x: Math.round(c.x - u.x * d), y: Math.round(c.y - u.y * d) },
      { x: Math.round(c.x + (v.x - u.x) * k), y: Math.round(c.y + (v.y - u.y) * k) },
      { x: Math.round(c.x + v.x * d), y: Math.round(c.y + v.y * d) },
    )
  }
  out.push({ ...points.at(-1)! })
  return out.filter((point, i) => !i || point.x !== out[i - 1].x || point.y !== out[i - 1].y)
}

// Tramo de sendero entre dos puestos seguidos. En la misma fila va recto por debajo de los edificios; entre filas,
// en el sentido de las agujas del reloj se baja por el carril de la derecha y se sube por el de la izquierda, por
// dentro de los puestos de las esquinas. Con solo dos puestos cruza la isla en diagonal por el centro.
function trail(draft: Draft, a: DraftNode, b: DraftNode, open: boolean): Point[] {
  const { island, columns } = draft
  if (a.row === b.row) return [{ ...a.stand }, { ...b.stand }]
  if (open) {
    const middle = island.x + (island.width >> 1)
    const run = Math.abs(b.stand.y - a.stand.y) >> 2
    const side = Math.sign(b.stand.x - a.stand.x)
    return smooth([a.stand, { x: middle - side * run, y: a.stand.y }, { x: middle + side * run, y: b.stand.y }, b.stand])
  }
  const lane = island.x + (a.row < b.row ? columns.at(-1)! - LANE : columns[0] + LANE)
  return smooth([a.stand, { x: lane, y: a.stand.y }, { x: lane, y: b.stand.y }, b.stand])
}

const pathLength = (points: Point[]) => points.slice(1).reduce((sum, { x, y }, i) => sum + Math.hypot(x - points[i].x, y - points[i].y), 0)

// Camino entre dos puestos de la isla por el sendero: si da la vuelta, por el lado más corto.
function along(links: Point[][], from: number, to: number): Point[] {
  if (links.length === 1) return (from < to ? links[0] : [...links[0]].reverse()).map((point) => ({ ...point }))
  const run = (start: number, end: number) => {
    const pieces: Point[][] = []
    for (let k = start; k !== end; k = (k + 1) % links.length) pieces.push(links[k])
    return pieces.flatMap((piece, i) => i ? piece.slice(1) : piece)
  }
  const ahead = run(from, to)
  const back = run(to, from).reverse()
  return (pathLength(ahead) <= pathLength(back) ? ahead : back).map((point) => ({ ...point }))
}

const AXES: Record<Direction, [number, number]> = { right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1] }
// Vecino en una dirección: el puesto más cercano dentro del cono de 45° y, si no hay ninguno, del semiplano.
function toward(from: Point, others: DraftNode[], direction: Direction) {
  const [ux, uy] = AXES[direction]
  const scored = others.map((node) => {
    const dx = node.stand.x - from.x
    const dy = node.stand.y - from.y
    return { node, ahead: dx * ux + dy * uy, aside: Math.abs(dx * uy - dy * ux) }
  }).filter(({ ahead }) => ahead > 0)
  const cone = scored.filter(({ ahead, aside }) => aside <= ahead)
  return (cone.length ? cone : scored).sort((a, b) => a.ahead + 2 * a.aside - b.ahead - 2 * b.aside)[0]?.node
}

type Link = { from: number; to: number; out: Direction; exitRow: 'top' | 'bottom'; entryRow: 'top' | 'bottom' }

/** Genera el archipiélago del árbol. Mismo árbol → mismo layout. */
export function buildWorldLayout(tree: SubjectTree): WorldLayout {
  const random = mulberry32(hashString(tree.id))
  const topics = sortedTopics(tree)
  const biomes = islandBiomes(topics.map(({ id }) => id))
  const drafts = topics.map((topic, i) => draftIsland(mulberry32(hashString(tree.id) ^ hashString(topic.id)), topic, i, biomes[i]))
  const links: Link[] = []
  const count = drafts.length
  const rowY = (draft: Draft, row: 'top' | 'bottom') => baseOf(row === 'top' ? 0 : draft.rows - 1)

  if (count === 1) place(drafts[0], 0, 0, 'below')
  else if (count === 3) {
    // Triángulo como el mapa de la demo: la primera arriba y las otras dos debajo, unidas en orden.
    const [first, second, third] = drafts
    const drop = first.island.height + 14 + between(random, 28, 40) + 16
    place(first, second.island.width - Math.round(first.island.width * .35) + between(random, -10, 10), 0, 'above')
    place(second, 0, drop, 'below')
    place(third, second.island.width + 4 + between(random, 70, 92), drop + between(random, -12, 12), 'below')
    links.push({ from: 0, to: 1, out: 'down', exitRow: 'bottom', entryRow: 'top' })
    const thirdHigher = third.island.y < second.island.y
    links.push({ from: 1, to: 2, out: 'right', exitRow: thirdHigher ? 'top' : 'bottom', entryRow: thirdHigher ? 'bottom' : 'top' })
  } else if (count > 1) {
    // 2 islas en horizontal o en diagonal; 4 o más en zigzag hacia la derecha.
    const straight = count === 2 && random() < .5
    const drop = between(random, 56, 90) * (count === 2 && random() < .5 ? -1 : 1)
    let x = 0
    drafts.forEach((draft, i) => {
      let y = i % 2 ? drop + between(random, -8, 8) : between(random, -8, 8)
      if (straight && i === 1) {
        // Las dos filas de salida y de entrada quedan a la misma altura: el puente es horizontal.
        const exitRow = random() < .5 ? 'top' : 'bottom'
        const entryRow = random() < .5 ? 'top' : 'bottom'
        y = drafts[0].island.y + rowY(drafts[0], exitRow) - rowY(draft, entryRow)
        links.push({ from: 0, to: 1, out: 'right', exitRow, entryRow })
      }
      place(draft, x, y, 'below')
      x += draft.island.width + 4 + between(random, 70, 96)
    })
    if (!straight) for (let i = 0; i + 1 < count; i++) {
      const lower = drafts[i + 1].island.y > drafts[i].island.y
      links.push({ from: i, to: i + 1, out: 'right', exitRow: lower ? 'bottom' : 'top', entryRow: lower ? 'top' : 'bottom' })
    }
  }

  // Todo el mapa empieza en (MARGIN, MARGIN): el mar navegable rodea las islas por igual.
  const left = Math.min(...drafts.map(({ island }) => island.bounds.left), 0)
  const top = Math.min(...drafts.map(({ island }) => island.bounds.top), 0)
  for (const draft of drafts) place(draft, draft.island.x - left + MARGIN, draft.island.y - top + MARGIN, draft.island.labelSide)
  drafts.forEach(settle)
  const width = Math.max(...drafts.map(({ island }) => island.bounds.right), 0) + MARGIN
  const height = Math.max(...drafts.map(({ island }) => island.bounds.bottom), 0) + MARGIN

  const edges: LayoutEdge[] = []
  const neighbors: WorldLayout['neighbors'] = {}
  function connect(from: DraftNode, to: DraftNode, direction: Direction, points: Point[]) {
    edges.push({ from: from.id, to: to.id, direction, points })
    ;(neighbors[from.id] ??= {})[direction] = to.id
  }
  for (const draft of drafts) for (const node of draft.nodes) neighbors[node.id] ??= {}

  // Primero los puentes: su dirección manda en el puesto por el que salen.
  const bridges: LayoutBridge[] = []
  for (const link of links) {
    const a = drafts[link.from]
    const b = drafts[link.to]
    const back = opposite[link.out]
    const exit = gate(a, link.out, link.exitRow)
    const entry = gate(b, back, link.entryRow)
    const outward = landing(a, exit, link.out)
    const inward = landing(b, entry, back)
    a.island.road.push(outward)
    b.island.road.push(inward)
    const ends: [Point, Point] = [{ ...outward.at(-1)! }, { ...inward.at(-1)! }]
    const flat = Math.abs(ends[1].x - ends[0].x) >= 2 * Math.abs(ends[1].y - ends[0].y)
    const styles = (['lights', 'walkway', 'cable'] as const).filter((style) => (flat || style !== 'cable') && style !== bridges.at(-1)?.style)
    bridges.push({ from: link.from, to: link.to, ends, style: styles[Math.floor(random() * styles.length)] })
    const there = [...outward, ...[...inward].reverse()]
    connect(exit, entry, link.out, there.map((point) => ({ ...point })))
    connect(entry, exit, back, [...there].reverse().map((point) => ({ ...point })))
  }

  // Después el sendero de cada isla, que recorre los puestos en orden (y vuelve al primero si son tres o más), y
  // los vecinos que quedan libres según dónde está cada puesto: «derecha» lleva al de la derecha.
  for (const draft of drafts) {
    const stations = draft.nodes.filter(({ artifactId }) => artifactId)
    const open = stations.length === 2
    const trails = stations.length < 2 ? [] : (open ? [0] : stations.map((_, i) => i))
      .map((i) => trail(draft, stations[i], stations[(i + 1) % stations.length], open))
    draft.island.road.unshift(...trails)
    stations.forEach((node, i) => {
      for (const direction of Object.keys(AXES) as Direction[]) {
        if (neighbors[node.id][direction]) continue
        const target = toward(node.stand, stations.filter((other) => other !== node), direction)
        if (target) connect(node, target, direction, along(trails, i, stations.indexOf(target)))
      }
    })
  }

  const nodes: LayoutNode[] = drafts.flatMap(({ nodes }) => nodes.map(({ row: _row, col: _col, ...node }) => node))
  const islands = drafts.map(({ island }) => island)
  const props: SeaProp[] = [
    { kind: 'compass', x: -between(random, 60, 92), y: Math.min(height - 40, between(random, 70, 110)), biome: biomes[0] ?? 'amber' },
    { kind: 'islet', x: width + between(random, 40, 70), y: between(random, 60, Math.max(60, height - 120)), biome: biomes.at(-1) ?? 'moss' },
    { kind: 'islet', x: -between(random, 40, 70), y: Math.max(150, height - between(random, 60, 110)), biome: biomes[1] ?? biomes[0] ?? 'amber' },
    { kind: 'rocks', x: width + between(random, 30, 60), y: height - between(random, 40, 90), biome: 'slate' },
  ]
  return {
    subjectId: tree.id, width, height, extent: { left: -SEA, top: -SEA, right: width + SEA, bottom: height + SEA },
    islands, nodes, bridges, edges, neighbors,
    start: nodes[0]?.id ?? '',
    boat: { x: width >> 1, y: height - MARGIN + 34, rx: 53, ry: 13 },
    props,
  }
}

export const nodeById = (layout: WorldLayout, id: string) => layout.nodes.find((node) => node.id === id)

/** Camino más corto por el grafo (en saltos) y la polilínea que recorre el avatar. */
export function layoutRoute(layout: WorldLayout, from: string, to: string) {
  const previous = new Map<string, LayoutEdge | null>([[from, null]])
  const queue = [from]
  while (queue.length && !previous.has(to)) {
    const id = queue.shift()!
    for (const edge of layout.edges) {
      if (edge.from !== id || previous.has(edge.to)) continue
      previous.set(edge.to, edge)
      queue.push(edge.to)
    }
  }
  const edges: LayoutEdge[] = []
  for (let edge = previous.get(to); edge; edge = previous.get(edge.from)) edges.unshift(edge)
  const start = nodeById(layout, from)?.stand ?? { x: 0, y: 0 }
  const points = [start, ...edges.flatMap(({ points }) => points.slice(1))]
  return { edges, points: points.length > 1 ? points : [start, nodeById(layout, to)?.stand ?? start] }
}
