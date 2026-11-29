// Filas de la base de datos (Postgres) tal y como las expone el API del back (feat/content-api).
// subject = archipiélago → topics (islas, por position) → artifacts (niveles o puestos, por position).
export type ArtifactKind = 'theory' | 'practice'
export type ProgressStatus = 'in_progress' | 'completed'
export type Role = 'teacher' | 'student'

/** join_code solo llega al profe dueño; para el alumno es null. */
export interface DbSubject { id: string; teacher_id: string; title: string; description: string; join_code: string | null }
/** TopicOut del back. */
export interface DbTopic { id: string; subject_id: string; position: number; title: string; description: string }
/** Lo común a ArtifactOut y a los artifacts del árbol: todo menos el document. */
export interface DbArtifact {
  id: string; topic_id: string; position: number; title: string; kind: ArtifactKind
  prerequisite_ids: string[]   // así lo expone el API (filas de artifact_prerequisites)
}
/** ArtifactOut: lo que devuelven POST, PUT y PATCH de artifacts. document es classroom-artifact/1 (public/aula/player). */
export interface ArtifactOut extends DbArtifact { document: unknown }
/** Respuesta de GET /artifacts/{id}: con el progreso del que llama (dónde lo dejó), o null si no lo ha empezado. */
export interface ArtifactDetail extends ArtifactOut {
  progress: { status: ProgressStatus; attempts: number; state: Record<string, unknown> | null } | null
}

/** state: dónde lo dejó el alumno (lo que mande el player), o null. */
export interface DbProgress {
  artifact_id: string; status: ProgressStatus; attempts: number; completed_at: string | null
  state: Record<string, unknown> | null
}

/** Un artifact dentro del árbol: progreso del que llama (o null) y si le falta algún prerrequisito (nunca para el profe). */
export interface ArtifactNode extends DbArtifact {
  progress: { status: ProgressStatus; attempts: number } | null
  locked: boolean
}
export type TopicNode = DbTopic & { artifacts: ArtifactNode[] }

/** Respuesta de GET /subjects/{id}: el archipiélago entero, sin los document. */
export interface SubjectTree extends DbSubject {
  topics: TopicNode[]   // ordenados por position
}

/** Respuesta de GET /subjects y POST /subjects/join. completed_count solo para alumnos. */
export interface SubjectSummary {
  id: string; title: string; description: string; join_code: string | null
  topic_count: number; artifact_count: number; completed_count: number | null
}

/** Respuesta de GET /auth/me. role es null hasta que el usuario lo elige. */
export interface User { id: string; name: string; email: string | null; role: Role | null; locale: string; avatar: Record<string, unknown> | null }
