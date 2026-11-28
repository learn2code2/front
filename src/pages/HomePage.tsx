import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Check, Copy, Plus } from 'pixelarticons/react'
import { useI18n } from '../i18n/index.ts'
import type { MessageKey } from '../i18n/index.ts'
import { ApiError, backend } from '../services/backend.ts'
import type { SubjectSummary, User } from '../services/backend.ts'
import { useSessionUser } from './useSessionUser.ts'
import './home.css'

const errorKey = (error: unknown) => `error.${error instanceof ApiError ? error.code : 'generic'}` as MessageKey

/** /home: the teacher's or the student's menu, depending on the role. */
export function HomePage() {
  const { t } = useI18n()
  const session = useSessionUser()
  if (session.status === 'loading') return <main className="page" aria-busy="true"><p>{t('loading')}</p></main>
  if (session.status === 'error') return <main className="page"><p className="form-error" role="alert">{t(`error.${session.code}` as MessageKey)}</p></main>
  return session.user.role === 'teacher' ? <TeacherHome user={session.user} /> : <StudentHome user={session.user} />
}

function useSubjects() {
  const [subjects, setSubjects] = useState<SubjectSummary[] | null>(null)
  const [error, setError] = useState<unknown>(null)
  useEffect(() => { backend.subjects().then(setSubjects, setError) }, [])
  return { subjects, setSubjects, error }
}

function Heading({ eyebrow, title, user, children }: { eyebrow: string; title: string; user: User; children?: ReactNode }) {
  return <div className="page-heading">
    <div>
      <p className="eyebrow">{eyebrow} · {user.name}</p>
      <h1 tabIndex={-1}>{title}</h1>
    </div>
    {children}
  </div>
}

function TeacherHome({ user }: { user: User }) {
  const { t } = useI18n()
  const { subjects, setSubjects, error } = useSubjects()
  const [creating, setCreating] = useState(false)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [formError, setFormError] = useState<unknown>(null)

  async function create(event: FormEvent) {
    event.preventDefault()
    try {
      const subject = await backend.createSubject(title, description)
      setSubjects((previous) => [subject, ...(previous ?? [])])
      setTitle(''); setDescription(''); setCreating(false); setFormError(null)
    } catch (failure) {
      setFormError(failure)
    }
  }

  return <main className="page home-page">
    <Heading eyebrow={t('teacher.eyebrow')} title={t('teacher.title')} user={user}>
      {!creating && <button type="button" className="button primary" onClick={() => setCreating(true)}>
        <Plus aria-hidden="true" /> {t('teacher.new')}
      </button>}
    </Heading>
    {creating && <form className="home-form panel" onSubmit={(event) => void create(event)}>
      <h2>{t('teacher.new')}</h2>
      <label>{t('teacher.subjectTitle')}
        <input value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={120} autoFocus /></label>
      <label>{t('teacher.subjectDescription')}
        <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={1000} rows={3} /></label>
      {formError !== null && <p className="form-error" role="alert">{t(errorKey(formError))}</p>}
      <div className="form-actions">
        <button type="submit" className="button primary" disabled={!title.trim()}>{t('teacher.create')}</button>
        <button type="button" className="button" onClick={() => setCreating(false)}>{t('teacher.cancel')}</button>
      </div>
    </form>}
    <SubjectList subjects={subjects} error={error} empty={t('teacher.empty')}
      render={(subject) => <JoinCode code={subject.join_code ?? ''} />} />
  </main>
}

function JoinCode({ code }: { code: string }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  async function copy() {
    await navigator.clipboard.writeText(code)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return <div className="join-code">
    <span>{t('teacher.joinCode')}</span>
    <code>{code}</code>
    <button type="button" className="button" onClick={() => void copy()} aria-label={`${t('teacher.copy')} ${code}`}>
      {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />} {t(copied ? 'teacher.copied' : 'teacher.copy')}
    </button>
  </div>
}

function StudentHome({ user }: { user: User }) {
  const { t } = useI18n()
  const { subjects, setSubjects, error } = useSubjects()
  const [code, setCode] = useState('')
  const [joinError, setJoinError] = useState<unknown>(null)

  async function join(event: FormEvent) {
    event.preventDefault()
    try {
      const subject = await backend.joinSubject(code)
      setSubjects((previous) => [subject, ...(previous ?? []).filter(({ id }) => id !== subject.id)])
      setCode(''); setJoinError(null)
    } catch (failure) {
      setJoinError(failure)
    }
  }

  return <main className="page home-page">
    <Heading eyebrow={t('student.eyebrow')} title={t('student.title')} user={user} />
    <form className="home-form panel join-form" onSubmit={(event) => void join(event)}>
      <h2>{t('student.join')}</h2>
      <div className="join-row">
        <label>{t('student.code')}
          <input value={code} onChange={(event) => setCode(event.target.value.toUpperCase())}
            placeholder={t('student.codePlaceholder')} required maxLength={20} autoComplete="off" spellCheck={false} /></label>
        <button type="submit" className="button primary" disabled={!code.trim()}>{t('student.joinButton')}</button>
      </div>
      {joinError !== null && <p className="form-error" role="alert">{t(errorKey(joinError))}</p>}
    </form>
    <SubjectList subjects={subjects} error={error} empty={t('student.empty')} render={(subject) => {
      const total = subject.artifact_count
      const done = subject.completed_count ?? 0
      return <div className="subject-progress">
        <progress max={Math.max(total, 1)} value={done} />
        <span>{t('student.progress', { done, total })}</span>
      </div>
    }} />
  </main>
}

function SubjectList({ subjects, error, empty, render }: {
  subjects: SubjectSummary[] | null; error: unknown; empty: string; render: (subject: SubjectSummary) => ReactNode
}) {
  const { t } = useI18n()
  if (error) return <p className="form-error" role="alert">{t(errorKey(error))}</p>
  if (!subjects) return <p aria-busy="true">{t('loading')}</p>
  if (!subjects.length) return <p className="home-empty">{empty}</p>
  return <ul className="subject-grid">
    {subjects.map((subject) => <li key={subject.id} className="subject-card panel">
      <h2>{subject.title}</h2>
      {subject.description && <p>{subject.description}</p>}
      <p className="subject-meta">
        {t('subject.topics', { count: subject.topic_count })} · {t('subject.artifacts', { count: subject.artifact_count })}
      </p>
      {render(subject)}
    </li>)}
  </ul>
}
