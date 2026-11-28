import rubric from '../assets/rubrica.md?raw'
import { assembleWorld, DEMO_ID, demoWorld, isUnlocked, practiceTypes } from '../game/worlds.ts'
import type { PracticeType, WorldDraft } from '../game/worlds.ts'

const prefix = 'archipielago:v1:'
const worldPrefix = `${prefix}world:`
const maxSource = 24_000
const maxFileSize = 8 * 1024 * 1024

function validDraft(value: unknown): value is WorldDraft {
  if (!value || typeof value !== 'object') return false
  const draft = value as Partial<WorldDraft>
  return typeof draft.title === 'string' && draft.title.trim().length > 0 && draft.title.length <= 80
    && typeof draft.description === 'string' && draft.description.length <= 360
    && (draft.concept === 'sum' || draft.concept === 'count')
    && Array.isArray(draft.activities) && draft.activities.length > 0
    && draft.activities.every((item) => practiceTypes.includes(item))
    && new Set(draft.activities).size === draft.activities.length
}

function parseDraft(text: string | null) {
  if (!text) return null
  try {
    const data: unknown = JSON.parse(text)
    return validDraft(data) ? data : null
  } catch {
    return null
  }
}

const validId = (id: string) => /^[a-z0-9-]{1,64}$/.test(id)
function loadDraft(id: string) {
  return parseDraft(localStorage.getItem(worldPrefix + id))
}

function loadProgress(id: string): string[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(`${prefix}progress:${id}`) ?? '[]')
    return Array.isArray(data) ? data.filter((entry): entry is string => typeof entry === 'string') : []
  } catch {
    return []
  }
}

async function readMaterial(file: File) {
  if (file.size > maxFileSize) throw new Error('El archivo supera los 8 MB.')
  if (/\.txt$/i.test(file.name)) return (await file.text()).slice(0, maxSource)
  if (!/\.pdf$/i.test(file.name)) throw new Error('Selecciona un archivo PDF o TXT.')
  const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist')
  const { default: worker } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  GlobalWorkerOptions.workerSrc = worker
  const document = getDocument({ data: await file.arrayBuffer() })
  try {
    const pdf = await document.promise
    const parts: string[] = []
    let length = 0
    for (let pageNumber = 1; pageNumber <= Math.min(pdf.numPages, 20) && length < maxSource; pageNumber++) {
      const page = await pdf.getPage(pageNumber)
      const { items } = await page.getTextContent()
      const text = items.map((item) => 'str' in item ? item.str : '').join(' ')
      parts.push(text)
      length += text.length
      page.cleanup()
    }
    const text = parts.join('\n').trim()
    if (!text) throw new Error('No se encontró texto en el PDF. Si es un escaneo, usa un TXT.')
    return text.slice(0, maxSource)
  } finally {
    await document.destroy()
  }
}

// El mismo contrato de entrada sirve para un futuro endpoint de generación.
async function generateLocal({ title, content, rubric, activities }: {
  title: string; content: string; rubric: string; activities: PracticeType[]
}): Promise<WorldDraft> {
  if (!rubric.trim() || !content.trim()) throw new Error('Añade contenido para generar el mundo.')
  return {
    title: title.trim().slice(0, 80) || 'Un nuevo archipiélago',
    // La invitación lleva el tema derivado, no fragmentos del material subido.
    description: 'Recorre la memoria, practica en el taller y supera la prueba del faro.',
    concept: /positiv|filtr|condici[oó]n|contar/i.test(content) ? 'count' : 'sum',
    activities,
  }
}

export const api = {
  async login(email: string, password: string) {
    if (email.trim().toLowerCase() !== 'profe@demo.local' || password !== 'archipielago') {
      throw new Error('Credenciales incorrectas. Usa las que aparecen en «Acceso de demostración».')
    }
    sessionStorage.setItem(`${prefix}teacher`, 'demo')
  },
  isTeacher: () => sessionStorage.getItem(`${prefix}teacher`) === 'demo',
  logout: () => sessionStorage.removeItem(`${prefix}teacher`),

  async generateWorld({ title, content, file, activities }: { title: string; content: string; file?: File; activities: PracticeType[] }) {
    const material = file ? await readMaterial(file) : ''
    return generateLocal({ title, content: `${content}\n${material}`.slice(0, maxSource), rubric, activities })
  },
  saveWorld(draft: WorldDraft) {
    if (!validDraft(draft)) throw new Error('El mundo contiene datos no válidos.')
    const id = crypto.randomUUID()
    localStorage.setItem(worldPrefix + id, JSON.stringify(draft))
    return assembleWorld(id, draft)
  },
  listWorlds() {
    return Object.keys(localStorage).filter((key) => key.startsWith(worldPrefix))
      .flatMap((key) => {
        const id = key.slice(worldPrefix.length)
        const draft = loadDraft(id)
        return draft && validId(id) ? [assembleWorld(id, draft)] : []
      })
  },
  getWorld(id: string, invitation = '') {
    if (id === DEMO_ID) return demoWorld
    if (!validId(id)) return null
    const existing = loadDraft(id)
    if (existing) return assembleWorld(id, existing)
    if (!invitation || invitation.length > 3500) return null
    let draft: WorldDraft | null
    try {
      draft = parseDraft(decodeURIComponent(invitation))
    } catch {
      return null
    }
    return draft ? assembleWorld(id, draft) : null
  },
  invitation(id: string) {
    const draft = loadDraft(id)
    return `${location.origin}/play/${id}${draft ? `#${encodeURIComponent(JSON.stringify(draft))}` : ''}`
  },
  progress: loadProgress,
  complete(world: ReturnType<typeof assembleWorld>, roomId: string) {
    const completed = loadProgress(world.id)
    if (!isUnlocked(world, roomId, completed) || completed.includes(roomId)) return completed
    const next = [...completed, roomId]
    localStorage.setItem(`${prefix}progress:${world.id}`, JSON.stringify(next))
    return next
  },
}
