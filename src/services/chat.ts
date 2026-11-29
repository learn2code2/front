// Chat del alumno con el profe de la asignatura, guardado en el back (back/docs/ACTIVITY_AND_CHAT.md).
// El profe lo lee y contesta desde «Mi clase» en el editor.
import { request } from './worldApi.ts'

export interface ChatMessage {
  id: string
  author: 'teacher' | 'student'
  origin: 'teacher' | 'student' | 'ai_draft'
  body: string
  context: { artifact_id?: string; title?: string } | null
  created_at: string
}

export interface ChatThread {
  student_id: string
  unread_by_student: number
  unread_by_teacher: number
  messages: ChatMessage[]
}

const path = (subjectId: string, studentId: string, what: 'messages' | 'read' = 'messages') =>
  `/subjects/${encodeURIComponent(subjectId)}/students/${encodeURIComponent(studentId)}/${what}`

export const getThread = (subjectId: string, studentId: string) => request<ChatThread>(path(subjectId, studentId))

export const sendMessage = (subjectId: string, studentId: string, body: string, context: ChatMessage['context']) =>
  request<ChatMessage>(path(subjectId, studentId), { method: 'POST', body: { body, context } })

export const markRead = (subjectId: string, studentId: string) =>
  request<void>(path(subjectId, studentId, 'read'), { method: 'POST' })
