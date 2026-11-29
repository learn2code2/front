// Reglas de bloqueo del archipiélago que sale de la base de datos (SubjectTree).
// Islas = topics por position; puestos = artifacts por position. Solo bloquean los prerrequisitos:
// una isla anterior sin completar no cierra nada. Todo puro: sin red ni almacenamiento.
import type { ArtifactNode, DbProgress, SubjectTree, TopicNode } from '../types/db.ts'

export interface Station {
  artifact: ArtifactNode
  topic: TopicNode
  topicIndex: number
  artifactIndex: number
  label: string
  completed: boolean
  lock: string | null
}

const byPosition = <T extends { position: number }>(items: T[]) => [...items].sort((a, b) => a.position - b.position)

/** Islas ordenadas por position, cada una con sus artifacts ordenados por position. */
export function sortedTopics(tree: SubjectTree): TopicNode[] {
  return byPosition(tree.topics).map((topic) => ({ ...topic, artifacts: byPosition(topic.artifacts) }))
}

/** Ids de los artifacts que el que mira ya ha completado (el progreso viene en el árbol). */
export function completedIds(tree: SubjectTree): Set<string> {
  return new Set(tree.topics.flatMap(({ artifacts }) => artifacts)
    .filter(({ progress }) => progress?.status === 'completed').map(({ id }) => id))
}

/** Etiqueta visible de un puesto ("2-3"). Solo se muestra: el id del puesto es artifact.id. */
export const stationLabel = (topicIndex: number, artifactIndex: number) => `${topicIndex + 1}-${artifactIndex + 1}`

function locate(topics: TopicNode[], artifactId: string) {
  for (const [topicIndex, topic] of topics.entries()) {
    const artifactIndex = topic.artifacts.findIndex(({ id }) => id === artifactId)
    if (artifactIndex >= 0) return { topicIndex, artifactIndex }
  }
  return null
}

/**
 * Lo mismo que calcula el back en GET /subjects/{id}: el progreso de cada artifact y si le falta algún
 * prerrequisito. Lo usan los mocks, que no tienen back.
 */
export function withProgress(tree: SubjectTree, progress: DbProgress[]): SubjectTree {
  const own = new Map(progress.map((entry) => [entry.artifact_id, entry]))
  const completed = new Set(progress.filter(({ status }) => status === 'completed').map(({ artifact_id }) => artifact_id))
  return {
    ...tree,
    topics: tree.topics.map((topic) => ({
      ...topic,
      artifacts: topic.artifacts.map((artifact) => {
        const found = own.get(artifact.id)
        return {
          ...artifact, progress: found ? { status: found.status, attempts: found.attempts } : null,
          locked: artifact.prerequisite_ids.some((id) => !completed.has(id)),
        }
      }),
    })),
  }
}

/** Motivo legible por el que un artifact está bloqueado, o null si se puede jugar. El back decide (locked); aquí se dice qué falta. */
export function artifactLock(tree: SubjectTree, artifactId: string) {
  const topics = sortedTopics(tree)
  const found = locate(topics, artifactId)
  if (!found) return 'Ese puesto no aparece en el mapa.'
  const artifact = topics[found.topicIndex].artifacts[found.artifactIndex]
  if (!artifact.locked) return null
  const completed = completedIds(tree)
  const missing = artifact.prerequisite_ids.filter((id) => !completed.has(id))
  const places = missing.map((id) => locate(topics, id))
  if (!missing.length || places.some((place) => !place)) return 'Falta un puesto previo que no aparece en el mapa.'
  const names = places.map((place) => {
    const { topicIndex, artifactIndex } = place!
    return `el puesto ${stationLabel(topicIndex, artifactIndex)} (${topics[topicIndex].artifacts[artifactIndex].title})`
  })
  return `Antes completa ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`}.`
}

export function isArtifactUnlocked(tree: SubjectTree, artifactId: string) {
  return artifactLock(tree, artifactId) === null
}

/** Todos los puestos del mundo, en orden, con su etiqueta, estado y motivo de bloqueo. */
export function worldStations(tree: SubjectTree): Station[] {
  const completed = completedIds(tree)
  return sortedTopics(tree).flatMap((topic, topicIndex) => topic.artifacts.map((artifact, artifactIndex) => ({
    artifact, topic, topicIndex, artifactIndex,
    label: stationLabel(topicIndex, artifactIndex),
    completed: completed.has(artifact.id),
    lock: artifactLock(tree, artifact.id),
  })))
}
