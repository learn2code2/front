import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowRight, Check, Clock, Key, Map, User as UserIcon, Volume2, VolumeX } from 'pixelarticons/react'
import { PixelCanvas } from '../components/PixelCanvas.tsx'
import { SessionGate } from '../components/SessionGate.tsx'
import { TitleBackdrop } from '../components/TitleBackdrop.tsx'
import type { Avatar } from '../game/avatar.ts'
import { drawAvatar } from '../game/avatarArt.ts'
import { playSound, saveSound, soundEnabled } from '../game/cartridgeSound.ts'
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

// Marco de la portada, con sesión o sin ella: el archipiélago de fondo a pantalla completa, la cabecera flotante (logo,
// lo que toque en cada pantalla y el sonido) y la tarjeta de cartucho con el personaje, el título y su contenido.
function TitleFrame({ avatar, actions, title, text, tags, children }: {
  avatar: Avatar; actions?: ReactNode; title: string; text: string; tags?: string[]; children: ReactNode
}) {
  const [sound, setSound] = useState(soundEnabled)
  return <main className="title-screen">
    <TitleBackdrop />
    <header className="title-top">
      <a className="brand title-pill" href="/" aria-label="Learn2Code, inicio">
        <span className="brand-icon" aria-hidden="true">[2]</span><strong>Learn<span>2</span>Code</strong></a>
      <div className="title-actions">
        {actions}
        <button type="button" className="title-pill title-sound" aria-label="Sonido" aria-pressed={sound} onClick={() => {
          setSound(!sound)
          saveSound(!sound)
          if (!sound) void playSound('step')
        }}>{sound ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}</button>
      </div>
    </header>
    <section className="join-cartridge title-card" aria-labelledby="join-title">
      <div className="join-label">
        <div className="title-kicker">
          <span className="join-eyebrow"><Key aria-hidden="true" /> LEARN2CODE</span>
          <span className="title-sprite"><PixelCanvas width={24} height={36} label="Tu personaje"
            draw={(ctx) => { ctx.clearRect(0, 0, 24, 36); drawAvatar(ctx, avatar, 12, 33) }} /></span>
        </div>
        <h1 id="join-title" tabIndex={-1}>{title}</h1>
        <p>{text}</p>
        {tags && <ul className="title-tags">{tags.map((tag) => <li key={tag}>{tag}</li>)}</ul>}
      </div>
      <div className="title-access">{children}</div>
    </section>
  </main>
}

// Portada sin sesión (o sin rol): pantalla de título. «Tengo un código» no entra todavía: guarda el código en la URL
// (/join/:código, onCode) y, al tener sesión de alumno, se entra con él.
function TitleScreen({ user, avatar, code, onUser, onCode }: {
  user: User | null | 'error'; avatar: Avatar; code: string; onUser: (user: User | null) => void; onCode: (code: string) => void
}) {
  const [asking, setAsking] = useState(false)
  const [draft, setDraft] = useState(code)
  const [error, setError] = useState('')

  function save(event: FormEvent) {
    event.preventDefault()
    const normalized = normalizeJoinCode(draft)
    if (!normalized) setError('Escribe el código que te ha dado tu profe.')
    else onCode(normalized)
  }

  const actions = <>
    <button type="button" className="title-pill" aria-expanded={asking} aria-controls="title-code"
      onClick={() => setAsking(!asking)}>
      {code ? <><Check aria-hidden="true" /> Código <strong>{code}</strong></> : <><Key aria-hidden="true" /> Tengo un código</>}
    </button>
    {asking && <form id="title-code" className="join-form title-code" onSubmit={save} noValidate
      onKeyDown={(event) => { if (event.key === 'Escape') setAsking(false) }}>
      <label htmlFor="join-code">Código de clase</label>
      <input id="join-code" value={draft} maxLength={32} placeholder="PRG-4K7" autoFocus
        autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="done"
        aria-invalid={Boolean(error)} aria-describedby="join-error"
        onChange={(event) => { setDraft(event.target.value.toUpperCase()); setError('') }} />
      <p id="join-error" className="join-error" role="alert">{error}</p>
      <button type="submit" className="join-submit">Guardar el código</button>
    </form>}
  </>
  return <TitleFrame avatar={avatar} actions={actions} title="Entra a tu clase"
    text="Aprende a programar paso a paso, con los temas y niveles que prepara tu profe. Si eres profe, entra para crear tus asignaturas."
    tags={['Teoría y práctica', 'Un mapa por asignatura', 'Tu profe te guía']}>
    {code && <p className="title-pending"><Check aria-hidden="true" />
      <span>Entra como alumno y pasarás directo a la clase <strong>{code}</strong>.</span></p>}
    {user === 'error'
      ? <p className="join-error" role="alert">No se ha podido conectar con el servidor. Recarga la página en un momento.</p>
      : <SessionGate user={user} onUser={onUser} />}
  </TitleFrame>
}

// Portada (/), el único home: sin sesión, la pantalla de título con el login; el profe se va a su menú; el alumno ve, en
// el mismo marco, sus archipiélagos y puede unirse a otro con el join_code que le ha dado el profe. En la cabecera del
// alumno solo está lo suyo: el Explorador (avatarControl) y el sonido.
// Con initialCode (enlace /join/:joinCode que reparte el profe) se intenta entrar nada más tener sesión de alumno.
export function HomePage({ initialCode, avatar, avatarControl, onJoined, onTeacher, onCode }: {
  initialCode?: string; avatar: Avatar; avatarControl: ReactNode
  onJoined: (subjectId: string) => void; onTeacher: () => void; onCode: (code: string) => void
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

  // Mientras se comprueba la sesión, o mientras el profe se va a su menú, no se pinta nada.
  if (user === 'loading' || teacher) return <main className="page" aria-busy="true" />
  if (!student) return <TitleScreen user={user} avatar={avatar} code={code} onUser={setUser} onCode={onCode} />
  return <TitleFrame avatar={avatar} actions={avatarControl} title="¿Qué vas a aprender hoy?"
    text="Elige una asignatura y sigue donde lo dejaste. Cada tema tiene niveles de teoría y práctica; en el mapa, cada tema es una isla.">
    <div className="join-form">
      <span className="join-form-title">Tus asignaturas</span>
      <StudentSubjects onUnauthorized={() => setUser(null)} />
    </div>
    <form className="join-form title-join" onSubmit={submit} aria-busy={loading} noValidate>
      <label className="join-divider" htmlFor="join-code">¿Te han dado un código de clase?</label>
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
    {(remembered || showMockCodes) && <div className="join-codes title-shortcuts">
      {remembered && <button type="button" className="join-chip join-last" disabled={loading} onClick={() => void join(remembered)}>
        <Clock aria-hidden="true" /> Volver a <strong>{remembered}</strong>
      </button>}
      {showMockCodes && <>
        <span className="join-dev">Códigos de prueba (solo en desarrollo)</span>
        {MOCK_JOIN_CODES.map((mock) => <button key={mock} type="button" className="join-chip" disabled={loading}
          onClick={() => void join(mock)}>{mock}</button>)}
      </>}
    </div>}
    {!USE_MOCKS && <p className="join-who">
      <UserIcon aria-hidden="true" /> {student.name}
      <button type="button" onClick={() => void switchAccount()} disabled={loading}>Cambiar de cuenta</button>
    </p>}
  </TitleFrame>
}
