import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultAvatar, parseAvatar, randomAvatar } from '../src/game/avatar.ts'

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
