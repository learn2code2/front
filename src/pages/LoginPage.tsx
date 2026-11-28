import { useEffect, useState } from 'react'
import { Login, User as UserIcon, UserPlus } from 'pixelarticons/react'
import { useI18n } from '../i18n/index.ts'
import type { MessageKey } from '../i18n/index.ts'
import { backend, currentUser } from '../services/backend.ts'
import type { User } from '../services/backend.ts'
import './home.css'

export function LoginPage() {
  const { t } = useI18n()
  const [demoUsers, setDemoUsers] = useState<User[]>([])
  const error = new URLSearchParams(location.search).get('error')

  useEffect(() => {
    // Already logged in: skip this screen.
    currentUser().then((user) => { if (user) location.assign(user.role ? '/home' : '/role') }, () => {})
    backend.demoUsers().then(setDemoUsers, () => setDemoUsers([]))
  }, [])

  async function enterAsDemo(user: User) {
    await backend.demoLogin(user.id)
    location.assign('/home')
  }

  return <main className="page account-page">
    <h1 tabIndex={-1}>{t('login.title')}</h1>
    <p className="account-lead">{t('login.text')}</p>
    {error && <p className="form-error" role="alert">{t(`error.${error}` as MessageKey)}</p>}
    <div className="account-actions">
      <a className="button primary" href={backend.loginUrl()}><Login aria-hidden="true" /> {t('login.login')}</a>
      <a className="button" href={backend.loginUrl(true)}><UserPlus aria-hidden="true" /> {t('login.signup')}</a>
    </div>
    {demoUsers.length > 0 && <section className="demo-access" aria-labelledby="demo-title">
      <h2 id="demo-title">{t('login.demo')}</h2>
      <p>{t('login.demoText')}</p>
      <div className="demo-users">
        {demoUsers.map((user) => <button key={user.id} type="button" className="button" onClick={() => void enterAsDemo(user)}>
          <UserIcon aria-hidden="true" /> {user.name}
        </button>)}
      </div>
    </section>}
  </main>
}
