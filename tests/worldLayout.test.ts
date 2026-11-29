import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import type { ArtifactKind, ArtifactNode, SubjectTree } from '../src/types/db.ts'
import { MOCK_JOIN_CODES, mockSubjectByJoinCode, setTemplateLoader } from '../src/services/worldMocks.ts'
import { BIOMES, MAX_STATIONS, SPRITES, buildWorldLayout, layoutRoute, mulberry32 } from '../src/game/worldLayout.ts'
import type { Point, Rect, WorldLayout } from '../src/game/worldLayout.ts'
import { layoutGeometry, mapViewport } from '../src/game/mapViewport.ts'

// Las plantillas se leen del disco: sin red ni servidor.
setTemplateLoader(async (plantilla) => JSON.parse(await readFile(new URL(`../public/aula/examples/${plantilla}.json`, import.meta.url), 'utf8')))

// Árboles inventados con semilla: de 1 a 8 islas y de 0 a 6 artifacts por isla.
function randomTree(seed: number): SubjectTree {
  const random = mulberry32(seed)
  const subjectId = `sub_prueba${seed}`
  const topics = Array.from({ length: 1 + Math.floor(random() * 8) }, (_, t) => {
    const topicId = `top_${seed}_${t}`
    const artifacts = Array.from({ length: Math.floor(random() * (MAX_STATIONS + 1)) }, (_, a): ArtifactNode => ({
      id: `art_${seed}_${t}_${a}`, topic_id: topicId, position: a + 1, title: `Puesto ${t + 1}-${a + 1}`,
      kind: (random() < .5 ? 'theory' : 'practice') as ArtifactKind, prerequisite_ids: [], progress: null, locked: false,
    }))
    return { id: topicId, subject_id: subjectId, position: t + 1, title: `Isla ${t + 1}`, description: '', artifacts }
  })
  return { id: subjectId, teacher_id: 'usr_prueba', title: `Prueba ${seed}`, description: '', join_code: `P-${seed}`, topics }
}

async function trees() {
  const mocks = await Promise.all(MOCK_JOIN_CODES.map((code) => mockSubjectByJoinCode(code)))
  return [...mocks.map((tree) => tree!), ...Array.from({ length: 50 }, (_, i) => randomTree(1000 + i * 7919))]
}

const overlaps = (a: Rect, b: Rect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
const inside = (a: Rect, b: Rect) => a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom

function numbers(value: unknown, path = 'layout'): [string, number][] {
  if (typeof value === 'number') return [[path, value]]
  if (Array.isArray(value)) return value.flatMap((item, i) => numbers(item, `${path}[${i}]`))
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([key, item]) => numbers(item, `${path}.${key}`))
  return []
}

test('los cuatro mocks y 50 árboles al azar dan layouts sin solapes', async () => {
  for (const tree of await trees()) {
    const layout = buildWorldLayout(tree)
    assert.equal(layout.islands.length, tree.topics.length, tree.join_code ?? tree.id)
    layout.islands.forEach((island, i) => layout.islands.slice(i + 1).forEach((other, j) =>
      assert.ok(!overlaps(island.bounds, other.bounds), `${tree.join_code}: islas ${i + 1} y ${i + j + 2} se solapan`)))
    const boxes = layout.nodes.flatMap((node) => [
      { name: `pedestal ${node.label}`, box: node.pedestalRect, island: node.island },
      ...node.building ? [{ name: `edificio ${node.label}`, box: node.building.rect, island: node.island }] : [],
    ])
    boxes.forEach((a, i) => {
      const { x, y, width, height } = layout.islands[a.island]
      assert.ok(inside(a.box, { left: x, top: y, right: x + width, bottom: y + height }), `${tree.join_code}: ${a.name} se sale de su isla`)
      for (const b of boxes.slice(i + 1)) assert.ok(!overlaps(a.box, b.box), `${tree.join_code}: ${a.name} pisa ${b.name}`)
    })
    // Ningún puente pasa por encima de una isla que no une.
    for (const { from, to, ends: [a, b] } of layout.bridges) {
      for (let i = 0; i <= 20; i++) {
        const x = a.x + (b.x - a.x) * i / 20
        const y = a.y + (b.y - a.y) * i / 20
        layout.islands.forEach(({ bounds }, k) => k === from || k === to
          || assert.ok(!overlaps({ left: x - 5, right: x + 5, top: y - 5, bottom: y + 8 }, bounds), `${tree.join_code}: el puente ${from + 1}-${to + 1} cruza la isla ${k + 1}`))
      }
    }
    // El pedestal va en el camino, debajo de su edificio: la etiqueta nunca lo tapa.
    for (const { building, pedestalRect, label } of layout.nodes) {
      if (building) assert.ok(pedestalRect.top >= building.rect.bottom, `${tree.join_code}: el pedestal ${label} tapa su edificio`)
    }
  }
})

test('cada isla dibuja como mucho 6 puestos y avisa del resto', () => {
  const tree = randomTree(4)
  const topic = tree.topics[0]
  topic.artifacts = Array.from({ length: 9 }, (_, a) => ({ ...topic.artifacts[0] ?? {
    topic_id: topic.id, title: '', kind: 'theory' as const, prerequisite_ids: [], progress: null, locked: false,
  }, id: `art_extra_${a}`, position: a + 1 }))
  const warnings: unknown[] = []
  const warn = console.warn
  console.warn = (...args: unknown[]) => void warnings.push(args)
  try {
    const layout = buildWorldLayout(tree)
    assert.equal(layout.nodes.filter(({ island }) => island === 0).length, MAX_STATIONS)
    assert.equal(warnings.length, 1)
  } finally {
    console.warn = warn
  }
})

test('el grafo es conexo y se recorre con las cuatro direcciones', async () => {
  for (const tree of await trees()) {
    const layout = buildWorldLayout(tree)
    const expected = tree.topics.reduce((sum, { artifacts }) => sum + (Math.min(MAX_STATIONS, artifacts.length) || 1), 0)
    assert.equal(layout.nodes.length, expected, `${tree.join_code}: una isla vacía tiene un sitio donde pararse`)
    const ids = new Set(layout.nodes.map(({ id }) => id))
    assert.ok(ids.has(layout.start))
    const stand = (id: string) => layout.nodes.find((node) => node.id === id)!.stand
    for (const [from, directions] of Object.entries(layout.neighbors)) {
      for (const [direction, to] of Object.entries(directions)) {
        assert.ok(ids.has(to!), `${tree.join_code}: ${from} apunta a un nodo que no existe`)
        const [a, b] = [stand(from), stand(to!)]
        const ok = { up: b.y < a.y, down: b.y > a.y, left: b.x < a.x, right: b.x > a.x }[direction]
        assert.ok(ok, `${tree.join_code}: ${direction} desde ${from} no va en esa dirección`)
      }
    }
    // Desde cualquier nodo se llega a todos los demás pulsando direcciones (también para volver).
    for (const origin of ids) {
      const seen = new Set([origin])
      const queue = [origin]
      while (queue.length) for (const next of Object.values(layout.neighbors[queue.shift()!] ?? {})) {
        if (!seen.has(next!)) {
          seen.add(next!)
          queue.push(next!)
        }
      }
      assert.equal(seen.size, ids.size, `${tree.join_code}: desde ${origin} hay nodos inalcanzables`)
    }
    // Cada arista empieza y acaba donde se planta el avatar, y una ruta larga encadena aristas.
    for (const edge of layout.edges) {
      assert.deepEqual(edge.points[0], stand(edge.from))
      assert.deepEqual(edge.points.at(-1), stand(edge.to))
    }
    const last = layout.nodes.at(-1)!.id
    assert.deepEqual(layoutRoute(layout, layout.start, last).points.at(-1), stand(last))
    assert.equal(layout.bridges.length, Math.max(0, tree.topics.length - 1))
  }
})

test('mismo árbol, mismo mapa', async () => {
  for (const tree of await trees()) {
    const first = buildWorldLayout(tree)
    assert.deepEqual(buildWorldLayout(structuredClone(tree)), first, tree.join_code ?? tree.id)
    assert.deepEqual(JSON.parse(JSON.stringify(first)), first, `${tree.join_code}: el layout no es serializable`)
  }
})

test('biomas consecutivos distintos y sprites sin repetir por isla', async () => {
  for (const tree of await trees()) {
    const layout = buildWorldLayout(tree)
    layout.islands.forEach((island, i) => {
      assert.ok(BIOMES.includes(island.biome))
      if (i) assert.notEqual(island.biome, layout.islands[i - 1].biome, `${tree.join_code}: islas ${i} y ${i + 1}`)
      const sprites = layout.nodes.filter((node) => node.island === i && node.building).map(({ building }) => building!)
      assert.equal(new Set(sprites.map(({ sprite }) => sprite)).size, sprites.length, `${tree.join_code}: sprite repetido en la isla ${i + 1}`)
      for (const { sprite, kind } of sprites) assert.equal(SPRITES[sprite].kind, kind, `${sprite} no es de ${kind}`)
    })
  }
})

test('coordenadas enteras y escala entera de la cámara', async () => {
  const spaces = [
    { width: 1440, height: 900, top: 72, bottom: 700, pixelRatio: 1 },
    { width: 390, height: 844, top: 62, bottom: 640, pixelRatio: 1 },
    { width: 390, height: 844, top: 62, bottom: 640, pixelRatio: 3 },
  ]
  for (const tree of await trees()) {
    const layout: WorldLayout = buildWorldLayout(tree)
    for (const [path, value] of numbers(layout)) assert.ok(Number.isInteger(value), `${tree.join_code}: ${path} = ${value}`)
    const geometry = layoutGeometry(layout)
    for (const space of spaces) for (const node of layout.nodes) {
      const focus: Point = node.stand
      const view = mapViewport(geometry, space, focus, node.id)
      assert.ok(Number.isInteger(view.scale * space.pixelRatio) && view.scale * space.pixelRatio >= 1, `escala ${view.scale}`)
      assert.ok(view.scale >= 2, 'el mapa generado no baja de escala 2')
      assert.ok(Number.isInteger(view.originX) && Number.isInteger(view.originY))
    }
  }
})

// Una isla sola con n puestos (y, para los puentes, otra vacía a cada lado).
function islandTree(count: number, seed: number, neighbours = false): SubjectTree {
  const tree = randomTree(seed)
  const topic = { ...tree.topics[0], id: `top_solo_${seed}_${count}`, position: 2, artifacts: Array.from({ length: count }, (_, a): ArtifactNode => ({
    id: `art_solo_${seed}_${count}_${a}`, topic_id: `top_solo_${seed}_${count}`, position: a + 1, title: `Puesto ${a + 1}`,
    kind: a % 2 ? 'practice' : 'theory', prerequisite_ids: [], progress: null, locked: false,
  })) }
  const empty = (position: number) => ({ ...topic, id: `top_vacia_${seed}_${position}`, position, artifacts: [] })
  return { ...tree, id: `sub_solo_${seed}_${count}`, topics: neighbours ? [empty(1), topic, empty(3)] : [topic] }
}

test('de 0 a 6 puestos: edificios en los extremos, sendero por dentro de la isla y sin pisar edificios ni árboles', () => {
  for (let count = 0; count <= MAX_STATIONS; count++) for (let seed = 1; seed <= 12; seed++) for (const neighbours of [false, true]) {
    const layout = buildWorldLayout(islandTree(count, seed, neighbours))
    const index = neighbours ? 1 : 0
    const island = layout.islands[index]
    const area = { left: island.x, top: island.y, right: island.x + island.width, bottom: island.y + island.height }
    const nodes = layout.nodes.filter((node) => node.island === index)
    const buildings = nodes.flatMap(({ building }) => building ? [building.rect] : [])
    const name = `${count} puestos, semilla ${seed}${neighbours ? ' con puentes' : ''}`
    assert.equal(nodes.filter(({ artifactId }) => artifactId).length, count, name)
    // Con cuatro, uno en cada esquina; con dos o más, de orilla a orilla y en las dos filas.
    const columns = [...new Set(nodes.map(({ pedestal }) => pedestal.x))].sort((a, b) => a - b)
    const rows = [...new Set(nodes.map(({ pedestal }) => pedestal.y))].sort((a, b) => a - b)
    if (count === 4) {
      assert.equal(columns.length, 2, name)
      assert.equal(rows.length, 2, name)
      assert.equal(new Set(nodes.map(({ pedestal }) => `${pedestal.x}:${pedestal.y}`)).size, 4, `${name}: una por esquina`)
    }
    if (count >= 2) {
      // Los puestos abren la isla de lado a lado: el primero y el último pedestal quedan a EDGE de la orilla.
      assert.equal(columns[0] - island.x, island.x + island.width - columns.at(-1)!, `${name}: reparto simétrico`)
      assert.ok(rows.length === 2, `${name}: usa las dos filas`)
    }
    // El sendero y la placita de cada puesto van por la isla y nunca atraviesan un edificio.
    for (const path of island.road) {
      assert.ok(path.length >= 2, name)
      for (const [i, b] of path.slice(1).entries()) {
        const a = path[i]
        const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)))
        for (let k = 0; k <= steps; k++) {
          const x = Math.round(a.x + (b.x - a.x) * k / steps)
          const y = Math.round(a.y + (b.y - a.y) * k / steps)
          assert.ok(x >= area.left && x <= area.right && y >= area.top && y <= area.bottom, `${name}: el sendero sale de la isla en ${x},${y}`)
          const brush = { left: x - 4, right: x + 5, top: y - 4, bottom: y + 5 }
          for (const box of buildings) assert.ok(!overlaps(brush, box), `${name}: el sendero pisa un edificio en ${x},${y}`)
        }
      }
    }
    // Cada puesto está en el sendero (si hay más de uno) y los árboles caben en la isla sin tapar edificios ni pedestales.
    const ends = island.road.flatMap((path) => [path[0], path.at(-1)!]).map(({ x, y }) => `${x},${y}`)
    if (count >= 2) for (const { stand, label } of nodes) assert.ok(ends.includes(`${stand.x},${stand.y}`), `${name}: ${label} fuera del sendero`)
    for (const tree of island.grove) {
      const crown = { left: tree.x - 12, right: tree.x + 12, top: tree.y - 23, bottom: tree.y + 6 }
      assert.ok(inside(crown, area), `${name}: un árbol se sale de la isla`)
      for (const box of [...buildings, ...nodes.map(({ pedestalRect }) => pedestalRect)]) assert.ok(!overlaps(crown, box), `${name}: un árbol tapa un puesto`)
    }
    if (island.flag) assert.ok(inside({ left: island.flag.x, right: island.flag.x + 7, top: island.flag.y - 12, bottom: island.flag.y }, area), name)
  }
})

test('las cuatro esquinas: «derecha» y «abajo» llevan al puesto que está ahí, siguiendo el sendero', () => {
  const layout = buildWorldLayout(islandTree(4, 3))
  const [first, second, third, fourth] = layout.nodes
  // Sendero en el sentido de las agujas del reloj: arriba a la izquierda, arriba a la derecha, abajo a la derecha, abajo a la izquierda.
  assert.ok(first.stand.x < second.stand.x && first.stand.y === second.stand.y)
  assert.ok(third.stand.x === second.stand.x && third.stand.y > second.stand.y)
  assert.ok(fourth.stand.x === first.stand.x && fourth.stand.y === third.stand.y)
  assert.deepEqual(layout.neighbors[first.id], { right: second.id, down: fourth.id })
  assert.deepEqual(layout.neighbors[third.id], { left: fourth.id, up: second.id })
  const route = layoutRoute(layout, first.id, third.id)
  assert.equal(route.edges.length, 2, 'de una esquina a la opuesta se pasa por otra')
})
