import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkProgram, runProgram } from '../src/game/program.ts'
import { demoWorld, isUnlocked } from '../src/game/worlds.ts'
import { defaultAvatar, parseAvatar, randomAvatar } from '../src/game/avatar.ts'
import { nextStation } from '../src/game/mapRoutes.ts'

test('las trazas del ejemplo conservan índice y acumulador', () => {
  const room = demoWorld.islands[0].rooms[0]
  const result = runProgram(room.code, room.values, true)
  assert.equal(result.total, 15)
  assert.ok(result.steps.some(({ line, index, total }) => line === 3 && index === 2 && total === 8))
  assert.equal(result.steps.at(-1)?.index, room.values.length)
})

test('evalúa los tres conceptos con varias entradas y rechaza respuestas constantes', () => {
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

test('se puede elegir el orden de teoría y taller, pero el faro y los puentes requieren progreso', () => {
  assert.ok(isUnlocked(demoWorld, '1-1', []))
  assert.ok(isUnlocked(demoWorld, '1-2', []))
  assert.ok(!isUnlocked(demoWorld, '1-3', ['1-2']))
  assert.ok(isUnlocked(demoWorld, '1-3', ['1-2', '1-1']))
  assert.ok(!isUnlocked(demoWorld, '2-1', ['1-1', '1-3']))
  assert.ok(isUnlocked(demoWorld, '2-1', ['1-1', '1-2', '1-3']))
  assert.ok(!isUnlocked(demoWorld, '3-1', ['1-1', '1-2', '1-3', '2-1', '2-2']))
  assert.ok(isUnlocked(demoWorld, '3-1', ['1-1', '1-2', '1-3', '2-1', '2-2', '2-3']))
  assert.ok(!isUnlocked(demoWorld, '9-9', []))
})

test('las direcciones siguen conexiones del tablero, no el orden de la lista', () => {
  assert.equal(nextStation('1-1', 'right'), '1-2')
  assert.equal(nextStation('1-1', 'down'), '1-3')
  assert.equal(nextStation('1-1', 'left'), undefined)
  assert.equal(nextStation('1-3', 'down'), '2-3')
  assert.equal(nextStation('2-3', 'right'), '3-1')
})

test('el avatar valida cada elección guardada y el sorteo produce un cambio', () => {
  assert.deepEqual(parseAvatar({ skin: 5, outfit: 99, hair: '2' }), { ...defaultAvatar, skin: 5 })
  assert.deepEqual(parseAvatar(null), defaultAvatar)
  const named = { ...defaultAvatar, username: 'Marea_7' }
  const randomized = randomAvatar(named)
  assert.notDeepEqual(randomized, named)
  assert.equal(randomized.username, named.username)
  assert.deepEqual(parseAvatar(randomized), randomized)
})

test('el perfil preserva el atuendo de versiones anteriores y normaliza el nombre de usuario', () => {
  assert.deepEqual(parseAvatar({ skin: 5, outfit: 2, hair: 1 }), { ...defaultAvatar, skin: 5, outfit: 2, hair: 1, accessory: 4 })
  assert.equal(parseAvatar({ username: '  Ne\u0301bula   7  ' }).username, 'Nébula 7')
  assert.equal(parseAvatar({ username: '海風' }).username, '海風')
  for (const value of ['x', 'x'.repeat(21), '<x>', 'x\u202Ey', 'x\ny', '---']) {
    assert.equal(parseAvatar({ username: value }).username, '')
  }
})
