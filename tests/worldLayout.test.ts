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
