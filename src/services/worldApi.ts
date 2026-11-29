// Única puerta del juego a los datos del mundo (asignatura → islas → puestos) y al progreso del alumno.
// Sin mocks habla con el back a través del proxy /api del front (con la cookie de sesión).
// Con VITE_USE_MOCKS=true (y en los tests de node) salen de worldMocks.ts y el progreso vive en localStorage.
// Lo que solo hace el profe (crear y ordenar temas y niveles) está en teacherApi.ts y no tiene mocks.
import type { ArtifactDetail, DbProgress, SubjectSummary, SubjectTree } from '../types/db.ts'
import { completedIds, withProgress } from '../game/worldRules.ts'
import { mockDocument, mockSubjectById, mockSubjectByJoinCode, mockSummaries } from './worldMocks.ts'

// En node (tests) no existe import.meta.env: solo lo rellena Vite. El cast evita depender de los
// tipos de vite/client, que el proyecto de los tests no carga.
const env = (import.meta as { env?: Record<string, string | undefined> }).env
export const USE_MOCKS = env ? env.VITE_USE_MOCKS === 'true' : true
const MOCK_DELAY_MS = 150

const storageKey = (subjectId: string) => `code2escape:v1:progress:${subjectId}`
const wait = () => new Promise((resolve) => setTimeout(resolve, MOCK_DELAY_MS))

/** Como el back: sin espacios, en mayúsculas y con el guion si se escribe "PRG4K7". */
export function normalizeJoinCode(raw: string) {
  const code = raw.trim().toUpperCase().replace(/\s+/g, '')
  return code.length === 6 && !code.includes('-') ? `${code.slice(0, 3)}-${code.slice(3)}` : code
}

/** Error del back: status HTTP y el código de FastAPI (detail), p. ej. 409 "artifact_locked". */
export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, code: string, path: string) {
    super(`El servidor respondió ${status} (${code}) en ${path}.`)
    this.status = status
    this.code = code
  }
}

// Los 422 de validación de FastAPI traen una lista; los del back, un texto.
function detailOf(body: unknown) {
  const detail = (body as { detail?: unknown } | null)?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) return detail.map((item: { msg?: string }) => item.msg ?? '').join('; ')
  return ''
}

export async function request<T>(path: string, { method = 'GET', body }: { method?: string; body?: unknown } = {}): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method, credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) throw new ApiError(response.status, detailOf(await response.json().catch(() => null)), path)
  return (response.status === 204 ? undefined : await response.json()) as T
}

const segment = encodeURIComponent

function isProgress(entry: unknown): entry is DbProgress {
  if (!entry || typeof entry !== 'object') return false
  const { artifact_id, status, attempts, completed_at } = entry as Record<string, unknown>
  return typeof artifact_id === 'string' && (status === 'in_progress' || status === 'completed')
    && typeof attempts === 'number' && (completed_at === null || typeof completed_at === 'string')
}

// Guardado como objeto { [artifact.id]: DbProgress }. Lo guardado antes de existir state lo recibe a null.
function storedProgress(subjectId: string): Record<string, DbProgress> {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(storageKey(subjectId)) ?? '{}')
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {}
    return Object.fromEntries(Object.entries(data).filter(([id, entry]) => isProgress(entry) && entry.artifact_id === id)
      .map(([id, entry]: [string, DbProgress]) => [id, { ...entry, state: entry.state ?? null }]))
  } catch {
    return {}
  }
}

function storeProgress(subjectId: string, progress: Record<string, DbProgress>) {
  try {
    localStorage.setItem(storageKey(subjectId), JSON.stringify(progress))
  } catch {
    // Sin almacenamiento: el progreso dura lo que la pestaña.
  }
}

/** Asignaturas del que llama: las del profe o en las que está inscrito el alumno. */
export async function listSubjects(): Promise<SubjectSummary[]> {
  if (!USE_MOCKS) return request('/subjects')
  await wait()
  return mockSummaries().map((summary) => ({ ...summary, completed_count: Object.values(storedProgress(summary.id)).filter(({ status }) => status === 'completed').length }))
}

/** Inscribe al alumno en la asignatura con ese código y la devuelve, o null si no existe. */
export async function joinSubject(code: string): Promise<SubjectSummary | null> {
  const normalized = normalizeJoinCode(code)
  if (!normalized) return null
  if (USE_MOCKS) {
    await wait()
    const tree = await mockSubjectByJoinCode(normalized)
    return tree && (mockSummaries().find(({ id }) => id === tree.id) ?? null)
  }
  try {
    return await request<SubjectSummary>('/subjects/join', { method: 'POST', body: { code: normalized } })
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null
    throw error
  }
}

/** Árbol de la asignatura (con el progreso y los bloqueos del que llama), o null si no existe. 401/403 llegan como ApiError. */
export async function getSubjectById(id: string): Promise<SubjectTree | null> {
  if (USE_MOCKS) {
    await wait()
    const tree = await mockSubjectById(id)
    return tree && withProgress(tree, Object.values(storedProgress(id)))
  }
  try {
    return await request<SubjectTree>(`/subjects/${segment(id)}`)
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null
    throw error
  }
}

/** Un artifact con su document y dónde lo dejó el que llama. Si al alumno le falta un prerrequisito: ApiError 403 artifact_locked. */
export async function getArtifact(subjectId: string, artifactId: string): Promise<ArtifactDetail> {
  if (!USE_MOCKS) return request(`/artifacts/${segment(artifactId)}`)
  const tree = await getSubjectById(subjectId)
  const artifact = tree?.topics.flatMap(({ artifacts }) => artifacts).find(({ id }) => id === artifactId)
  const document = await mockDocument(subjectId, artifactId)
  if (!artifact || document === undefined) throw new ApiError(404, 'artifact_not_found', `/artifacts/${artifactId}`)
  if (artifact.locked) throw new ApiError(403, 'artifact_locked', `/artifacts/${artifactId}`)
  const saved = storedProgress(subjectId)[artifactId]
  const { id, topic_id, position, title, kind, prerequisite_ids } = artifact
  return { id, topic_id, position, title, kind, prerequisite_ids, document, progress: saved ? { status: saved.status, attempts: saved.attempts, state: saved.state } : null }
}

/** Guarda dónde lo dejó el alumno. La primera vez lo da por empezado (y el back comprueba los bloqueos: 409). */
export async function saveProgress(subjectId: string, artifactId: string, state: Record<string, unknown> | null, newAttempt = false): Promise<DbProgress> {
  if (!USE_MOCKS) return request(`/artifacts/${segment(artifactId)}/progress`, { method: 'PUT', body: { state, new_attempt: newAttempt } })
  const stored = storedProgress(subjectId)
  const previous = stored[artifactId]
  stored[artifactId] = previous
    ? { ...previous, state, attempts: previous.attempts + (newAttempt ? 1 : 0) }
    : { artifact_id: artifactId, status: 'in_progress', attempts: 1, completed_at: null, state }
  storeProgress(subjectId, stored)
  return stored[artifactId]
}

/** Lo que hace el alumno dentro del nivel (intentos, pistas, autoevaluaciones), para el panel del profe. */
export interface PlayerEvent {
  type: 'attempt' | 'hint_request' | 'self_assessment'
  object?: string | null
  correct?: boolean | null
  answer?: unknown
  misconception?: string | null
  data?: Record<string, unknown> | null
}

/** Envía un lote de eventos del player. Con keepalive llega aunque el alumno cierre la sala. */
export async function sendEvents(artifactId: string, events: PlayerEvent[]): Promise<void> {
  if (USE_MOCKS || !events.length) return
  await fetch(`/api/artifacts/${segment(artifactId)}/events`, {
    method: 'POST', credentials: 'same-origin', keepalive: true,
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ events }),
  })
}

/** Marca el artifact como completado si no está bloqueado y devuelve el progreso en la asignatura. Repetirlo no cambia nada. */
export async function completeArtifact(subjectId: string, artifactId: string): Promise<DbProgress[]> {
  if (!USE_MOCKS) return request(`/artifacts/${segment(artifactId)}/complete`, { method: 'POST' })
  const tree = await getSubjectById(subjectId)
  const stored = storedProgress(subjectId)
  const artifact = tree?.topics.flatMap(({ artifacts }) => artifacts).find(({ id }) => id === artifactId)
  if (!tree || !artifact || artifact.locked || completedIds(tree).has(artifactId)) return Object.values(stored)
  stored[artifactId] = {
    artifact_id: artifactId, status: 'completed', state: stored[artifactId]?.state ?? null,
    attempts: stored[artifactId]?.attempts ?? 1, completed_at: new Date().toISOString(),
  }
  storeProgress(subjectId, stored)
  return Object.values(stored)
}

/** Motivo legible de un error del back al jugar (bloqueos, sesión, matrícula). */
export function playErrorMessage(error: unknown) {
  if (!(error instanceof ApiError)) return 'No se ha podido conectar con el servidor. Inténtalo de nuevo en un momento.'
  if (error.code === 'artifact_locked') return 'Este puesto todavía está bloqueado: completa antes los puestos que pide.'
  if (error.status === 401) return 'Tu sesión ha caducado. Vuelve a entrar con tu cuenta.'
  if (error.code === 'not_a_member') return 'No estás en esta asignatura. Entra con el código que te ha dado tu profe.'
  if (error.status === 404) return 'Ese puesto ya no existe: puede que tu profe lo haya borrado.'
  return `El servidor no ha podido guardarlo (${error.code || error.status}).`
}
