import { useEffect, useRef, useState } from 'react'
import { Close, Mail } from 'pixelarticons/react'
import { demoStudents, loadChat } from '../services/chat.ts'
import type { ChatMessage, DemoStudent } from '../services/chat.ts'
import './teacherChat.css'

type Chat = Awaited<ReturnType<typeof loadChat>>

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
// Dentro de una sala, la pregunta lleva su contexto («Sobre la sala 1-2»).
export function TeacherChat({ artifactId, levelTitle }: { artifactId?: string; levelTitle?: string }) {
  const [chat, setChat] = useState<Chat | null>(null)
  const [me, setMe] = useState<DemoStudent | null>(null)
  const [students, setStudents] = useState<DemoStudent[]>([])
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [unread, setUnread] = useState(0)
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [aboutRoom, setAboutRoom] = useState(true)
  const thread = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    void loadChat().then(async (module) => {
      if (!alive) return
      setChat(module)
      setMe(module.alumnoDemo())
      setStudents(await demoStudents(module))
    })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (!chat) return
    const refresh = () => {
      const current = chat.alumnoDemo()
      setMe(current)
      if (!current) return
      if (open) chat.marcarLeidos(current.id, 'alumno')
      setMessages(chat.mensajes(current.id))
      setUnread(chat.noLeidos(current.id, 'alumno'))
    }
    refresh()
    const stop = chat.alCambiar(refresh)
    return () => { stop() }
  }, [chat, open])

  useEffect(() => {
    if (open && thread.current) thread.current.scrollTop = thread.current.scrollHeight
  }, [open, messages.length])

  function send() {
    if (!chat || !me || !text.trim()) return
    chat.enviar(me.id, { autor: 'alumno', texto: text, nombre: me.name, contexto: artifactId && aboutRoom ? { artifact_id: artifactId, titulo: levelTitle } : null })
    setText('')
  }

  if (!chat) return null
  return <div className={`teacher-chat ${artifactId ? 'in-room' : 'on-map'}${open ? ' open' : ''}`}>
    {open && <section className="tc-panel" aria-label="Chat con tu profe">
      <header>
        <strong>Chat con tu profe</strong>
        <button type="button" className="tc-close" aria-label="Cerrar" onClick={() => setOpen(false)}><Close aria-hidden="true" /></button>
      </header>
      <label className="tc-demo">
        <span>Demo · eres</span>
        <select value={me?.id ?? ''} onChange={(event) => {
          const student = students.find(({ id }) => id === event.target.value)
          if (student) chat.elegirAlumnoDemo(student)
        }}>
          <option value="" disabled>Elige un alumno…</option>
          {students.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}
        </select>
      </label>
      {me ? <>
        <div className="tc-thread" ref={thread}>
          {messages.length ? messages.map((message) => <div key={message.id} className={`tc-msg ${message.autor}`}>
            {message.contexto && <small className="tc-context">📍 {message.contexto.room_id ? `Sala ${message.contexto.room_id}` : message.contexto.titulo ?? 'Sobre un nivel'}</small>}
            <p><Inline text={message.texto} /></p>
            <small className="tc-meta">{message.autor === 'profe' ? 'Tu profe' : 'Tú'} · {ago(message.fecha)}</small>
          </div>) : <p className="tc-empty">Aún no hay mensajes. Si te atascas, pregunta aquí: tu profe te contestará.</p>}
        </div>
        <form className="tc-form" onSubmit={(event) => { event.preventDefault(); send() }}>
          {artifactId && <label className="tc-about"><input type="checkbox" checked={aboutRoom} onChange={(event) => setAboutRoom(event.target.checked)} /> Sobre este nivel{levelTitle ? `: ${levelTitle}` : ''}</label>}
          <textarea rows={2} value={text} placeholder="Pregunta a tu profe…" onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); send() } }} />
          <button type="submit" className="tc-send" disabled={!text.trim()}>Enviar</button>
        </form>
      </> : <p className="tc-empty">Elige qué alumno eres para ver tus mensajes (solo en la demo, hasta que haya login).</p>}
    </section>}
    <button type="button" className="tc-button" aria-expanded={open} onClick={() => setOpen(!open)}>
      <Mail aria-hidden="true" /> Profe {unread > 0 && <span className="tc-badge" aria-label={`${unread} sin leer`}>{unread}</span>}
    </button>
  </div>
}
