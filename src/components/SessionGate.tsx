import { useState } from 'react'
import { Login, User as UserIcon } from 'pixelarticons/react'
import { ApiError } from '../services/worldApi.ts'
import { auth0Login, chooseRole, DEMO_STUDENTS, DEMO_TEACHER, demoLogin } from '../services/session.ts'
import type { Role, User } from '../types/db.ts'
import '../pages/joinPage.css'

// Sin sesión: login demo (el profe y los alumnos del seed) o con Auth0. Sin rol: se elige una vez.
// Lo usan la portada y el menú del profe; quien lo monta decide adónde ir según el rol.
export function SessionGate({ user, onUser }: { user: User | null; onUser: (user: User | null) => void }) {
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
      <p className="join-session-text">Hola, <strong>{user.name}</strong>. ¿Cómo vas a usar Learn2Code?</p>
      <button type="button" className="join-submit" disabled={loading} onClick={() => choose('student')}>Soy alumno: quiero aprender</button>
      <button type="button" className="join-chip join-wide" disabled={loading} onClick={() => choose('teacher')}>Soy profe: quiero crear asignaturas</button>
    </> : <>
      <span className="join-form-title">Inicia sesión</span>
      <div className="join-codes">
        <button type="button" className="join-chip join-login" disabled={loading}
          onClick={() => void run(() => demoLogin(DEMO_TEACHER.id))}><UserIcon aria-hidden="true" /> {DEMO_TEACHER.label}</button>
        {DEMO_STUDENTS.map(({ id, label }) => <button key={id} type="button" className="join-chip join-login"
          disabled={loading} onClick={() => void run(() => demoLogin(id))}><UserIcon aria-hidden="true" /> {label}</button>)}
      </div>
      <button type="button" className="join-submit" disabled={loading} onClick={() => void auth0()}>
        <Login aria-hidden="true" /> Entrar con Auth0
      </button>
    </>}
    <p className="join-error" role="alert">{error}</p>
  </div>
}
