import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowRight, Clock, Key, Map, User as UserIcon } from 'pixelarticons/react'
import { SessionGate } from '../components/SessionGate.tsx'
import { MOCK_JOIN_CODES } from '../services/worldMocks.ts'
import { ApiError, joinSubject, listSubjects, normalizeJoinCode, USE_MOCKS } from '../services/worldApi.ts'
import { logout, me } from '../services/session.ts'
import type { SubjectSummary, User } from '../types/db.ts'
import './homePage.css'

const lastCodeKey = 'code2escape:v1:last-join-code'
// Los códigos de prueba solo se enseñan en desarrollo y mientras los datos salen de los mocks.
const showMockCodes = USE_MOCKS && Boolean(import.meta.env.DEV)
// Con mocks no hay back ni sesión: se juega como un alumno anónimo.
const MOCK_STUDENT: User = { id: 'usr_mock', name: 'Alumno de prueba', email: null, role: 'student', locale: 'es', avatar: null }

function lastCode() {
  try {
    return localStorage.getItem(lastCodeKey) ?? ''
  } catch {
    return ''
  }
}

function rememberCode(code: string) {
  try {
    localStorage.setItem(lastCodeKey, code)
  } catch {
    // Sin almacenamiento: no se ofrece volver con un toque.
  }
}

// Archipiélagos (asignaturas) en los que ya está el alumno: GET /subjects.
function StudentSubjects({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [subjects, setSubjects] = useState<SubjectSummary[] | 'loading' | 'error'>('loading')
  useEffect(() => {
    let alive = true
    listSubjects().then((found) => { if (alive) setSubjects(found) }, (error: unknown) => {
      if (!alive) return
      if (error instanceof ApiError && error.status === 401) onUnauthorized()
      else setSubjects('error')
    })
    return () => { alive = false }
  }, [])
  if (subjects === 'loading') return <p className="join-session-text" aria-busy="true">Cargando tus asignaturas…</p>
  if (subjects === 'error') return <p className="join-error" role="alert">No se han podido cargar tus asignaturas. Recarga la página en un momento.</p>
  if (!subjects.length) return <p className="join-session-text">Todavía no estás en ninguna asignatura: escribe abajo el código que te ha dado tu profe.</p>
  return <ul className="join-subjects">
    {subjects.map(({ id, title, description, topic_count, artifact_count, completed_count }) => <li key={id}>
      <a className="join-subject" href={`/w/${id}`}>
        <Map aria-hidden="true" />
        <span>
          <strong>{title}</strong>
          {description && <small>{description}</small>}
          <small>{topic_count} {topic_count === 1 ? 'tema' : 'temas'} · {completed_count ?? 0}/{artifact_count} niveles completados</small>
        </span>
        <ArrowRight aria-hidden="true" />
      </a>
    </li>)}
  </ul>
}

// Portada (/), el único home: sin sesión, el login; el profe se va a su menú; el alumno ve sus
// archipiélagos y, en la misma pantalla, puede unirse a otro con el join_code que le ha dado el profe.
// Con initialCode (enlace /join/:joinCode que reparte el profe) se intenta entrar nada más tener sesión de alumno.
export function HomePage({ initialCode, onJoined, onTeacher }: {
  initialCode?: string; onJoined: (subjectId: string) => void; onTeacher: () => void
}) {
  const [user, setUser] = useState<User | null | 'loading' | 'error'>(USE_MOCKS ? MOCK_STUDENT : 'loading')
  const [code, setCode] = useState(() => normalizeJoinCode(initialCode ?? ''))
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [shaking, setShaking] = useState(false)
  const [remembered] = useState(lastCode)
  const alive = useRef(true)
  const tried = useRef(false)
  const joinedRef = useRef(onJoined)
  joinedRef.current = onJoined
  const teacherRef = useRef(onTeacher)
  teacherRef.current = onTeacher
  const student = typeof user === 'object' && user?.role === 'student' ? user : null
  const teacher = typeof user === 'object' && user?.role === 'teacher'

  async function join(raw: string) {
    const normalized = normalizeJoinCode(raw)
    setCode(normalized)
    if (!normalized) {
      fail('Escribe el código que te ha dado tu profe.')
      return
    }
    setLoading(true)
    setError('')
    try {
      const subject = await joinSubject(normalized)
      if (!alive.current) return
      if (!subject) {
        fail(`No encontramos ninguna clase con el código ${normalized}. Revisa que esté bien escrito.`)
        return
      }
      rememberCode(normalized)
      joinedRef.current(subject.id)
    } catch (failure) {
      if (!alive.current) return
      if (failure instanceof ApiError && failure.status === 401) setUser(null)
      else fail('No se ha podido conectar con el servidor. Inténtalo de nuevo en un momento.')
    } finally {
      if (alive.current) setLoading(false)
    }
  }

  function fail(message: string) {
    setLoading(false)
    setError(message)
    setShaking(true)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!loading) void join(code)
  }

  async function switchAccount() {
    await logout().catch(() => undefined)
    if (alive.current) setUser(null)
  }

  useEffect(() => {
    alive.current = true
    if (!USE_MOCKS) me().then((found) => { if (alive.current) setUser(found) }, () => { if (alive.current) setUser('error') })
    return () => { alive.current = false }
  }, [])

  useEffect(() => {
    if (teacher) teacherRef.current()
  }, [teacher])

  useEffect(() => {
    // El código de la URL se prueba una sola vez, aunque StrictMode monte el efecto dos veces.
    if (student && initialCode && !tried.current) {
      tried.current = true
      void join(initialCode)
    }
  }, [student])

  let body
  if (user === 'loading' || teacher) body = <p className="join-session-text" aria-busy="true">Comprobando tu sesión…</p>
  else if (user === 'error') body = <p className="join-error" role="alert">No se ha podido conectar con el servidor. Recarga la página en un momento.</p>
  else if (!user || !user.role) body = <SessionGate user={user} onUser={setUser} />
  else body = <>
    <div className="join-form">
      <span className="join-form-title">Tus asignaturas</span>
      <StudentSubjects onUnauthorized={() => setUser(null)} />
    </div>
    <form className="join-form join-extra" onSubmit={submit} aria-busy={loading} noValidate>
      <label htmlFor="join-code">¿Te han dado un código de clase?</label>
      <input id="join-code" className={shaking ? 'shake' : undefined} value={code} maxLength={32}
        placeholder="PRG-4K7" autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false}
        enterKeyHint="go" aria-invalid={Boolean(error)} aria-describedby="join-error" readOnly={loading}
        onChange={(event) => { setCode(event.target.value.toUpperCase()); setError('') }}
        onAnimationEnd={() => setShaking(false)} />
      <p id="join-error" className="join-error" role="alert">{error}</p>
      <button type="submit" className="join-submit" disabled={loading}>
        {loading ? 'Buscando la clase…' : 'Entrar a la clase ↵'}
      </button>
    </form>
  </>

  return <main className="page join-page">
    <section className="join-cartridge" aria-labelledby="join-title">
      <div className="join-label">
        <span className="join-eyebrow"><Key aria-hidden="true" /> LEARN2CODE</span>
        <h1 id="join-title" tabIndex={-1}>{student ? '¿Qué vas a aprender hoy?' : 'Entra a tu clase'}</h1>
        <p>{student
          ? 'Elige una asignatura y sigue donde lo dejaste. Cada tema tiene niveles de teoría y práctica; en el mapa, cada tema es una isla.'
          : 'Aprende a programar paso a paso, con los temas y niveles que prepara tu profe. Si eres profe, entra para crear tus asignaturas.'}</p>
      </div>
      {body}
      {student && !USE_MOCKS && <p className="join-who">
        <UserIcon aria-hidden="true" /> {student.name}
        <button type="button" onClick={() => void switchAccount()} disabled={loading}>Cambiar de cuenta</button>
      </p>}
      {student && remembered && <div className="join-extra">
        <button type="button" className="join-chip join-last" disabled={loading} onClick={() => void join(remembered)}>
          <Clock aria-hidden="true" /> Volver a <strong>{remembered}</strong>
        </button>
      </div>}
      {student && showMockCodes && <div className="join-extra">
        <span className="join-dev">Códigos de prueba (solo en desarrollo)</span>
        <div className="join-codes">
          {MOCK_JOIN_CODES.map((mock) => <button key={mock} type="button" className="join-chip" disabled={loading}
            onClick={() => void join(mock)}>{mock}</button>)}
        </div>
      </div>}
    </section>
  </main>
}
