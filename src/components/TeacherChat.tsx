import { useCallback, useEffect, useRef, useState } from 'react'
import { Close, Mail } from 'pixelarticons/react'
import { getThread, markRead, sendMessage } from '../services/chat.ts'
import type { ChatMessage } from '../services/chat.ts'
import { me } from '../services/session.ts'
import './teacherChat.css'


// Markdown mínimo de los mensajes: `código` y **negrita** (el resto, texto tal cual).
function Inline({ text }: { text: string }) {
  return <>{text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('`') && part.endsWith('`') && part.length > 2 ? <code key={i}>{part.slice(1, -1)}</code>
      : part.startsWith('**') && part.endsWith('**') && part.length > 4 ? <strong key={i}>{part.slice(2, -2)}</strong>
        : part)}</>
}

function ago(date: string) {
  const minutes = Math.round((Date.now() - new Date(date).getTime()) / 60000)
  if (minutes < 1) return 'ahora'
  if (minutes < 60) return `hace ${minutes} min`
  const hours = Math.round(minutes / 60)
  return hours < 24 ? `hace ${hours} h` : `hace ${Math.round(hours / 24)} días`
}

// 📬 Chat del alumno con su profe: mensajes del profe (feedback) y preguntas del alumno.
// Solo para alumnos (el profe contesta desde «Mi clase» en el editor). Consulta el back cada 5 s.
// Dentro de un nivel, la pregunta lleva su contexto («Sobre este nivel»).
const POLL_MS = 5000

export function TeacherChat({ subjectId, artifactId, levelTitle }: { subjectId: string; artifactId?: string; levelTitle?: string }) {
  const [studentId, setStudentId] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [unread, setUnread] = useState(0)
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [aboutRoom, setAboutRoom] = useState(true)
  const thread = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    me().then((user) => { if (alive && user?.role === 'student') setStudentId(user.id) }).catch(() => undefined)
    return () => { alive = false }
  }, [])

  const refresh = useCallback(async () => {
    if (!studentId) return
    try {
      const data = await getThread(subjectId, studentId)
      setMessages(data.messages)
      if (open && data.unread_by_student) {
        await markRead(subjectId, studentId)
        setUnread(0)
      } else setUnread(data.unread_by_student)
      setError('')
    } catch {
      setError('No se pueden cargar los mensajes ahora mismo.')
    }
  }, [subjectId, studentId, open])

  useEffect(() => {
    if (!studentId) return
    void refresh()
    const timer = window.setInterval(() => void refresh(), POLL_MS)
    return () => window.clearInterval(timer)
  }, [studentId, refresh])

  useEffect(() => {
    if (open && thread.current) thread.current.scrollTop = thread.current.scrollHeight
  }, [open, messages.length])

  async function send() {
    if (!studentId || !text.trim() || sending) return
    setSending(true)
    try {
      await sendMessage(subjectId, studentId, text.trim(), artifactId && aboutRoom ? { artifact_id: artifactId, ...(levelTitle ? { title: levelTitle } : {}) } : null)
      setText('')
      await refresh()
    } catch {
      setError('No se ha podido enviar. Inténtalo otra vez.')
    }
    setSending(false)
  }

  if (!studentId) return null
  return <div className={`teacher-chat ${artifactId ? 'in-room' : 'on-map'}${open ? ' open' : ''}`}>
    {open && <section className="tc-panel" aria-label="Chat con tu profe">
      <header>
        <strong>Chat con tu profe</strong>
        <button type="button" className="tc-close" aria-label="Cerrar" onClick={() => setOpen(false)}><Close aria-hidden="true" /></button>
      </header>
      <div className="tc-thread" ref={thread}>
        {messages.length ? messages.map((message) => <div key={message.id} className={`tc-msg ${message.author === 'teacher' ? 'profe' : 'alumno'}`}>
          {message.context && <small className="tc-context">📍 {message.context.title ?? 'Sobre un nivel'}</small>}
          <p><Inline text={message.body} /></p>
          <small className="tc-meta">{message.author === 'teacher' ? 'Tu profe' : 'Tú'} · {ago(message.created_at)}</small>
        </div>) : <p className="tc-empty">Aún no hay mensajes. Si te atascas, pregunta aquí: tu profe te contestará.</p>}
      </div>
      {error && <p className="tc-empty" role="alert">{error}</p>}
      <form className="tc-form" onSubmit={(event) => { event.preventDefault(); void send() }}>
        {artifactId && <label className="tc-about"><input type="checkbox" checked={aboutRoom} onChange={(event) => setAboutRoom(event.target.checked)} /> Sobre este nivel{levelTitle ? `: ${levelTitle}` : ''}</label>}
        <textarea rows={2} value={text} placeholder="Pregunta a tu profe…" onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send() } }} />
        <button type="submit" className="tc-send" disabled={!text.trim() || sending}>{sending ? 'Enviando…' : 'Enviar'}</button>
      </form>
    </section>}
    <button type="button" className="tc-button" aria-expanded={open} onClick={() => setOpen(!open)}>
      <Mail aria-hidden="true" /> Profe {unread > 0 && <span className="tc-badge" aria-label={`${unread} sin leer`}>{unread}</span>}
    </button>
  </div>
}
