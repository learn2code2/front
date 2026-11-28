import { useState } from 'react'
import { BookOpen, Teach } from 'pixelarticons/react'
import { useI18n } from '../i18n/index.ts'
import type { MessageKey } from '../i18n/index.ts'
import { ApiError, backend } from '../services/backend.ts'
import type { Role } from '../services/backend.ts'
import { useSessionUser } from './useSessionUser.ts'
import './home.css'

const options: { role: Role; icon: typeof Teach; title: MessageKey; text: MessageKey }[] = [
  { role: 'teacher', icon: Teach, title: 'role.teacher', text: 'role.teacherText' },
  { role: 'student', icon: BookOpen, title: 'role.student', text: 'role.studentText' },
]

export function RolePage() {
  const { t } = useI18n()
  const session = useSessionUser({ needsRole: false })
  const [error, setError] = useState('')

  if (session.status === 'loading') return <main className="page account-page" aria-busy="true"><p>{t('loading')}</p></main>
  if (session.status === 'error') return <main className="page account-page"><p className="form-error" role="alert">{t(`error.${session.code}` as MessageKey)}</p></main>
  if (session.user.role) {
    location.assign('/home')
    return null
  }

  async function choose(role: Role) {
    try {
      await backend.chooseRole(role)
      location.assign('/home')
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.code : 'generic')
    }
  }

  return <main className="page account-page">
    <h1 tabIndex={-1}>{t('role.title')}</h1>
    <p className="account-lead">{t('role.text')}</p>
    {error && <p className="form-error" role="alert">{t(`error.${error}` as MessageKey, {})}</p>}
    <div className="role-options">
      {options.map(({ role, icon: Icon, title, text }) => <button key={role} type="button" className="role-option" onClick={() => void choose(role)}>
        <Icon aria-hidden="true" />
        <strong>{t(title)}</strong>
        <span>{t(text)}</span>
      </button>)}
    </div>
  </main>
}
