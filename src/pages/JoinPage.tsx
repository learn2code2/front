import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Clock, Key, Login, User as UserIcon } from 'pixelarticons/react'
import { MOCK_JOIN_CODES } from '../services/worldMocks.ts'
import { ApiError, getProgress, getSubjectByJoinCode, normalizeJoinCode, USE_MOCKS } from '../services/worldApi.ts'
import { auth0Login, chooseRole, DEMO_STUDENTS, demoLogin, logout, me } from '../services/session.ts'
import type { DbProgress, Role, SubjectTree, User } from '../types/db.ts'
import './joinPage.css'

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

// Sin sesión: login demo con los alumnos del seed o con Auth0. Sin rol: se elige una vez.
function SessionGate({ user, onUser }: { user: User | null; onUser: (user: User | null) => void }) {
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function run(action: () => Promise<User | null>) {
    setLoading(true)
    setError('')
    try {
      onUser(await action())
    } catch (failure) {
      setError(failure instanceof ApiError && failure.code === 'demo_login_disabled'
        ? 'El login demo está desactivado en este servidor.'
        : 'No se ha podido conectar con el servidor. Inténtalo de nuevo en un momento.')
    } finally {
      setLoading(false)
    }
  }

  async function auth0() {
    setLoading(true)
    const reason = await auth0Login(location.pathname)
    if (reason) {
      setError(reason)
      setLoading(false)
    }
  }

  const choose = (role: Role) => void run(() => chooseRole(role))
  return <div className="join-form join-session" aria-busy={loading}>
    {user ? <>
      <p className="join-session-text">Hola, <strong>{user.name}</strong>. ¿Cómo vas a usar Code2Escape?</p>
      <button type="button" className="join-submit" disabled={loading} onClick={() => choose('student')}>Soy alumno: quiero jugar</button>
      <button type="button" className="join-chip join-wide" disabled={loading} onClick={() => choose('teacher')}>Soy profe: quiero crear islas</button>
    </> : <>
      <label htmlFor="join-demo-1">Inicia sesión para jugar</label>
      <div className="join-codes">
        {DEMO_STUDENTS.map(({ id, label }, i) => <button key={id} id={`join-demo-${i + 1}`} type="button" className="join-chip join-login"
          disabled={loading} onClick={() => void run(() => demoLogin(id))}><UserIcon aria-hidden="true" /> {label}</button>)}
      </div>
      <button type="button" className="join-submit" disabled={loading} onClick={() => void auth0()}>
        <Login aria-hidden="true" /> Entrar con Auth0
      </button>
    </>}
    <p className="join-error" role="alert">{error}</p>
  </div>
}

// Entrada al mundo de una asignatura: el alumno escribe el join_code que le ha dado el profe.
// Con initialCode (ruta /join/:joinCode) se intenta entrar nada más tener sesión de alumno.
export function JoinPage({ initialCode, onJoined }: {
  initialCode?: string; onJoined: (tree: SubjectTree, progress: DbProgress[]) => void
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
  const student = typeof user === 'object' && user?.role === 'student' ? user : null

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
      const tree = await getSubjectByJoinCode(normalized)
      if (!alive.current) return
      if (!tree) {
        fail(`No hay ningún archipiélago con el código ${normalized}. Revisa que esté bien escrito.`)
        return
      }
      const progress = await getProgress(tree.id)
      if (!alive.current) return
      rememberCode(normalized)
      joinedRef.current(tree, progress)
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
    // El código de la URL se prueba una sola vez, aunque StrictMode monte el efecto dos veces.
    if (student && initialCode && !tried.current) {
      tried.current = true
      void join(initialCode)
    }
  }, [student])

  let body
  if (user === 'loading') body = <p className="join-session-text" aria-busy="true">Comprobando tu sesión…</p>
  else if (user === 'error') body = <p className="join-error" role="alert">No se ha podido conectar con el servidor. Recarga la página en un momento.</p>
  else if (!user || !user.role) body = <SessionGate user={user} onUser={setUser} />
  else if (user.role === 'teacher') body = <div className="join-form join-session">
    <p className="join-session-text">Has entrado como profe (<strong>{user.name}</strong>). Para jugar, entra con una cuenta de alumno; para ver tus islas, ábrelas desde el editor.</p>
    <a className="join-submit join-link" href="/editor">Ir al editor</a>
    <button type="button" className="join-chip join-wide" onClick={() => void switchAccount()}>Cambiar de cuenta</button>
  </div>
  else body = <form className="join-form" onSubmit={submit} aria-busy={loading} noValidate>
    <label htmlFor="join-code">Código</label>
    <input id="join-code" className={shaking ? 'shake' : undefined} value={code} maxLength={32}
      placeholder="PRG-4K7" autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false}
      enterKeyHint="go" aria-invalid={Boolean(error)} aria-describedby="join-error" readOnly={loading}
      onChange={(event) => { setCode(event.target.value.toUpperCase()); setError('') }}
      onAnimationEnd={() => setShaking(false)} />
    <p id="join-error" className="join-error" role="alert">{error}</p>
    <button type="submit" className="join-submit" disabled={loading}>
      {loading ? 'Buscando el archipiélago…' : 'Entrar al archipiélago ↵'}
    </button>
  </form>

  return <main className="page join-page">
    <section className="join-cartridge" aria-labelledby="join-title">
      <div className="join-label">
        <span className="join-eyebrow"><Key aria-hidden="true" /> CÓDIGO DE CLASE</span>
        <h1 id="join-title" tabIndex={-1}>Únete a tu archipiélago</h1>
        <p>Escribe el código que te ha dado tu profe para abrir el mundo de tu asignatura.</p>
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
