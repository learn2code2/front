export const skins = [
  { name: 'Marfil', light: '#ffd9b6', shade: '#d99577' },
  { name: 'Arena', light: '#efb27d', shade: '#c17959' },
  { name: 'Miel', light: '#c88856', shade: '#9e5743' },
  { name: 'Cobre', light: '#ac6c49', shade: '#80463d' },
  { name: 'Caoba', light: '#8c513e', shade: '#65382f' },
  { name: 'Ébano', light: '#6f433a', shade: '#51312f' },
] as const

export const outfits = [
  { name: 'Rescate', light: '#ff8363', shade: '#b94646', trim: '#ffe28b' },
  { name: 'Marea', light: '#64dcc3', shade: '#328f90', trim: '#dbf3ad' },
  { name: 'Órbita', light: '#af9bff', shade: '#655da5', trim: '#e3e6ff' },
  { name: 'Terreno', light: '#d8e874', shade: '#829848', trim: '#fdf4c6' },
] as const

export const hairColors = [
  { name: 'Tinta', light: '#534859', shade: '#322d3a' },
  { name: 'Castaño', light: '#966347', shade: '#674230' },
  { name: 'Ceniza', light: '#e1e5e8', shade: '#929fae' },
  { name: 'Coral', light: '#ea735d', shade: '#aa4848' },
] as const

export interface Avatar { skin: number; outfit: number; hair: number }
export const defaultAvatar: Avatar = { skin: 2, outfit: 0, hair: 0 }

export function parseAvatar(value: unknown): Avatar {
  if (!value || typeof value !== 'object') return { ...defaultAvatar }
  const candidate = value as Partial<Avatar>
  const valid = (index: number | undefined, count: number): index is number =>
    index !== undefined && Number.isInteger(index) && index >= 0 && index < count
  return {
    skin: valid(candidate.skin, skins.length) ? candidate.skin : defaultAvatar.skin,
    outfit: valid(candidate.outfit, outfits.length) ? candidate.outfit : defaultAvatar.outfit,
    hair: valid(candidate.hair, hairColors.length) ? candidate.hair : defaultAvatar.hair,
  }
}

export function randomAvatar(current: Avatar): Avatar {
  const next = {
    skin: Math.floor(Math.random() * skins.length),
    outfit: Math.floor(Math.random() * outfits.length),
    hair: Math.floor(Math.random() * hairColors.length),
  }
  if (next.skin === current.skin && next.outfit === current.outfit && next.hair === current.hair) {
    next.outfit = (current.outfit + 1) % outfits.length
  }
  return next
}
