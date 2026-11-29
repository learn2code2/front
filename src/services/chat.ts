// Chat del alumno con su profe. Usa public/aula/chat.js, el mismo módulo que el editor («Mi clase»).
// De momento los mensajes viven en este navegador; con las tablas conversations/messages del back
// (back/docs/ACTIVITY_AND_CHAT.md) solo cambia ese módulo.

export interface ChatMessage {
  id: string
  autor: 'profe' | 'alumno'
  origen: 'teacher' | 'student' | 'ai_draft'
  texto: string
  contexto: { room_id?: string; artifact_id?: string; titulo?: string } | null
  fecha: string
  leidoPorProfe: boolean
  leidoPorAlumno: boolean
}

export interface DemoStudent {
  id: string
  name: string
}

interface ChatModule {
  mensajes: (alumnoId: string) => ChatMessage[]
  enviar: (alumnoId: string, mensaje: { autor: 'alumno'; texto: string; nombre: string; contexto: ChatMessage['contexto'] }) => ChatMessage | null
  marcarLeidos: (alumnoId: string, quien: 'alumno' | 'profe') => void
  noLeidos: (alumnoId: string, quien: 'alumno' | 'profe') => number
  alCambiar: (fn: () => void) => () => boolean
  alumnoDemo: () => DemoStudent | null
  elegirAlumnoDemo: (alumno: DemoStudent) => void
  conversaciones: () => { alumnoId: string; nombre: string }[]
}

let modulo: Promise<ChatModule> | null = null
// Módulo estático de public/: con la URL completa para que el servidor de Vite no intente transformarlo.
export const loadChat = () =>
  (modulo ??= import(/* @vite-ignore */ new URL('/aula/chat.js', location.origin).href) as Promise<ChatModule>)

/** Alumnos para elegir en la demo (hasta que haya login): los de la clase simulada del back. */
export async function demoStudents(chat: ChatModule): Promise<DemoStudent[]> {
  try {
    const response = await fetch('/api/ai/demo/class-results')
    if (!response.ok) throw new Error()
    const data = await response.json() as { students: DemoStudent[] }
    return data.students.map(({ id, name }) => ({ id, name }))
  } catch {
    return chat.conversaciones().map(({ alumnoId, nombre }) => ({ id: alumnoId, name: nombre }))
  }
}
