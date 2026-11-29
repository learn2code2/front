// El avatar del jugador vive en este navegador (localStorage), no en el back.
import { defaultAvatar, parseAvatar } from '../game/avatar.ts'
import type { Avatar } from '../game/avatar.ts'

const avatarKey = 'code2escape:v1:avatar'

export function storedAvatar(): Avatar {
  try {
    return parseAvatar(JSON.parse(localStorage.getItem(avatarKey) ?? 'null'))
  } catch {
    return { ...defaultAvatar }
  }
}

export function storeAvatar(avatar: Avatar) {
  try {
    localStorage.setItem(avatarKey, JSON.stringify(parseAvatar(avatar)))
  } catch {
    // Sin almacenamiento: el avatar dura lo que la pestaña.
  }
}
