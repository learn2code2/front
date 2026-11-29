import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { DbProgress, SubjectTree } from '../src/types/db.ts'
import { artifactLock, isArtifactUnlocked, isBridgeOpen, isTopicComplete, sortedTopics, stationLabel, worldStations } from '../src/game/worldRules.ts'
import { readFile } from 'node:fs/promises'
import { MOCK_JOIN_CODES, mockSubjectByJoinCode, setTemplateLoader } from '../src/services/worldMocks.ts'
import { completeArtifact, getProgress, getSubjectByJoinCode, normalizeJoinCode } from '../src/services/worldApi.ts'

// localStorage en memoria: node no trae uno por defecto.
const memory = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => void memory.set(key, value),
    removeItem: (key: string) => void memory.delete(key),
    clear: () => memory.clear(),
  },
})

// Las plantillas se leen del disco: sin red ni servidor.
setTemplateLoader(async (plantilla) => JSON.parse(await readFile(new URL(`../public/aula/examples/${plantilla}.json`, import.meta.url), 'utf8')))

async function tree(code: string) {
  const found = await mockSubjectByJoinCode(code)
  assert.ok(found, `falta el mock ${code}`)
  return found
}
const done = (...ids: string[]): DbProgress[] => ids.map((artifact_id) => ({ artifact_id, status: 'completed', attempts: 1, completed_at: '2026-11-29T10:00:00.000Z', state: null }))
const ids = (world: SubjectTree, topic: number) => sortedTopics(world).flatMap((island, index) => index === topic ? island.artifacts.map(({ id }) => id) : [])
const upTo = (world: SubjectTree, topic: number) => world.topics.slice(0, topic).flatMap((_, index) => ids(world, index))

test('los cuatro mocks tienen la forma pedida, ids del back y documents de las plantillas', async () => {
  const shapes: Record<string, number[]> = { 'SOLO-1': [2], 'DUO-2': [2, 3], 'TRIO-3': [3, 3, 3], 'CUATRO-4': [1, 4, 2, 6] }
  assert.deepEqual(MOCK_JOIN_CODES, Object.keys(shapes))
  const seen = new Set<string>()
  for (const [code, sizes] of Object.entries(shapes)) {
    const world = await tree(code)
    assert.deepEqual(world.topics.map(({ artifacts }) => artifacts.length), sizes)
    for (const id of [world.id, ...world.topics.flatMap((topic) => [topic.id, ...topic.artifacts.map((artifact) => artifact.id)])]) {
      assert.match(id, /^(sub|top|art)_[abcdefghijkmnpqrstuvwxyz23456789]{12}$/)
      assert.ok(!seen.has(id), `id repetido ${id}`)
      seen.add(id)
    }
    for (const artifact of world.topics.flatMap(({ artifacts }) => artifacts)) {
      assert.equal((artifact.document as { format: string }).format, 'classroom-artifact/1')
      assert.ok(artifact.kind === 'theory' || artifact.kind === 'practice')
    }
  }
  // Fijos entre recargas.
  assert.equal((await tree('TRIO-3')).id, (await tree('TRIO-3')).id)
  // TRIO-3 lleva las estaciones por defecto de public/aula/datos.js.
  const trio = await tree('TRIO-3')
  assert.deepEqual(sortedTopics(trio).flatMap(({ artifacts }) => artifacts.map(({ title }) => title)), [
    'Cómo funciona un acumulador', 'Ordena: sumar una lista', 'Completa y ejecuta: la suma',
    '¿Qué imprime?', 'Encuentra el bug: recorrer una lista', 'Simula: ordenación por burbuja',
    'Funciones: la pila de llamadas', 'Repaso: bucles y listas', 'Traza con tabla: el factorial',
  ])
})

test('con progreso vacío solo se abre la primera isla, en cualquier orden', async () => {
  for (const code of MOCK_JOIN_CODES) {
    const world = await tree(code)
    const stations = worldStations(world, [])
    for (const station of stations) {
      const prerequisite = station.artifact.prerequisite_ids.length > 0
      assert.equal(station.lock === null, station.topicIndex === 0 && !prerequisite, `${code} ${station.label}`)
    }
    if (world.topics.length > 1) {
      assert.equal(artifactLock(world, ids(world, 1)[0], []), `Completa la isla 1 (${world.topics[0].title}) para cruzar.`)
      assert.ok(!isBridgeOpen(world, 0, []))
    }
  }
})

test('con progreso parcial la isla sigue cerrando el puente', async () => {
  const world = await tree('DUO-2')
  const [first, second] = ids(world, 0)
  assert.ok(isArtifactUnlocked(world, second, done(first)))
  assert.ok(!isTopicComplete(sortedTopics(world)[0], done(first)))
  assert.ok(!isBridgeOpen(world, 0, done(first)))
  assert.ok(!isArtifactUnlocked(world, ids(world, 1)[0], done(first)))
  // Un intento a medias no cuenta como completado.
  const halfway: DbProgress[] = [{ artifact_id: second, status: 'in_progress', attempts: 2, completed_at: null, state: null }, ...done(first)]
  assert.ok(!isBridgeOpen(world, 0, halfway))
})

test('completar una isla abre el puente hacia la siguiente, y solo esa', async () => {
  const world = await tree('TRIO-3')
  const progress = done(...ids(world, 0))
  assert.ok(isBridgeOpen(world, 0, progress))
  assert.ok(ids(world, 1).every((id) => isArtifactUnlocked(world, id, progress)))
  assert.ok(!isBridgeOpen(world, 1, progress))
  assert.equal(artifactLock(world, ids(world, 2)[0], progress), 'Completa la isla 2 (Listas y range) para cruzar.')
  assert.ok(ids(world, 2).every((id) => isArtifactUnlocked(world, id, done(...upTo(world, 2)))))
})

test('una isla sin artifacts cuenta como completa y no corta el camino', async () => {
  const world = await tree('CUATRO-4')
  world.topics[2].artifacts = []
  assert.ok(isTopicComplete(sortedTopics(world)[2], []))
  const progress = done(...upTo(world, 2))
  assert.ok(isBridgeOpen(world, 1, progress))
  assert.ok(isBridgeOpen(world, 2, progress))
  assert.ok(isArtifactUnlocked(world, ids(world, 3)[0], progress))
})

test('los prerrequisitos bloquean dentro de la isla y al cruzar de isla', async () => {
  const world = await tree('CUATRO-4')
  const island2 = ids(world, 1)
  const island4 = ids(world, 3)
  // 2-3 exige 2-1, en la misma isla.
  assert.equal(artifactLock(world, island2[2], done(...ids(world, 0))), 'Antes completa el puesto 2-1 (Cómo funciona un acumulador).')
  assert.ok(isArtifactUnlocked(world, island2[2], done(...ids(world, 0), island2[0])))
  // 4-2 exige 2-1, que está en otra isla.
  const crossing = sortedTopics(world)[3].artifacts[1]
  assert.deepEqual(crossing.prerequisite_ids, [island2[0]])
  assert.ok(isArtifactUnlocked(world, island4[1], done(...upTo(world, 3))))
  // Un prerrequisito que no está en el mapa nunca se cumple; el resto de la isla sigue abierto.
  crossing.prerequisite_ids = ['art_desaparecido']
  assert.equal(artifactLock(world, island4[1], done(...upTo(world, 3))), 'Falta un puesto previo que no aparece en el mapa.')
  assert.ok(isArtifactUnlocked(world, island4[0], done(...upTo(world, 3))))
  assert.equal(artifactLock(world, 'art_noexiste', []), 'Ese puesto no aparece en el mapa.')
})

test('las etiquetas siguen la posición, no el orden de la lista ni el id', async () => {
  const world = await tree('CUATRO-4')
  assert.equal(stationLabel(0, 0), '1-1')
  assert.deepEqual(worldStations(world, []).map(({ label }) => label), [
    '1-1', '2-1', '2-2', '2-3', '2-4', '3-1', '3-2', '4-1', '4-2', '4-3', '4-4', '4-5', '4-6',
  ])
  world.topics.reverse()
  world.topics[0].artifacts.reverse()
  const stations = worldStations(world, [])
  assert.equal(stations[0].label, '1-1')
  assert.equal(stations.at(-1)?.label, '4-6')
  assert.equal(stations.find(({ label }) => label === '4-1')?.artifact.title, 'Simula: ordenación por burbuja')
})

test('el código de acceso se normaliza y uno desconocido no devuelve nada', async () => {
  assert.equal(normalizeJoinCode(' trio-3 '), 'TRIO-3')
  assert.equal((await getSubjectByJoinCode('trio-3'))?.join_code, 'TRIO-3')
  assert.equal((await getSubjectByJoinCode(' TRIO-3 '))?.join_code, 'TRIO-3')
  assert.equal(await getSubjectByJoinCode('NADA-0'), null)
  assert.equal(await getSubjectByJoinCode('   '), null)
})

test('completar guarda el progreso, respeta los bloqueos y es idempotente', async () => {
  const world = await tree('DUO-2')
  const [first, second] = ids(world, 0)
  assert.deepEqual(await getProgress(world.id), [])
  assert.deepEqual(await completeArtifact(world.id, ids(world, 1)[0]), [])
  const once = await completeArtifact(world.id, first)
  assert.deepEqual(once.map(({ artifact_id, status, attempts }) => [artifact_id, status, attempts]), [[first, 'completed', 1]])
  assert.deepEqual(await completeArtifact(world.id, first), once)
  await completeArtifact(world.id, second)
  assert.equal((await completeArtifact(world.id, ids(world, 1)[0])).length, 3)
  assert.equal((await getProgress(world.id)).length, 3)
  assert.ok(memory.has(`code2escape:v1:progress:${world.id}`))
})
