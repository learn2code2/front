export const skins = [
  { name: 'Marfil', light: '#ffd9b6', shade: '#d99577' },
  { name: 'Arena', light: '#efb27d', shade: '#c17959' },
  { name: 'Miel', light: '#c88856', shade: '#9e5743' },
  { name: 'Cobre', light: '#ac6c49', shade: '#80463d' },
  { name: 'Caoba', light: '#8c513e', shade: '#65382f' },
  { name: 'Ébano', light: '#6f433a', shade: '#51312f' },
  { name: 'Oliva', light: '#d0a476', shade: '#9d6d52' },
  { name: 'Trigo', light: '#e2bb98', shade: '#b78570' },
] as const

export const outfits = [
  { name: 'Rescate', light: '#ed855e', shade: '#a7433b', trim: '#ffdd91', cut: 'lifevest' },
  { name: 'Marea', light: '#64cbb3', shade: '#2d777d', trim: '#e4efc8', cut: 'overalls' },
  { name: 'Órbita', light: '#b1a7ee', shade: '#655d9e', trim: '#f5e6c1', cut: 'flight' },
  { name: 'Terreno', light: '#bacd78', shade: '#6d7b44', trim: '#f8e0a8', cut: 'utility' },
  { name: 'Vigía', light: '#84a9cb', shade: '#415986', trim: '#efc480', cut: 'coat' },
  { name: 'Ráfaga', light: '#e0b564', shade: '#a36a45', trim: '#faf0c5', cut: 'raincoat' },
] as const

export const hairColors = [
  { name: 'Tinta', light: '#75637f', shade: '#51435e', deep: '#362d43' },
  { name: 'Castaño', light: '#b4805c', shade: '#815738', deep: '#563747' },
  { name: 'Ceniza', light: '#e1e5e8', shade: '#929fae', deep: '#67758e' },
  { name: 'Coral', light: '#ea735d', shade: '#aa4848', deep: '#6f3949' },
  { name: 'Menta', light: '#a4d4a8', shade: '#5c8d78', deep: '#3c6463' },
  { name: 'Ciruela', light: '#ab8db5', shade: '#6d4d87', deep: '#4d365f' },
] as const

export const hairstyles = ['Corto', 'Rizado', 'Melena', 'Coleta', 'Rapado'] as const
export const accessories = ['Ninguno', 'Gafas', 'Auriculares', 'Pañuelo', 'Gorro', 'Linterna'] as const

export interface Avatar {
  username: string
  skin: number
  outfit: number
  hair: number
  hairstyle: number
  accessory: number
}
export const defaultAvatar: Avatar = { username: '', skin: 2, outfit: 0, hair: 0, hairstyle: 0, accessory: 0 }
export const maxUsernameLength = 20

export function cleanUsername(value: string) {
  return value.normalize('NFC').replace(/^ +| +$/g, '').replace(/ {2,}/g, ' ')
}

export function usernameError(username: string) {
  if (!username) return null
  const length = [...username].length
  if (length < 2 || length > maxUsernameLength) return `Usa entre 2 y ${maxUsernameLength} caracteres.`
  if (!/^[\p{L}\p{M}\p{N} _-]+$/u.test(username) || !/[\p{L}\p{N}]/u.test(username)) {
    return 'Usa letras, números, espacios, guiones o guiones bajos.'
  }
  return null
}

export function parseAvatar(value: unknown): Avatar {
  if (!value || typeof value !== 'object') return { ...defaultAvatar }
  const candidate = value as Partial<Avatar>
  const valid = (index: number | undefined, count: number): index is number =>
    index !== undefined && Number.isInteger(index) && index >= 0 && index < count
  const username = typeof candidate.username === 'string' ? cleanUsername(candidate.username) : ''
  // Las versiones anteriores llevaban el gorro integrado en estos dos atuendos.
  const previousCap = candidate.accessory === undefined && (candidate.outfit === 1 || candidate.outfit === 2)
  return {
    username: usernameError(username) ? defaultAvatar.username : username,
    skin: valid(candidate.skin, skins.length) ? candidate.skin : defaultAvatar.skin,
    outfit: valid(candidate.outfit, outfits.length) ? candidate.outfit : defaultAvatar.outfit,
    hair: valid(candidate.hair, hairColors.length) ? candidate.hair : defaultAvatar.hair,
    hairstyle: valid(candidate.hairstyle, hairstyles.length) ? candidate.hairstyle : defaultAvatar.hairstyle,
    accessory: valid(candidate.accessory, accessories.length) ? candidate.accessory : previousCap ? 4 : defaultAvatar.accessory,
  }
}

export function randomAvatar(current: Avatar): Avatar {
  const next = {
    username: current.username,
    skin: Math.floor(Math.random() * skins.length),
    outfit: Math.floor(Math.random() * outfits.length),
    hair: Math.floor(Math.random() * hairColors.length),
    hairstyle: Math.floor(Math.random() * hairstyles.length),
    accessory: Math.floor(Math.random() * accessories.length),
  }
  if (next.skin === current.skin && next.outfit === current.outfit && next.hair === current.hair
    && next.hairstyle === current.hairstyle && next.accessory === current.accessory) {
    next.outfit = (current.outfit + 1) % outfits.length
  }
  return next
}
