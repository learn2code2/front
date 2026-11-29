import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, BookOpen, Chart, Check, Copy, Link, Lock, Map as MapIcon, Pencil, Plus, Trash } from 'pixelarticons/react'
import { SessionGate } from '../components/SessionGate.tsx'
import { sortedTopics, stationLabel } from '../game/worldRules.ts'
import { logout, me } from '../services/session.ts'
import {
  createArtifact, createSubject, createTopic, deleteArtifact, deleteSubject, deleteTopic, setPrerequisites,
  teacherErrorMessage, updateArtifact, updateSubject, updateTopic,
} from '../services/teacherApi.ts'
import { ApiError, getSubjectById, listSubjects } from '../services/worldApi.ts'
import type { ArtifactKind, ArtifactNode, SubjectSummary, SubjectTree, TopicNode, User } from '../types/db.ts'
import './teacherPage.css'

// Menú del profe: /profe (sus asignaturas) y /profe/:subjectId (una asignatura: sus temas = islas y sus
// niveles = artifacts). Todo va contra el back; tras cada cambio se vuelve a pedir el árbol, que trae las
// position ya recolocadas. El contenido de cada nivel se edita en el editor (/editor?subject=…&artifact=…).

type Navigate = (href: string, replace?: boolean) => void
const kindLabel: Record<ArtifactKind, string> = { theory: 'Teoría', practice: 'Práctica' }

// Plantillas de public/aula/examples (las mismas que ofrece el editor). Es un módulo de public/: se carga en
// tiempo de ejecución, Vite no deja importarlo desde src.
type Template = { archivo: string; nombre: string; descripcion: string }
let templates: Promise<Template[]> | undefined
function loadTemplates() {
  templates ??= import(/* @vite-ignore */ `${location.origin}/aula/examples/index.js`)
    .then((module: { PLANTILLAS: Template[] }) => module.PLANTILLAS)
  templates.catch(() => { templates = undefined })
  return templates
}
async function templateDocument(archivo: string) {
  const response = await fetch(`/aula/examples/${encodeURIComponent(archivo)}`)
  if (!response.ok) throw new Error(`No se ha podido cargar la plantilla ${archivo}.`)
  return await response.json() as Record<string, unknown>
}

/** Documento mínimo que el editor puede abrir: una pantalla con el título. */
function blankDocument(title: string, kind: ArtifactKind) {
  return {
    format: 'classroom-artifact/1', id: `art_${Math.random().toString(36).slice(2, 8)}`, title, kind, concepts: [],
    language: 'python', completion: 'all_screens', hints: [],
    screens: [{ id: 's1', layout: 'simple', objects: [{ id: 'h1', type: 'title', zone: 'main', content: title }], steps: [], rules: [] }],
  }
}

// Sin sesión de profe no hay menú: login, elegir rol o aviso de que la cuenta es de alumno.
function TeacherGate({ children }: { children: (user: User, onLogout: () => void) => ReactNode }) {
  const [user, setUser] = useState<User | null | 'loading' | 'error'>('loading')
  useEffect(() => {
    let alive = true
    me().then((found) => { if (alive) setUser(found) }, () => { if (alive) setUser('error') })
    return () => { alive = false }
  }, [])
  async function leave() {
    await logout().catch(() => undefined)
    setUser(null)
  }
  if (user === 'loading') return <main className="page profe-page" aria-busy="true" />
  if (typeof user === 'object' && user?.role === 'teacher') return children(user, () => void leave())
  return <main className="page join-page">
    <section className="join-cartridge" aria-labelledby="profe-gate-title">
      <div className="join-label">
        <span className="join-eyebrow"><BookOpen aria-hidden="true" /> MENÚ DEL PROFE</span>
        <h1 id="profe-gate-title" tabIndex={-1}>Entra como profe</h1>
        <p>Aquí creas tus asignaturas y las organizas en temas y niveles de teoría y práctica para tus alumnos.</p>
      </div>
      {user === 'error' ? <p className="join-error" role="alert">No se ha podido conectar con el servidor. Recarga la página en un momento.</p>
        : user?.role === 'student' ? <div className="join-form join-session">
          <p className="join-session-text">Has entrado como alumno (<strong>{user.name}</strong>). El menú del profe es solo para profes.</p>
          <a className="join-submit join-link" href="/">Ir a mis asignaturas</a>
          <button type="button" className="join-chip join-wide" onClick={() => void leave()}>Cambiar de cuenta</button>
        </div>
        : <SessionGate user={user} onUser={setUser} />}
    </section>
  </main>
}

function Notice({ notice, onClose }: { notice: string; onClose: () => void }) {
  if (!notice) return null
  return <p className="profe-notice" role="alert"><Lock aria-hidden="true" /> {notice}
    <button type="button" onClick={onClose} aria-label="Cerrar el aviso">✕</button></p>
}

function TopBar({ user, onLogout, children }: { user: User; onLogout: () => void; children?: ReactNode }) {
  return <div className="profe-topbar">
    <span className="profe-eyebrow"><BookOpen aria-hidden="true" /> MENÚ DEL PROFE</span>
    {children}
    <span className="profe-user">{user.name}<button type="button" onClick={onLogout}>Salir</button></span>
  </div>
}

// /profe: las asignaturas del profe y crear una nueva.
export function TeacherHome({ navigate }: { navigate: Navigate }) {
  return <TeacherGate>{(user, onLogout) => <SubjectList user={user} onLogout={onLogout} navigate={navigate} />}</TeacherGate>
}

function SubjectList({ user, onLogout, navigate }: { user: User; onLogout: () => void; navigate: Navigate }) {
  const [subjects, setSubjects] = useState<SubjectSummary[] | null>(null)
  const [notice, setNotice] = useState('')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let alive = true
    listSubjects().then((found) => { if (alive) setSubjects(found) }, (error: unknown) => {
      if (alive) {
        setSubjects([])
        setNotice(teacherErrorMessage(error))
      }
    })
    return () => { alive = false }
  }, [])

  async function create(event: FormEvent) {
    event.preventDefault()
    if (!title.trim() || busy) return
    setBusy(true)
    try {
      const subject = await createSubject(title.trim(), description.trim())
      navigate(`/profe/${subject.id}`)
    } catch (error) {
      setNotice(teacherErrorMessage(error))
      setBusy(false)
    }
  }

  return <main className="page profe-page">
    <TopBar user={user} onLogout={onLogout} />
    <div className="profe-heading">
      <h1 tabIndex={-1}>Mis asignaturas</h1>
      <p>Organiza cada asignatura en temas y cada tema en niveles de teoría o práctica. Tus alumnos los recorren en un mapa: cada tema es una isla.</p>
    </div>
    <Notice notice={notice} onClose={() => setNotice('')} />
    <div className="profe-subjects" aria-busy={!subjects}>
      {subjects?.map((subject) => <a key={subject.id} className="profe-subject" href={`/profe/${subject.id}`}>
        <span className="profe-subject-code">{subject.join_code}</span>
        <strong>{subject.title}</strong>
        {subject.description && <small>{subject.description}</small>}
        <span className="profe-subject-stats">{subject.topic_count} {subject.topic_count === 1 ? 'tema' : 'temas'} · {subject.artifact_count} {subject.artifact_count === 1 ? 'nivel' : 'niveles'}
          <ArrowRight aria-hidden="true" /></span>
      </a>)}
      <form className="profe-subject profe-new" onSubmit={(event) => void create(event)}>
        <span className="profe-subject-code"><Plus aria-hidden="true" /> NUEVA</span>
        <label>Título<input value={title} maxLength={120} required placeholder="Programación 2" onChange={(event) => setTitle(event.target.value)} /></label>
        <label>Descripción<input value={description} maxLength={1000} placeholder="Opcional" onChange={(event) => setDescription(event.target.value)} /></label>
        <button type="submit" className="profe-button primary" disabled={busy || !title.trim()}>Crear asignatura</button>
      </form>
    </div>
    {subjects && !subjects.length && !notice && <p className="profe-empty">Todavía no tienes asignaturas: crea la primera.</p>}
  </main>
}

// /profe/:subjectId: una asignatura concreta.
export function TeacherSubject({ subjectId, navigate }: { subjectId: string; navigate: Navigate }) {
  return <TeacherGate>{(user, onLogout) => <SubjectEditor user={user} onLogout={onLogout} subjectId={subjectId} navigate={navigate} />}</TeacherGate>
}

/** Botón que pide confirmación en el sitio antes de borrar. */
function ConfirmDelete({ label, question, disabled, onConfirm }: { label: string; question: string; disabled: boolean; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false)
  if (!asking) return <button type="button" className="profe-icon danger" title={label} aria-label={label} disabled={disabled}
    onClick={() => setAsking(true)}><Trash aria-hidden="true" /></button>
  return <span className="profe-confirm" role="group" aria-label={question}>
    <span>{question}</span>
    <button type="button" className="profe-button danger" disabled={disabled} onClick={() => { setAsking(false); onConfirm() }}>Sí, borrar</button>
    <button type="button" className="profe-button" onClick={() => setAsking(false)}>Cancelar</button>
  </span>
}

/** Nombre editable en el sitio: un botón con el lápiz lo cambia por un campo. */
function Rename({ value, label, disabled, onSave }: { value: string; label: string; disabled: boolean; onSave: (title: string) => void }) {
  const [editing, setEditing] = useState<string | null>(null)
  if (editing === null) return <button type="button" className="profe-icon" title={label} aria-label={label} disabled={disabled}
    onClick={() => setEditing(value)}><Pencil aria-hidden="true" /></button>
  return <form className="profe-rename" onSubmit={(event) => {
    event.preventDefault()
    const title = editing.trim()
    setEditing(null)
    if (title && title !== value) onSave(title)
  }}>
    <input aria-label={label} value={editing} maxLength={200} autoFocus onChange={(event) => setEditing(event.target.value)}
      onKeyDown={(event) => { if (event.key === 'Escape') setEditing(null) }} />
    <button type="submit" className="profe-button primary">Guardar</button>
    <button type="button" className="profe-button" onClick={() => setEditing(null)}>Cancelar</button>
  </form>
}

function SubjectEditor({ user, onLogout, subjectId, navigate }: { user: User; onLogout: () => void; subjectId: string; navigate: Navigate }) {
  const [tree, setTree] = useState<SubjectTree | null | 'loading' | 'forbidden'>('loading')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const alive = useRef(true)

  async function reload() {
    try {
      const found = await getSubjectById(subjectId)
      if (alive.current) setTree(found)
    } catch (error) {
      if (!alive.current) return
      if (error instanceof ApiError && error.status === 403) setTree('forbidden')
      else setNotice(teacherErrorMessage(error))
    }
  }

  // Cada cambio: llamada al back y árbol nuevo. Los errores se enseñan traducidos arriba.
  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setNotice('')
    try {
      await action()
    } catch (error) {
      if (alive.current) setNotice(teacherErrorMessage(error))
    }
    await reload()
    if (alive.current) setBusy(false)
  }

  useEffect(() => {
    alive.current = true
    void reload()
    return () => { alive.current = false }
  }, [subjectId])

  if (tree === 'loading') return <main className="page profe-page" aria-busy="true"><TopBar user={user} onLogout={onLogout} /></main>
  if (!tree || tree === 'forbidden') return <main className="page profe-page">
    <TopBar user={user} onLogout={onLogout} />
    <div className="profe-heading">
      <h1 tabIndex={-1}>{tree ? 'Esta asignatura es de otro profe' : 'Asignatura no encontrada'}</h1>
      <p>{tree ? 'Solo su profe puede editarla.' : 'Puede que la hayas borrado.'}</p>
    </div>
    <a className="profe-button" href="/profe"><ArrowLeft aria-hidden="true" /> Mis asignaturas</a>
  </main>

  const topics = sortedTopics(tree)
  const levelCount = topics.reduce((count, { artifacts }) => count + artifacts.length, 0)
  return <main className="page profe-page" aria-busy={busy}>
    <TopBar user={user} onLogout={onLogout}><a className="profe-back" href="/profe"><ArrowLeft aria-hidden="true" /> Mis asignaturas</a></TopBar>
    <SubjectHeader tree={tree} topicCount={topics.length} levelCount={levelCount} busy={busy}
      onSave={(changes) => void run(() => updateSubject(tree.id, changes))}
      onDelete={() => {
        setBusy(true)
        deleteSubject(tree.id).then(() => navigate('/profe', true), (error: unknown) => {
          setNotice(teacherErrorMessage(error))
          setBusy(false)
        })
      }} />
    <Notice notice={notice} onClose={() => setNotice('')} />
    <section className="profe-topics" aria-labelledby="profe-topics-title">
      <div className="profe-section-head">
        <h2 id="profe-topics-title">Temas <small>en el orden en que los verán tus alumnos; cada tema es una isla del mapa</small></h2>
      </div>
      {topics.map((topic, index) => <TopicCard key={topic.id} topic={topic} index={index} topics={topics} busy={busy} run={run}
        subjectId={tree.id} onError={setNotice} />)}
      {!topics.length && <p className="profe-empty">Esta asignatura todavía no tiene temas: crea el primero para empezar.</p>}
      <NewTopic busy={busy} onCreate={(title, description) => void run(() => createTopic(tree.id, title, description))} />
    </section>
  </main>
}

function SubjectHeader({ tree, topicCount, levelCount, busy, onSave, onDelete }: {
  tree: SubjectTree; topicCount: number; levelCount: number; busy: boolean
  onSave: (changes: { title: string; description: string }) => void; onDelete: () => void
}) {
  const [title, setTitle] = useState(tree.title)
  const [description, setDescription] = useState(tree.description)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    setTitle(tree.title)
    setDescription(tree.description)
  }, [tree.title, tree.description])
  const changed = title.trim() !== tree.title || description.trim() !== tree.description

  async function copy() {
    if (!tree.join_code) return
    try {
      await navigator.clipboard.writeText(tree.join_code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Sin permiso para el portapapeles: el código se ve y se puede seleccionar a mano.
    }
  }

  return <section className="profe-subject-head" aria-label="Asignatura">
    <form className="profe-label" onSubmit={(event) => {
      event.preventDefault()
      if (title.trim() && changed) onSave({ title: title.trim(), description: description.trim() })
    }}>
      <span className="profe-eyebrow">ASIGNATURA · {topicCount} {topicCount === 1 ? 'TEMA' : 'TEMAS'} · {levelCount} {levelCount === 1 ? 'NIVEL' : 'NIVELES'}</span>
      <label className="sr-only" htmlFor="profe-title">Título de la asignatura</label>
      <input id="profe-title" className="profe-title-input" value={title} maxLength={120} required onChange={(event) => setTitle(event.target.value)} />
      <label className="sr-only" htmlFor="profe-description">Descripción</label>
      <textarea id="profe-description" value={description} maxLength={1000} rows={2} placeholder="Descripción para tus alumnos (opcional)"
        onChange={(event) => setDescription(event.target.value)} />
      {changed && <div className="profe-row">
        <button type="submit" className="profe-button primary" disabled={busy || !title.trim()}><Check aria-hidden="true" /> Guardar cambios</button>
        <button type="button" className="profe-button" onClick={() => { setTitle(tree.title); setDescription(tree.description) }}>Deshacer</button>
      </div>}
    </form>
    <div className="profe-side">
      <div className="profe-code">
        <span>CÓDIGO DE CLASE</span>
        <strong>{tree.join_code}</strong>
        <button type="button" className="profe-button" onClick={() => void copy()}>{copied ? <><Check aria-hidden="true" /> ¡Copiado!</> : <><Copy aria-hidden="true" /> Copiar</>}</button>
        <small>Tus alumnos entran con él en la portada.</small>
      </div>
      <a className="profe-button primary profe-wide" href={`/w/${tree.id}`}><MapIcon aria-hidden="true" /> Ver el mapa de la asignatura</a>
      <a className="profe-button profe-wide" href={`/editor?subject=${encodeURIComponent(tree.id)}`}><Pencil aria-hidden="true" /> Abrir el editor</a>
      <a className="profe-button profe-wide" href={`/editor?subject=${encodeURIComponent(tree.id)}&tab=clase`}><Chart aria-hidden="true" /> Mi clase: resultados y chat</a>
      <div className="profe-danger-zone">
        <ConfirmDelete label="Borrar la asignatura" question="¿Borrar la asignatura con todos sus temas, niveles y el progreso de los alumnos?"
          disabled={busy} onConfirm={onDelete} />
        <span>Borrar asignatura</span>
      </div>
    </div>
  </section>
}

function NewTopic({ busy, onCreate }: { busy: boolean; onCreate: (title: string, description: string) => void }) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  return <form className="profe-new-topic" onSubmit={(event) => {
    event.preventDefault()
    if (!title.trim()) return
    onCreate(title.trim(), description.trim())
    setTitle('')
    setDescription('')
  }}>
    <span className="profe-island-number"><Plus aria-hidden="true" /> TEMA NUEVO</span>
    <label>Título del tema<input value={title} maxLength={120} placeholder="Diccionarios" onChange={(event) => setTitle(event.target.value)} /></label>
    <label>Descripción<input value={description} maxLength={1000} placeholder="Opcional" onChange={(event) => setDescription(event.target.value)} /></label>
    <button type="submit" className="profe-button primary" disabled={busy || !title.trim()}><Plus aria-hidden="true" /> Crear tema</button>
  </form>
}

function TopicCard({ topic, index, topics, busy, run, subjectId, onError }: {
  topic: TopicNode; index: number; topics: TopicNode[]; busy: boolean; run: (action: () => Promise<unknown>) => Promise<void>
  subjectId: string; onError: (message: string) => void
}) {
  const number = String(index + 1).padStart(2, '0')
  return <article className="profe-topic" aria-labelledby={`topic-${topic.id}`}>
    <header className="profe-topic-head">
      <span className="profe-island-number">TEMA {number}</span>
      <div className="profe-topic-title">
        <h3 id={`topic-${topic.id}`}>{topic.title}</h3>
        {topic.description && <p>{topic.description}</p>}
      </div>
      <div className="profe-actions">
        <button type="button" className="profe-icon" title="Subir el tema" aria-label="Subir el tema" disabled={busy || index === 0}
          onClick={() => void run(() => updateTopic(topic.id, { position: topic.position - 1 }))}><ArrowUp aria-hidden="true" /></button>
        <button type="button" className="profe-icon" title="Bajar el tema" aria-label="Bajar el tema" disabled={busy || index === topics.length - 1}
          onClick={() => void run(() => updateTopic(topic.id, { position: topic.position + 1 }))}><ArrowDown aria-hidden="true" /></button>
        <Rename value={topic.title} label="Renombrar el tema" disabled={busy} onSave={(title) => void run(() => updateTopic(topic.id, { title }))} />
        <ConfirmDelete label="Borrar el tema" disabled={busy}
          question={topic.artifacts.length ? `¿Borrar el tema y sus ${topic.artifacts.length} ${topic.artifacts.length === 1 ? 'nivel' : 'niveles'}?` : '¿Borrar el tema?'}
          onConfirm={() => void run(() => deleteTopic(topic.id))} />
      </div>
    </header>
    <ol className="profe-levels">
      {topic.artifacts.map((artifact, artifactIndex) => <LevelRow key={artifact.id} artifact={artifact} label={stationLabel(index, artifactIndex)}
        topic={topic} topics={topics} first={artifactIndex === 0} last={artifactIndex === topic.artifacts.length - 1} busy={busy} run={run}
        subjectId={subjectId} />)}
      {!topic.artifacts.length && <li className="profe-empty">Este tema todavía no tiene niveles.</li>}
    </ol>
    <NewLevel busy={busy} onError={onError} onCreate={(body) => run(() => createArtifact(topic.id, body))} />
  </article>
}

function LevelRow({ artifact, label, topic, topics, first, last, busy, run, subjectId }: {
  artifact: ArtifactNode; label: string; topic: TopicNode; topics: TopicNode[]; first: boolean; last: boolean; busy: boolean
  run: (action: () => Promise<unknown>) => Promise<void>; subjectId: string
}) {
  const [editingPrerequisites, setEditingPrerequisites] = useState(false)
  const labels = new Map(topics.flatMap((other, t) => other.artifacts.map((level, a) => [level.id, { label: stationLabel(t, a), title: level.title }])))
  return <li className="profe-level">
    <div className="profe-level-row">
      <span className="profe-level-label">{label}</span>
      <div className="profe-level-title">
        <strong>{artifact.title}</strong>
        <span className="profe-chips">
          <span className={`profe-chip ${artifact.kind}`}>{kindLabel[artifact.kind]}</span>
          {artifact.prerequisite_ids.map((id) => <span key={id} className="profe-chip prerequisite" title={labels.get(id)?.title}>
            <Lock aria-hidden="true" /> exige {labels.get(id)?.label ?? '¿?'}</span>)}
        </span>
      </div>
      <div className="profe-actions">
        <button type="button" className="profe-icon" title="Subir el nivel" aria-label="Subir el nivel" disabled={busy || first}
          onClick={() => void run(() => updateArtifact(artifact.id, { position: artifact.position - 1 }))}><ArrowUp aria-hidden="true" /></button>
        <button type="button" className="profe-icon" title="Bajar el nivel" aria-label="Bajar el nivel" disabled={busy || last}
          onClick={() => void run(() => updateArtifact(artifact.id, { position: artifact.position + 1 }))}><ArrowDown aria-hidden="true" /></button>
        {topics.length > 1 && <select className="profe-move" aria-label="Mover a otro tema" value="" disabled={busy}
          onChange={(event) => { if (event.target.value) void run(() => updateArtifact(artifact.id, { topic_id: event.target.value })) }}>
          <option value="">Mover a…</option>
          {topics.map((other, t) => other.id === topic.id ? null : <option key={other.id} value={other.id}>Tema {t + 1} · {other.title}</option>)}
        </select>}
        <Rename value={artifact.title} label="Renombrar el nivel" disabled={busy} onSave={(title) => void run(() => updateArtifact(artifact.id, { title }))} />
        <button type="button" className="profe-icon" title="Prerrequisitos" aria-label="Prerrequisitos" aria-expanded={editingPrerequisites}
          disabled={busy} onClick={() => setEditingPrerequisites(!editingPrerequisites)}><Link aria-hidden="true" /></button>
        <a className="profe-button" href={`/editor?subject=${encodeURIComponent(subjectId)}&artifact=${encodeURIComponent(artifact.id)}`}>
          <Pencil aria-hidden="true" /> Editar contenido</a>
        <ConfirmDelete label="Borrar el nivel" question="¿Borrar el nivel y el progreso de los alumnos en él?" disabled={busy}
          onConfirm={() => void run(() => deleteArtifact(artifact.id))} />
      </div>
    </div>
    {editingPrerequisites && <Prerequisites artifact={artifact} topics={topics} onClose={() => setEditingPrerequisites(false)}
      onSave={async (ids) => {
        await setPrerequisites(artifact.id, ids)
        setEditingPrerequisites(false)
        await run(async () => undefined)
      }} />}
  </li>
}

// Selector de los otros niveles de la asignatura. Los 422 (círculos, niveles borrados) se ven aquí mismo.
function Prerequisites({ artifact, topics, onClose, onSave }: {
  artifact: ArtifactNode; topics: TopicNode[]; onClose: () => void; onSave: (ids: string[]) => Promise<void>
}) {
  const [checked, setChecked] = useState(() => new Set(artifact.prerequisite_ids))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  async function save() {
    setSaving(true)
    setError('')
    try {
      await onSave([...checked])
    } catch (failure) {
      setError(teacherErrorMessage(failure))
      setSaving(false)
    }
  }
  const others = topics.map((topic, t) => ({ topic, t, levels: topic.artifacts.map((level, a) => ({ level, label: stationLabel(t, a) })).filter(({ level }) => level.id !== artifact.id) }))
    .filter(({ levels }) => levels.length)
  return <div className="profe-prerequisites">
    <p>El alumno no podrá entrar en <strong>{artifact.title}</strong> hasta completar los niveles que marques. Pueden ser de cualquier tema.</p>
    {others.length ? <div className="profe-prerequisite-groups">
      {others.map(({ topic, t, levels }) => <fieldset key={topic.id}>
        <legend>Tema {t + 1} · {topic.title}</legend>
        {levels.map(({ level, label }) => <label key={level.id}>
          <input type="checkbox" checked={checked.has(level.id)} onChange={(event) => {
            const next = new Set(checked)
            if (event.target.checked) next.add(level.id)
            else next.delete(level.id)
            setChecked(next)
          }} /> <b>{label}</b> {level.title}
        </label>)}
      </fieldset>)}
    </div> : <p className="profe-empty">No hay otros niveles en la asignatura.</p>}
    <p className="profe-notice" role="alert" hidden={!error}><Lock aria-hidden="true" /> {error}</p>
    <div className="profe-row">
      <button type="button" className="profe-button primary" disabled={saving} onClick={() => void save()}><Check aria-hidden="true" /> Guardar prerrequisitos</button>
      <button type="button" className="profe-button" onClick={onClose}>Cancelar</button>
    </div>
  </div>
}

function NewLevel({ busy, onCreate, onError }: {
  busy: boolean; onCreate: (body: { document: unknown }) => Promise<void>; onError: (message: string) => void
}) {
  const [title, setTitle] = useState('')
  const [origin, setOrigin] = useState('blank:theory')
  const [options, setOptions] = useState<Template[]>([])
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    let alive = true
    loadTemplates().then((found) => { if (alive) setOptions(found) }, () => undefined)
    return () => { alive = false }
  }, [])

  async function create(event: FormEvent) {
    event.preventDefault()
    setLoading(true)
    try {
      let document: Record<string, unknown>
      if (origin.startsWith('blank:')) document = blankDocument(title.trim() || 'Nivel nuevo', origin.slice('blank:'.length) as ArtifactKind)
      else {
        document = await templateDocument(origin)
        if (title.trim()) document.title = title.trim()
      }
      await onCreate({ document })
      setTitle('')
    } catch (error) {
      onError(error instanceof Error && !(error instanceof ApiError) ? error.message : teacherErrorMessage(error))
    } finally {
      setLoading(false)
    }
  }

  return <form className="profe-new-level" onSubmit={(event) => void create(event)}>
    <label>Nivel nuevo<input value={title} maxLength={200} placeholder="Título (opcional con plantilla)" onChange={(event) => setTitle(event.target.value)} /></label>
    <label>Empieza desde<select value={origin} onChange={(event) => setOrigin(event.target.value)}>
      <option value="blank:theory">Vacío · teoría</option>
      <option value="blank:practice">Vacío · práctica</option>
      {options.length > 0 && <optgroup label="Plantillas">
        {options.map(({ archivo, nombre }) => <option key={archivo} value={archivo}>{nombre}</option>)}
      </optgroup>}
    </select></label>
    <button type="submit" className="profe-button" disabled={busy || loading}><Plus aria-hidden="true" /> Crear nivel</button>
  </form>
}
