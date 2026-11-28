// Reglas de bloqueo del mundo que sale de la base de datos (SubjectTree).
// Islas = topics por position; puestos = artifacts por position. Todo puro: sin red ni almacenamiento.
import type { DbArtifact, DbProgress, DbTopic, SubjectTree } from '../types/db.ts'

export type WorldTopic = DbTopic & { artifacts: DbArtifact[] }

export interface Station {
  artifact: DbArtifact
  topic: WorldTopic
  topicIndex: number
  artifactIndex: number
  label: string
  completed: boolean
  lock: string | null
}

const byPosition = <T extends { position: number }>(items: T[]) => [...items].sort((a, b) => a.position - b.position)

/** Islas ordenadas por position, cada una con sus artifacts ordenados por position. */
export function sortedTopics(tree: SubjectTree): WorldTopic[] {
  return byPosition(tree.topics).map((topic) => ({ ...topic, artifacts: byPosition(topic.artifacts) }))
}

/** Ids de los artifacts completados. */
export function completedIds(progress: DbProgress[]): Set<string> {
  return new Set(progress.filter(({ status }) => status === 'completed').map(({ artifact_id }) => artifact_id))
}

/** Etiqueta visible de un puesto ("2-3"). Solo se muestra: el id del puesto es artifact.id. */
export const stationLabel = (topicIndex: number, artifactIndex: number) => `${topicIndex + 1}-${artifactIndex + 1}`

/** Una isla está completa cuando todos sus artifacts lo están; una isla vacía cuenta como completa. */
export function isTopicComplete(topic: WorldTopic, progress: DbProgress[]) {
  const completed = completedIds(progress)
  return topic.artifacts.every(({ id }) => completed.has(id))
}

function locate(topics: WorldTopic[], artifactId: string) {
  for (const [topicIndex, topic] of topics.entries()) {
    const artifactIndex = topic.artifacts.findIndex(({ id }) => id === artifactId)
    if (artifactIndex >= 0) return { topicIndex, artifactIndex }
  }
  return null
}

/** Motivo legible por el que el puente hacia la isla topicIndex está cerrado, o null si se puede cruzar. */
export function bridgeLock(tree: SubjectTree, topicIndex: number, progress: DbProgress[]) {
  const topics = sortedTopics(tree)
  const blockedBy = topics.slice(0, topicIndex).findIndex((topic) => !isTopicComplete(topic, progress))
  return blockedBy < 0 ? null : `Completa la isla ${blockedBy + 1} (${topics[blockedBy].title}) para cruzar.`
}

/** El puente de la isla k a la k+1 se abre cuando la isla k (y las anteriores) están completas. */
export function isBridgeOpen(tree: SubjectTree, fromTopicIndex: number, progress: DbProgress[]) {
  return bridgeLock(tree, fromTopicIndex + 1, progress) === null
}

/** Motivo legible por el que un artifact está bloqueado, o null si se puede jugar. */
export function artifactLock(tree: SubjectTree, artifactId: string, progress: DbProgress[]) {
  const topics = sortedTopics(tree)
  const found = locate(topics, artifactId)
  if (!found) return 'Ese puesto no aparece en el mapa.'
  const island = bridgeLock(tree, found.topicIndex, progress)
  if (island) return island
  const completed = completedIds(progress)
  const missing = topics[found.topicIndex].artifacts[found.artifactIndex].prerequisite_ids.find((id) => !completed.has(id))
  if (!missing) return null
  const where = locate(topics, missing)
  if (!where) return 'Falta un puesto previo que no aparece en el mapa.'
  const { title } = topics[where.topicIndex].artifacts[where.artifactIndex]
  return `Antes completa el puesto ${stationLabel(where.topicIndex, where.artifactIndex)} (${title}).`
}

export function isArtifactUnlocked(tree: SubjectTree, artifactId: string, progress: DbProgress[]) {
  return artifactLock(tree, artifactId, progress) === null
}

/** Todos los puestos del mundo, en orden, con su etiqueta, estado y motivo de bloqueo. */
export function worldStations(tree: SubjectTree, progress: DbProgress[]): Station[] {
  const completed = completedIds(progress)
  return sortedTopics(tree).flatMap((topic, topicIndex) => topic.artifacts.map((artifact, artifactIndex) => ({
    artifact, topic, topicIndex, artifactIndex,
    label: stationLabel(topicIndex, artifactIndex),
    completed: completed.has(artifact.id),
    lock: artifactLock(tree, artifact.id, progress),
  })))
}
