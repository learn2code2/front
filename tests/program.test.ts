import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkProgram, runProgram } from '../src/game/program.ts'
import { demoWorld, isUnlocked } from '../src/game/worlds.ts'

test('las trazas del ejemplo conservan índice y acumulador', () => {
  const room = demoWorld.islands[0].rooms[0]
  const result = runProgram(room.code, room.values, true)
  assert.equal(result.total, 15)
  assert.ok(result.steps.some(({ line, index, total }) => line === 3 && index === 2 && total === 8))
  assert.equal(result.steps.at(-1)?.index, room.values.length)
})

test('evalúa los dos conceptos con varias entradas y rechaza respuestas constantes', () => {
  for (const { rooms: [room] } of demoWorld.islands) {
    assert.equal(checkProgram(room.code, room.concept, room.values, true), null)
    assert.notEqual(checkProgram('let total = 15;', room.concept, room.values, true), null)
  }
})

test('acota bucles y rechaza acceder fuera del array o llamar al entorno', () => {
  assert.throws(() => runProgram('for (;;) {}', []), /no termina/)
  assert.throws(() => runProgram('let total = datos[1];', [2]), /fuera del array/)
  assert.throws(() => runProgram('fetch("/")', []), /no admitida/)
})

test('las salas y la segunda isla requieren completar todo lo anterior', () => {
  assert.ok(isUnlocked(demoWorld, '1-1', []))
  assert.ok(!isUnlocked(demoWorld, '1-2', []))
  assert.ok(!isUnlocked(demoWorld, '2-1', ['1-1', '1-3']))
  assert.ok(isUnlocked(demoWorld, '2-1', ['1-1', '1-2', '1-3']))
  assert.ok(!isUnlocked(demoWorld, '9-9', []))
})
