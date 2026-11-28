import { useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowRight, GraduationCap } from 'lucide-react'
import { api } from '../services/api.ts'

export function TeacherLogin({ onLogin }: { onLogin: () => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const form = new FormData(event.currentTarget)
    try {
      await api.login(String(form.get('email')), String(form.get('password')))
      onLogin()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo iniciar sesión.')
    } finally {
      setBusy(false)
    }
  }
  return <main className="page login-page">
    <div className="eyebrow"><GraduationCap size={17} /> ESPACIO DOCENTE</div>
    <h1>Acceso del profesor</h1><p>Diseña rutas de aprendizaje para tus alumnos.</p>
    <form className="panel teacher-form" onSubmit={submit}>
      <label>Correo electrónico<input type="email" name="email" autoComplete="username" required placeholder="profe@demo.local" /></label>
      <label>Contraseña<input type="password" name="password" autoComplete="current-password" required /></label>
      {error && <div className="error" role="alert">{error}</div>}
      <button className="button primary w-full" disabled={busy}>Entrar al panel <ArrowRight size={17} /></button>
      <details className="demo-note"><summary>Acceso de demostración</summary><p>Correo: <code>profe@demo.local</code><br />Contraseña: <code>archipielago</code></p></details>
    </form>
  </main>
}
