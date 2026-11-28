import { demoWorld, isUnlocked } from '../game/worlds.ts'
import type { World } from '../types/world.ts'
import { defaultAvatar, parseAvatar } from '../game/avatar.ts'
import type { Avatar } from '../game/avatar.ts'

const storageKey = (id: string) => `archipielago:v1:progress:${id}`
const avatarKey = 'code2escape:v1:avatar'

function progress(id: string): string[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(storageKey(id)) ?? '[]')
    return Array.isArray(data) ? data.filter((entry): entry is string => typeof entry === 'string') : []
  } catch {
    return []
  }
}

export const api = {
  getWorld: (id: string) => id === demoWorld.id ? demoWorld : null,
  progress,
  avatar() {
    try {
      return parseAvatar(JSON.parse(localStorage.getItem(avatarKey) ?? 'null'))
    } catch {
      return { ...defaultAvatar }
    }
  },
  saveAvatar(avatar: Avatar) {
    localStorage.setItem(avatarKey, JSON.stringify(parseAvatar(avatar)))
  },
  complete(world: World, roomId: string) {
    const completed = progress(world.id)
    if (!isUnlocked(world, roomId, completed) || completed.includes(roomId)) return completed
    const next = [...completed, roomId]
    localStorage.setItem(storageKey(world.id), JSON.stringify(next))
    return next
  },
}
