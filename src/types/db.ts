// Filas de la base de datos (Postgres) tal y como las expone el API del back (feat/world-api).
// subjects → topics (islas, por position) → artifacts (puestos, por position).
export type ArtifactKind = 'theory' | 'practice'
export type ProgressStatus = 'in_progress' | 'completed'
export type Role = 'teacher' | 'student'

/** join_code solo llega al profe dueño; para el alumno es null. */
export interface DbSubject { id: string; teacher_id: string; title: string; description: string; join_code: string | null }
export interface DbTopic { id: string; subject_id: string; position: number; title: string; description: string }
export interface DbArtifact {
  id: string; topic_id: string; position: number; title: string; kind: ArtifactKind
  document: unknown            // classroom-artifact/1, lo juega public/aula/player
  prerequisite_ids: string[]   // así lo expone el API (filas de artifact_prerequisites)
}
/** state: dónde lo dejó el alumno (lo que mande el player), o null. */
export interface DbProgress {
  artifact_id: string; status: ProgressStatus; attempts: number; completed_at: string | null
  state: Record<string, unknown> | null
}

/** Respuesta de GET /subjects/{id}/tree. */
export interface SubjectTree extends DbSubject {
  topics: (DbTopic & { artifacts: DbArtifact[] })[]   // ordenados por position
}

/** Respuesta de GET /subjects y POST /subjects/join. completed_count solo para alumnos. */
export interface SubjectSummary {
  id: string; title: string; description: string; join_code: string | null
  topic_count: number; artifact_count: number; completed_count: number | null
}

/** Respuesta de GET /auth/me. role es null hasta que el usuario lo elige. */
export interface User { id: string; name: string; email: string | null; role: Role | null; locale: string; avatar: Record<string, unknown> | null }
