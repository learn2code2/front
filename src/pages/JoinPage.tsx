import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Clock, Key } from 'pixelarticons/react'
import { MOCK_JOIN_CODES } from '../services/worldMocks.ts'
import { getProgress, getSubjectByJoinCode, normalizeJoinCode, USE_MOCKS } from '../services/worldApi.ts'
import type { DbProgress, SubjectTree } from '../types/db.ts'
import './joinPage.css'

const lastCodeKey = 'code2escape:v1:last-join-code'
// Los códigos de prueba solo se enseñan en desarrollo y mientras los datos salen de los mocks.
const showMockCodes = USE_MOCKS && Boolean(import.meta.env.DEV)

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

// Entrada al mundo de una asignatura: el alumno escribe el join_code que le ha dado el profe.
// Con initialCode (ruta /join/:joinCode) se intenta entrar nada más abrir la página.
export function JoinPage({ initialCode, onJoined }: {
  initialCode?: string; onJoined: (tree: SubjectTree, progress: DbProgress[]) => void
}) {
  const [code, setCode] = useState(() => normalizeJoinCode(initialCode ?? ''))
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [shaking, setShaking] = useState(false)
  const [remembered] = useState(lastCode)
  const alive = useRef(true)
  const tried = useRef(false)
  const joinedRef = useRef(onJoined)
  joinedRef.current = onJoined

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
    } catch {
      if (alive.current) fail('No se ha podido conectar con el servidor. Inténtalo de nuevo en un momento.')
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

  useEffect(() => {
    alive.current = true
    // El código de la URL se prueba una sola vez, aunque StrictMode monte el efecto dos veces.
    if (initialCode && !tried.current) {
      tried.current = true
      void join(initialCode)
    }
    return () => { alive.current = false }
  }, [])

  return <main className="page join-page">
    <section className="join-cartridge" aria-labelledby="join-title">
      <div className="join-label">
        <span className="join-eyebrow"><Key aria-hidden="true" /> CÓDIGO DE CLASE</span>
        <h1 id="join-title" tabIndex={-1}>Únete a tu archipiélago</h1>
        <p>Escribe el código que te ha dado tu profe para abrir el mundo de tu asignatura.</p>
      </div>
      <form className="join-form" onSubmit={submit} aria-busy={loading} noValidate>
        <label htmlFor="join-code">Código</label>
        <input id="join-code" className={shaking ? 'shake' : undefined} value={code} maxLength={32}
          placeholder="TRIO-3" autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false}
          enterKeyHint="go" aria-invalid={Boolean(error)} aria-describedby="join-error" readOnly={loading}
          onChange={(event) => { setCode(event.target.value.toUpperCase()); setError('') }}
          onAnimationEnd={() => setShaking(false)} />
        <p id="join-error" className="join-error" role="alert">{error}</p>
        <button type="submit" className="join-submit" disabled={loading}>
          {loading ? 'Buscando el archipiélago…' : 'Entrar al archipiélago ↵'}
        </button>
      </form>
      {remembered && <div className="join-extra">
        <button type="button" className="join-chip join-last" disabled={loading} onClick={() => void join(remembered)}>
          <Clock aria-hidden="true" /> Volver a <strong>{remembered}</strong>
        </button>
      </div>}
      {showMockCodes && <div className="join-extra">
        <span className="join-dev">Códigos de prueba (solo en desarrollo)</span>
        <div className="join-codes">
          {MOCK_JOIN_CODES.map((mock) => <button key={mock} type="button" className="join-chip" disabled={loading}
            onClick={() => void join(mock)}>{mock}</button>)}
        </div>
      </div>}
    </section>
  </main>
}
