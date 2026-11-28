// Filas de la base de datos (Tiger Data / Postgres) tal y como las expone el API.
// subjects → topics (islas, por position) → artifacts (puestos, por position).
export type ArtifactKind = 'theory' | 'practice'
export type ProgressStatus = 'in_progress' | 'completed'

export interface DbSubject { id: string; teacher_id: string; title: string; description: string; join_code: string }
export interface DbTopic { id: string; subject_id: string; position: number; title: string; description: string }
export interface DbArtifact {
  id: string; topic_id: string; position: number; title: string; kind: ArtifactKind
  document: unknown            // classroom-artifact/1, lo juega public/aula/player
  prerequisite_ids: string[]   // así lo expone el API (filas de artifact_prerequisites)
}
export interface DbProgress { artifact_id: string; status: ProgressStatus; attempts: number; completed_at: string | null }

/** Respuesta de GET /subjects/by-join-code/:code (endpoint futuro del back). */
export interface SubjectTree extends DbSubject {
  topics: (DbTopic & { artifacts: DbArtifact[] })[]   // ordenados por position
}
