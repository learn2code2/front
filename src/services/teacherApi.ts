// Lo que solo hace el profe dueño de una asignatura (menú del profe): la asignatura, sus temas (islas) y
// sus artifacts (niveles). Siempre contra el back: sin mocks. El contenido de cada nivel se edita en el
// editor (public/aula/editor), que guarda con PUT /artifacts/{id}.
import type { ArtifactKind, ArtifactOut, DbTopic, SubjectSummary } from '../types/db.ts'
import { ApiError, request } from './worldApi.ts'

const segment = encodeURIComponent

export const createSubject = (title: string, description = '') =>
  request<SubjectSummary>('/subjects', { method: 'POST', body: { title, description } })
export const updateSubject = (id: string, changes: { title?: string; description?: string }) =>
  request<SubjectSummary>(`/subjects/${segment(id)}`, { method: 'PATCH', body: changes })
export const deleteSubject = (id: string) => request<void>(`/subjects/${segment(id)}`, { method: 'DELETE' })

/** Sin position va al final. */
export const createTopic = (subjectId: string, title: string, description = '') =>
  request<DbTopic>(`/subjects/${segment(subjectId)}/topics`, { method: 'POST', body: { title, description } })
/** position (desde 1) lo recoloca y el back corre los demás. */
export const updateTopic = (id: string, changes: { title?: string; description?: string; position?: number }) =>
  request<DbTopic>(`/topics/${segment(id)}`, { method: 'PATCH', body: changes })
export const deleteTopic = (id: string) => request<void>(`/topics/${segment(id)}`, { method: 'DELETE' })

/** Con document (una plantilla) se copia tal cual; sin él el back crea uno con title y kind. Va al final del tema. */
export const createArtifact = (topicId: string, body: { document?: unknown; title?: string; kind?: ArtifactKind }) =>
  request<ArtifactOut>(`/topics/${segment(topicId)}/artifacts`, { method: 'POST', body })
/** Renombrar (también el title del document), recolocar o mover a otro tema de la asignatura. */
export const updateArtifact = (id: string, changes: { title?: string; topic_id?: string; position?: number }) =>
  request<ArtifactOut>(`/artifacts/${segment(id)}`, { method: 'PATCH', body: changes })
export const deleteArtifact = (id: string) => request<void>(`/artifacts/${segment(id)}`, { method: 'DELETE' })
/** Sustituye la lista entera. */
export const setPrerequisites = (id: string, prerequisiteIds: string[]) =>
  request<ArtifactOut>(`/artifacts/${segment(id)}/prerequisites`, { method: 'PUT', body: { prerequisite_ids: prerequisiteIds } })

const MESSAGES: Record<string, string> = {
  not_authenticated: 'Tu sesión ha caducado: vuelve a entrar.',
  teacher_only: 'Solo un profe puede hacer esto.',
  not_subject_teacher: 'Esta asignatura es de otro profe.',
  not_a_member: 'No estás en esta asignatura.',
  subject_not_found: 'La asignatura ya no existe.',
  topic_not_found: 'El tema ya no existe: puede que lo hayas borrado en otra pestaña.',
  artifact_not_found: 'El nivel ya no existe: puede que lo hayas borrado en otra pestaña.',
  artifact_locked: 'Este nivel está bloqueado: faltan sus prerrequisitos.',
  prerequisite_cycle: 'Esos prerrequisitos harían un círculo: un nivel acabaría exigiéndose a sí mismo.',
  prerequisite_other_subject: 'Los prerrequisitos tienen que ser niveles de esta misma asignatura.',
  prerequisite_not_found: 'Uno de los prerrequisitos ya no existe: recarga la página.',
  topic_other_subject: 'Solo se puede mover a un tema de esta misma asignatura.',
}

/** Error del back en castellano, para el menú del profe. */
export function teacherErrorMessage(error: unknown) {
  if (!(error instanceof ApiError)) return 'No se ha podido conectar con el servidor. Inténtalo de nuevo en un momento.'
  if (MESSAGES[error.code]) return MESSAGES[error.code]
  if (error.code.startsWith('invalid_document')) return `El contenido del nivel no es válido (${error.code.slice('invalid_document:'.length).trim() || 'revísalo en el editor'}).`
  if (error.status === 401) return MESSAGES.not_authenticated
  if (error.status === 422) return `Hay un dato que no es válido: ${error.code || 'revisa los campos'}.`
  return `El servidor respondió ${error.status}${error.code ? ` (${error.code})` : ''}.`
}
