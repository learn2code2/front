import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { DbProgress, SubjectTree } from '../src/types/db.ts'
import { artifactLock, completedIds, isArtifactUnlocked, sortedTopics, stationLabel, withProgress, worldStations } from '../src/game/worldRules.ts'
import { readFile } from 'node:fs/promises'
import { MOCK_JOIN_CODES, mockDocument, mockSubjectByJoinCode, setTemplateLoader } from '../src/services/worldMocks.ts'
import { ApiError, completeArtifact, getArtifact, getSubjectById, joinSubject, listSubjects, normalizeJoinCode, saveProgress } from '../src/services/worldApi.ts'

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

async function tree(code: string, ...completed: string[]) {
  const found = await mockSubjectByJoinCode(code)
  assert.ok(found, `falta el mock ${code}`)
  return withProgress(found, done(...completed))
}
const done = (...ids: string[]): DbProgress[] => ids.map((artifact_id) => ({ artifact_id, status: 'completed', attempts: 1, completed_at: '2026-11-29T10:00:00.000Z', state: null }))
const ids = (world: SubjectTree, topic: number) => sortedTopics(world)[topic].artifacts.map(({ id }) => id)

test('los cuatro mocks tienen la forma pedida, ids del back y documents de las plantillas aparte', async () => {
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
      // Como GET /subjects/{id}: el árbol no trae el document.
      assert.ok(!('document' in artifact))
      const document = await mockDocument(world.id, artifact.id) as { format: string; id: string }
      assert.equal(document.format, 'classroom-artifact/1')
      assert.equal(document.id, artifact.id)
      assert.ok(artifact.kind === 'theory' || artifact.kind === 'practice')
    }
  }
  // Fijos entre recargas.
  assert.equal((await tree('TRIO-3')).id, (await tree('TRIO-3')).id)
  const trio = await tree('TRIO-3')
  assert.deepEqual(sortedTopics(trio).flatMap(({ artifacts }) => artifacts.map(({ title }) => title)), [
    'Cómo funciona un acumulador', 'Ordena: sumar una lista', 'Completa y ejecuta: la suma',
    '¿Qué imprime?', 'Encuentra el bug: recorrer una lista', 'Simula: ordenación por burbuja',
    'Funciones: la pila de llamadas', 'Repaso: bucles y listas', 'Traza con tabla: el factorial',
  ])
})

test('con progreso vacío solo bloquean los prerrequisitos: todas las islas están abiertas', async () => {
  for (const code of MOCK_JOIN_CODES) {
    const world = await tree(code)
    for (const station of worldStations(world)) {
      assert.equal(station.lock === null, station.artifact.prerequisite_ids.length === 0, `${code} ${station.label}`)
      assert.equal(station.artifact.locked, station.artifact.prerequisite_ids.length > 0)
    }
  }
  // La última isla de TRIO-3 se puede jugar sin tocar las anteriores.
  const trio = await tree('TRIO-3')
  assert.ok(ids(trio, 2).every((id) => isArtifactUnlocked(trio, id)))
})

test('los prerrequisitos bloquean dentro de la isla y desde otra isla, con un motivo legible', async () => {
  const base = await tree('CUATRO-4')
  const [first, , third] = ids(base, 1)
  const crossing = ids(base, 3)[1]
  // 2-3 exige 2-1, en la misma isla; 4-2 exige 2-1, que está en otra.
  assert.equal(artifactLock(base, third), 'Antes completa el puesto 2-1 (Cómo funciona un acumulador).')
  assert.equal(artifactLock(base, crossing), 'Antes completa el puesto 2-1 (Cómo funciona un acumulador).')
  assert.ok(isArtifactUnlocked(base, ids(base, 3)[0]))
  // Basta con 2-1: la isla 1 sin completar ya no cierra nada.
  const progressed = await tree('CUATRO-4', first)
  assert.ok(isArtifactUnlocked(progressed, third))
  assert.ok(isArtifactUnlocked(progressed, crossing))
  assert.deepEqual([...completedIds(progressed)], [first])
  // Un intento a medias no cuenta como completado.
  const raw = (await mockSubjectByJoinCode('CUATRO-4'))!
  const halfway = withProgress(raw, [{ artifact_id: first, status: 'in_progress', attempts: 2, completed_at: null, state: null }])
  assert.ok(!isArtifactUnlocked(halfway, third))
  assert.deepEqual(sortedTopics(halfway)[1].artifacts[0].progress, { status: 'in_progress', attempts: 2 })
})

test('varios prerrequisitos se nombran todos, y uno que no está en el mapa nunca se cumple', async () => {
  const raw = (await mockSubjectByJoinCode('CUATRO-4'))!
  const target = sortedTopics(raw)[3].artifacts[0]
  const [a, b] = ids(raw, 2)
  raw.topics[3].artifacts.find(({ id }) => id === target.id)!.prerequisite_ids = [a, b, ids(raw, 0)[0]]
  assert.equal(artifactLock(withProgress(raw, done(b)), target.id),
    'Antes completa el puesto 3-1 (Encuentra el bug: recorrer una lista) y el puesto 1-1 (¿Qué imprime?).')
  raw.topics[3].artifacts.find(({ id }) => id === target.id)!.prerequisite_ids = ['art_desaparecido']
  assert.equal(artifactLock(withProgress(raw, []), target.id), 'Falta un puesto previo que no aparece en el mapa.')
  assert.equal(artifactLock(raw, 'art_noexiste'), 'Ese puesto no aparece en el mapa.')
})

test('manda el locked del back: el profe no tiene bloqueos aunque falten prerrequisitos', async () => {
  const world = await tree('CUATRO-4')
  const teacher: SubjectTree = { ...world, topics: world.topics.map((topic) => ({ ...topic, artifacts: topic.artifacts.map((artifact) => ({ ...artifact, locked: false })) })) }
  assert.ok(worldStations(teacher).every(({ lock }) => lock === null))
})

test('las etiquetas siguen la posición, no el orden de la lista ni el id', async () => {
  const world = await tree('CUATRO-4')
  assert.equal(stationLabel(0, 0), '1-1')
  assert.deepEqual(worldStations(world).map(({ label }) => label), [
    '1-1', '2-1', '2-2', '2-3', '2-4', '3-1', '3-2', '4-1', '4-2', '4-3', '4-4', '4-5', '4-6',
  ])
  world.topics.reverse()
  world.topics[0].artifacts.reverse()
  const stations = worldStations(world)
  assert.equal(stations[0].label, '1-1')
  assert.equal(stations.at(-1)?.label, '4-6')
  assert.equal(stations.find(({ label }) => label === '4-1')?.artifact.title, 'Simula: ordenación por burbuja')
})

test('el código de acceso se normaliza y uno desconocido no devuelve nada', async () => {
  assert.equal(normalizeJoinCode(' trio-3 '), 'TRIO-3')
  assert.equal(normalizeJoinCode('prg4k7'), 'PRG-4K7')
  const trio = await tree('TRIO-3')
  assert.equal((await joinSubject('trio-3'))?.id, trio.id)
  assert.equal((await joinSubject(' TRIO-3 '))?.title, trio.title)
  assert.equal(await joinSubject('NADA-0'), null)
  assert.equal(await joinSubject('   '), null)
  assert.deepEqual((await listSubjects()).map(({ topic_count }) => topic_count), [1, 2, 3, 4])
})

test('completar guarda el progreso, respeta los bloqueos y es idempotente', async () => {
  const world = await tree('CUATRO-4')
  const [first, , third] = ids(world, 1)
  assert.deepEqual(completedIds((await getSubjectById(world.id))!), new Set())
  assert.deepEqual(await completeArtifact(world.id, third), [])
  // Sin completar 2-1, la sala de 2-3 no da el document.
  await assert.rejects(getArtifact(world.id, third), (error) => error instanceof ApiError && error.code === 'artifact_locked')
  await saveProgress(world.id, first, { screen: 's1', step: null })
  assert.deepEqual((await getArtifact(world.id, first)).progress, { status: 'in_progress', attempts: 1, state: { screen: 's1', step: null } })
  const once = await completeArtifact(world.id, first)
  assert.deepEqual(once.map(({ artifact_id, status, attempts }) => [artifact_id, status, attempts]), [[first, 'completed', 1]])
  assert.deepEqual(await completeArtifact(world.id, first), once)
  assert.equal((await completeArtifact(world.id, third)).length, 2)
  const after = (await getSubjectById(world.id))!
  assert.deepEqual(completedIds(after), new Set([first, third]))
  assert.equal(((await getArtifact(world.id, third)).document as { id: string }).id, third)
  assert.equal((await listSubjects()).find(({ id }) => id === world.id)?.completed_count, 2)
  assert.ok(memory.has(`code2escape:v1:progress:${world.id}`))
})
