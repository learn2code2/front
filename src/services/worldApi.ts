// Única puerta a los datos del mundo (asignatura → islas → puestos) y al progreso del alumno.
// Con USE_MOCKS salen de worldMocks.ts y el progreso vive en localStorage; sin ellos, del back.
import type { DbProgress, SubjectTree } from '../types/db.ts'
import { artifactLock, completedIds } from '../game/worldRules.ts'
import { mockSubjectById, mockSubjectByJoinCode } from './worldMocks.ts'

export const USE_MOCKS = true
const MOCK_DELAY_MS = 150

const storageKey = (subjectId: string) => `code2escape:v1:progress:${subjectId}`
// En node (tests) no existe import.meta.env: solo lo rellena Vite. El cast evita depender de los
// tipos de vite/client, que el proyecto de los tests no carga.
const env = () => (import.meta as { env?: Record<string, string | undefined> }).env
const apiUrl = () => env()?.VITE_API_URL ?? 'http://localhost:8000'
const wait = () => new Promise((resolve) => setTimeout(resolve, MOCK_DELAY_MS))

export const normalizeJoinCode = (raw: string) => raw.trim().toUpperCase()

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiUrl()}${path}`, { credentials: 'include', ...init })
  if (!response.ok) throw new Error(`El servidor respondió ${response.status} en ${path}.`)
  return response.json() as Promise<T>
}

function isProgress(entry: unknown): entry is DbProgress {
  if (!entry || typeof entry !== 'object') return false
  const { artifact_id, status, attempts, completed_at } = entry as Record<string, unknown>
  return typeof artifact_id === 'string' && (status === 'in_progress' || status === 'completed')
    && typeof attempts === 'number' && (completed_at === null || typeof completed_at === 'string')
}

// Guardado como objeto { [artifact.id]: DbProgress }.
function storedProgress(subjectId: string): Record<string, DbProgress> {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(storageKey(subjectId)) ?? '{}')
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {}
    return Object.fromEntries(Object.entries(data).filter(([id, entry]) => isProgress(entry) && entry.artifact_id === id))
  } catch {
    return {}
  }
}

function saveProgress(subjectId: string, progress: Record<string, DbProgress>) {
  try {
    localStorage.setItem(storageKey(subjectId), JSON.stringify(progress))
  } catch {
    // Sin almacenamiento: el progreso dura lo que la pestaña.
  }
}

/** Árbol de la asignatura con ese código de acceso, o null si no existe. */
export async function getSubjectByJoinCode(code: string): Promise<SubjectTree | null> {
  const normalized = normalizeJoinCode(code)
  if (!normalized) return null
  if (USE_MOCKS) {
    await wait()
    return mockSubjectByJoinCode(normalized)
  }
  const response = await fetch(`${apiUrl()}/subjects/by-join-code/${encodeURIComponent(normalized)}`, { credentials: 'include' })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`El servidor respondió ${response.status} al buscar el código.`)
  return response.json() as Promise<SubjectTree>
}

/** Árbol de la asignatura con ese id, o null si no existe. */
export async function getSubjectById(id: string): Promise<SubjectTree | null> {
  if (USE_MOCKS) {
    await wait()
    return mockSubjectById(id)
  }
  const response = await fetch(`${apiUrl()}/subjects/${encodeURIComponent(id)}`, { credentials: 'include' })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`El servidor respondió ${response.status} al buscar la asignatura.`)
  return response.json() as Promise<SubjectTree>
}

export async function getProgress(subjectId: string): Promise<DbProgress[]> {
  if (!USE_MOCKS) return request(`/subjects/${encodeURIComponent(subjectId)}/progress`)
  await wait()
  return Object.values(storedProgress(subjectId))
}

/** Marca el artifact como completado si no está bloqueado. Repetirlo no cambia nada. */
export async function completeArtifact(subjectId: string, artifactId: string): Promise<DbProgress[]> {
  if (!USE_MOCKS) {
    return request(`/subjects/${encodeURIComponent(subjectId)}/artifacts/${encodeURIComponent(artifactId)}/complete`, { method: 'POST' })
  }
  await wait()
  const stored = storedProgress(subjectId)
  const progress = Object.values(stored)
  const tree = await mockSubjectById(subjectId)
  if (!tree || completedIds(progress).has(artifactId) || artifactLock(tree, artifactId, progress)) return progress
  stored[artifactId] = {
    artifact_id: artifactId, status: 'completed',
    attempts: (stored[artifactId]?.attempts ?? 0) + 1, completed_at: new Date().toISOString(),
  }
  saveProgress(subjectId, stored)
  return Object.values(stored)
}
