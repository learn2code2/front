import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { closestCenter, DndContext, DragOverlay, KeyboardSensor, PointerSensor, useDroppable, useSensor, useSensors } from '@dnd-kit/core'
import type { Active, Announcements, DragEndEvent, DragOverEvent, Over } from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowLeft, ArrowRight, BookOpen, Chart, Check, Copy, Link, Lock, Logout, Map as MapIcon, Move, Pencil, Plus, Trash, User as UserIcon } from 'pixelarticons/react'
import { TitleBackdrop } from '../components/TitleBackdrop.tsx'
import { sortedTopics, stationLabel } from '../game/worldRules.ts'
import { logout, me } from '../services/session.ts'
import {
  createArtifact, createSubject, createTopic, deleteArtifact, deleteSubject, deleteTopic, setPrerequisites,
  teacherErrorMessage, updateArtifact, updateSubject, updateTopic,
} from '../services/teacherApi.ts'
import { ApiError, getSubjectById, listSubjects } from '../services/worldApi.ts'
import type { ArtifactKind, ArtifactNode, SubjectSummary, SubjectTree, TopicNode, User } from '../types/db.ts'
import './homePage.css'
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

// Sin sesión de profe no hay menú: se vuelve a la portada, que tiene el login (y lleva aquí al profe) o el home del
// alumno. Al salir, lo mismo.
function TeacherGate({ navigate, children }: { navigate: Navigate; children: (user: User, onLogout: () => void) => ReactNode }) {
  const [user, setUser] = useState<User | null | 'loading' | 'error'>('loading')
  const teacher = typeof user === 'object' && user?.role === 'teacher' ? user : null
  useEffect(() => {
    let alive = true
    me().then((found) => { if (alive) setUser(found) }, () => { if (alive) setUser('error') })
    return () => { alive = false }
  }, [])
  useEffect(() => {
    if (user !== 'loading' && user !== 'error' && !teacher) navigate('/', true)
  }, [user])
  async function leave() {
    await logout().catch(() => undefined)
    navigate('/', true)
  }
  if (teacher) return children(teacher, () => void leave())
  if (user === 'error') return <Notice notice="No se ha podido conectar con el servidor. Recarga la página en un momento." screen />
  return <main className="profe-screen" aria-busy="true" />
}

function Notice({ notice, onClose, screen = false }: { notice: string; onClose?: () => void; screen?: boolean }) {
  if (!notice) return null
  const text = <p className="profe-notice" role="alert"><Lock aria-hidden="true" /> {notice}
    {onClose && <button type="button" onClick={onClose} aria-label="Cerrar el aviso">✕</button>}</p>
  // Sin conexión antes de saber quién eres: el aviso solo, en el marco.
  if (screen) return <ProfeFrame><SheetHead title="Sin conexión" text="El menú del profe necesita el servidor." />
    <div className="profe-sheet-body">{text}</div></ProfeFrame>
  return text
}

// Marco del menú del profe, el de la portada: el archipiélago de fondo, la cabecera flotante (logo, volver, quién ha
// entrado y Salir) y la hoja de cartucho en el centro. A diferencia de la portada, la página sí hace scroll.
function ProfeFrame({ user, onLogout, back, wide = false, busy, children }: {
  user?: User; onLogout?: () => void; back?: boolean; wide?: boolean; busy?: boolean; children: ReactNode
}) {
  return <div className="profe-screen">
    <TitleBackdrop />
    <header className="title-top profe-top">
      <a className="brand title-pill" href="/profe" aria-label="Learn2Code, menú del profe">
        <span className="brand-icon" aria-hidden="true">[2]</span><strong>Learn<span>2</span>Code</strong>
        <span className="profe-top-section">Menú del profe</span></a>
      {user && <div className="title-actions">
        {back && <a className="title-pill" href="/profe"><ArrowLeft aria-hidden="true" /> Mis asignaturas</a>}
        <span className="title-pill profe-who"><UserIcon aria-hidden="true" /> {user.name}</span>
        <button type="button" className="title-pill" onClick={onLogout}><Logout aria-hidden="true" /> Salir</button>
      </div>}
    </header>
    <main className={`profe-page profe-sheet${wide ? ' wide' : ''}`} aria-busy={busy}>{children}</main>
  </div>
}

/** Cabecera en petróleo de la hoja: «MENÚ DEL PROFE», el título y una línea de explicación. */
function SheetHead({ title, text }: { title: string; text: string }) {
  return <div className="profe-sheet-head">
    <span className="profe-eyebrow"><BookOpen aria-hidden="true" /> MENÚ DEL PROFE</span>
    <h1 tabIndex={-1}>{title}</h1>
    <p>{text}</p>
  </div>
}

// /profe: las asignaturas del profe y crear una nueva.
export function TeacherHome({ navigate }: { navigate: Navigate }) {
  return <TeacherGate navigate={navigate}>{(user, onLogout) => <SubjectList user={user} onLogout={onLogout} navigate={navigate} />}</TeacherGate>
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

  return <ProfeFrame user={user} onLogout={onLogout}>
    <SheetHead title="Mis asignaturas"
      text="Organiza cada asignatura en temas y niveles; tus alumnos la recorren en un mapa donde cada tema es una isla." />
    <div className="profe-sheet-body">
      <Notice notice={notice} onClose={() => setNotice('')} />
      <div className="profe-subjects" aria-busy={!subjects}>
        {subjects?.map((subject) => <SubjectCard key={subject.id} subject={subject} />)}
        <form className="profe-subject profe-new" onSubmit={(event) => void create(event)}>
          <span className="profe-subject-code"><Plus aria-hidden="true" /> NUEVA</span>
          <label>Título<input value={title} maxLength={120} required placeholder="Programación 2" onChange={(event) => setTitle(event.target.value)} /></label>
          <label>Descripción<input value={description} maxLength={1000} placeholder="Opcional" onChange={(event) => setDescription(event.target.value)} /></label>
          <button type="submit" className="profe-button primary" disabled={busy || !title.trim()}>Crear asignatura</button>
        </form>
      </div>
      {subjects && !subjects.length && !notice && <p className="profe-empty">Todavía no tienes asignaturas: crea la primera.</p>}
    </div>
  </ProfeFrame>
}

/** Copia el código de clase y lo dice un momento en el propio botón. */
function useCopy(code: string | null) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    if (!code) return
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Sin permiso para el portapapeles: el código se ve y se puede seleccionar a mano.
    }
  }
  return [copied, copy] as const
}

// Toda la tarjeta abre la asignatura (el enlace del título se estira por encima); copiar el código y ver el mapa
// quedan por encima de ese enlace.
function SubjectCard({ subject }: { subject: SubjectSummary }) {
  const [copied, copy] = useCopy(subject.join_code)
  return <article className="profe-subject">
    {subject.join_code && <div className="profe-subject-top">
      <span className="profe-subject-code">{subject.join_code}</span>
      <button type="button" className="profe-copy" onClick={() => void copy()}
        aria-label={copied ? 'Código copiado' : `Copiar el código ${subject.join_code}`}>
        {copied ? <><Check aria-hidden="true" /> ¡Copiado!</> : <><Copy aria-hidden="true" /> Copiar</>}
      </button>
    </div>}
    <a className="profe-subject-open" href={`/profe/${subject.id}`}><strong>{subject.title}</strong></a>
    {subject.description && <small>{subject.description}</small>}
    <span className="profe-subject-stats">{subject.topic_count} {subject.topic_count === 1 ? 'tema' : 'temas'} · {subject.artifact_count} {subject.artifact_count === 1 ? 'nivel' : 'niveles'}</span>
    <div className="profe-subject-actions">
      <a className="profe-button" href={`/w/${subject.id}`}><MapIcon aria-hidden="true" /> Ver mapa</a>
      <span className="profe-subject-go" aria-hidden="true">Abrir <ArrowRight /></span>
    </div>
  </article>
}

// /profe/:subjectId: una asignatura concreta.
export function TeacherSubject({ subjectId, navigate }: { subjectId: string; navigate: Navigate }) {
  return <TeacherGate navigate={navigate}>{(user, onLogout) => <SubjectEditor user={user} onLogout={onLogout} subjectId={subjectId} navigate={navigate} />}</TeacherGate>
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

// Reordenar arrastrando (dnd-kit): los temas se ordenan entre sí y los niveles dentro de su tema o hacia otro.
// Un solo DndContext para todo; mientras se arrastra un tipo, las filas del otro no son destino. Cada fila se
// coge por su asa (también con teclado: espacio, flechas y espacio). Un tema vacío ofrece su hueco como destino.
type DragKind = 'topic' | 'level'
type DragData = { kind: DragKind; title: string }
const emptySlot = (topicId: string) => `vacia:${topicId}`
const dragKind = (item: Active | Over) => (item.data.current as DragData | undefined)?.kind

/** Tema y sitio (desde 0) de un nivel. */
function findLevel(topics: TopicNode[], id: string) {
  for (const [topicIndex, topic] of topics.entries()) {
    const index = topic.artifacts.findIndex((artifact) => artifact.id === id)
    if (index >= 0) return { topicIndex, index }
  }
  return null
}

// Al pasar un nivel por encima de otro tema se cambia ya de lista, para que se vea dónde caerá; dentro de su
// propio tema basta con el desplazamiento que pinta dnd-kit.
function moveAcross(topics: TopicNode[], activeId: string, over: Over, below: boolean) {
  const from = findLevel(topics, activeId)
  const overLevel = findLevel(topics, String(over.id))
  const to = overLevel ? { topicIndex: overLevel.topicIndex, index: overLevel.index + (below ? 1 : 0) }
    : { topicIndex: topics.findIndex((topic) => emptySlot(topic.id) === over.id), index: 0 }
  if (!from || to.topicIndex < 0 || to.topicIndex === from.topicIndex) return topics
  const artifact = topics[from.topicIndex].artifacts[from.index]
  return topics.map((topic, t) => t === from.topicIndex ? { ...topic, artifacts: topic.artifacts.filter(({ id }) => id !== activeId) }
    : t === to.topicIndex ? { ...topic, artifacts: topic.artifacts.toSpliced(to.index, 0, artifact) } : topic)
}

const dragInstructions = {
  draggable: 'Para mover un tema o un nivel, pulsa espacio o intro sobre su asa. Después usa las flechas arriba y abajo '
    + 'para llevarlo a su nuevo sitio, espacio o intro para soltarlo y escape para cancelar.',
}

function SubjectEditor({ user, onLogout, subjectId, navigate }: { user: User; onLogout: () => void; subjectId: string; navigate: Navigate }) {
  const [tree, setTree] = useState<SubjectTree | null | 'loading' | 'forbidden'>('loading')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  // Orden provisional mientras se arrastra y hasta que el back confirma; null: el del árbol.
  const [draft, setDraft] = useState<TopicNode[] | null>(null)
  const [dragging, setDragging] = useState<Active | null>(null)
  const alive = useRef(true)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  async function reload() {
    try {
      const found = await getSubjectById(subjectId)
      if (!alive.current) return
      setTree(found)
      setDraft(null)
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

  if (tree === 'loading') return <ProfeFrame user={user} onLogout={onLogout} back wide busy>
    <div className="profe-sheet-body">{notice && <Notice notice={notice} onClose={() => setNotice('')} />}</div>
  </ProfeFrame>
  if (!tree || tree === 'forbidden') return <ProfeFrame user={user} onLogout={onLogout} back>
    <SheetHead title={tree ? 'Esta asignatura es de otro profe' : 'Asignatura no encontrada'}
      text={tree ? 'Solo su profe puede editarla.' : 'Puede que la hayas borrado.'} />
    <div className="profe-sheet-body">
      {notice && <Notice notice={notice} onClose={() => setNotice('')} />}
      <a className="profe-button" href="/profe"><ArrowLeft aria-hidden="true" /> Mis asignaturas</a>
    </div>
  </ProfeFrame>

  const saved = sortedTopics(tree)
  const topics = draft ?? saved
  const levelCount = topics.reduce((count, { artifacts }) => count + artifacts.length, 0)
  const draggingKind = dragging ? dragKind(dragging) : undefined

  // Optimista: la lista ya está en su sitio nuevo; si el back no lo acepta, vuelve el orden guardado.
  function persist(next: TopicNode[], action: () => Promise<unknown>) {
    setDraft(next)
    void run(() => action().catch((error: unknown) => {
      setDraft(null)
      throw error
    }))
  }

  function dragOver({ active, over }: DragOverEvent) {
    if (!over || dragKind(active) !== 'level') return
    const translated = active.rect.current.translated
    const below = Boolean(translated && translated.top + translated.height / 2 > over.rect.top + over.rect.height / 2)
    setDraft((current) => current && moveAcross(current, String(active.id), over, below))
  }

  function dragEnd({ active, over }: DragEndEvent) {
    setDragging(null)
    const id = String(active.id)
    if (!over) return setDraft(null)
    if (dragKind(active) === 'topic') {
      const from = topics.findIndex((topic) => topic.id === id)
      const to = topics.findIndex((topic) => topic.id === over.id)
      if (from === to || to < 0) return setDraft(null)
      return persist(arrayMove(topics, from, to), () => updateTopic(id, { position: to + 1 }))
    }
    const found = findLevel(topics, id)
    const before = findLevel(saved, id)
    if (!found || !before) return setDraft(null)
    const overLevel = findLevel(topics, String(over.id))
    const index = overLevel?.topicIndex === found.topicIndex ? overLevel.index : found.index
    const topic = topics[found.topicIndex]
    const next = topics.map((other, t) => t === found.topicIndex ? { ...other, artifacts: arrayMove(other.artifacts, found.index, index) } : other)
    const sameTopic = topic.id === saved[before.topicIndex].id
    if (sameTopic && index === before.index) return setDraft(null)
    persist(next, () => updateArtifact(id, sameTopic ? { position: index + 1 } : { topic_id: topic.id, position: index + 1 }))
  }

  // Anuncios para lector de pantalla: qué se lleva y dónde quedaría.
  function what(active: Active) {
    const data = active.data.current as DragData | undefined
    return `${data?.kind === 'topic' ? 'el tema' : 'el nivel'} «${data?.title ?? ''}»`
  }
  function where(over: Over) {
    const emptyTopic = topics.findIndex((topic) => emptySlot(topic.id) === over.id)
    if (emptyTopic >= 0) return `en el tema ${emptyTopic + 1}, que no tiene niveles`
    const topicIndex = topics.findIndex((topic) => topic.id === over.id)
    if (topicIndex >= 0) return `en el lugar ${topicIndex + 1} de ${topics.length}`
    const level = findLevel(topics, String(over.id))
    return level ? `en el nivel ${level.index + 1} del tema ${level.topicIndex + 1}` : 'fuera de la lista'
  }
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Has cogido ${what(active)}.`,
    onDragOver: ({ active, over }) => over ? `Llevas ${what(active)} ${where(over)}.` : `Llevas ${what(active)} fuera de la lista.`,
    onDragEnd: ({ active, over }) => over ? `Has soltado ${what(active)} ${where(over)}.` : `Has soltado ${what(active)} fuera de la lista: se queda donde estaba.`,
    onDragCancel: ({ active }) => `Cancelado: ${what(active)} se queda donde estaba.`,
  }

  const draggedTopic = draggingKind === 'topic' ? topics.findIndex(({ id }) => id === dragging?.id) : -1
  const draggedLevel = draggingKind === 'level' && dragging ? findLevel(topics, String(dragging.id)) : null
  return <ProfeFrame user={user} onLogout={onLogout} back wide busy={busy}><div className="profe-sheet-body">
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
      <DndContext sensors={sensors} collisionDetection={closestCenter} accessibility={{ announcements, screenReaderInstructions: dragInstructions }}
        onDragStart={({ active }) => { setDragging(active); setDraft(saved) }} onDragOver={dragOver} onDragEnd={dragEnd}
        onDragCancel={() => { setDragging(null); setDraft(null) }}>
        <SortableContext items={topics.map(({ id }) => id)} strategy={verticalListSortingStrategy}>
          {topics.map((topic, index) => <TopicCard key={topic.id} topic={topic} index={index} topics={topics} busy={busy} run={run}
            subjectId={tree.id} onError={setNotice} draggingKind={draggingKind} />)}
        </SortableContext>
        {/* La copia que sigue al puntero va en <body>: dentro de la página la descolocaría el transform de algún padre. */}
        {createPortal(<DragOverlay>
          {draggedTopic >= 0 && <div className="profe-topic profe-drag-overlay" style={{ height: 'auto' }}>
            <header className="profe-topic-head">
              <span className="profe-grip"><Move aria-hidden="true" /></span>
              <span className="profe-island-number">TEMA {String(draggedTopic + 1).padStart(2, '0')}</span>
              <div className="profe-topic-title"><h3>{topics[draggedTopic].title}</h3>
                <p>{topics[draggedTopic].artifacts.length} {topics[draggedTopic].artifacts.length === 1 ? 'nivel' : 'niveles'}</p></div>
            </header>
          </div>}
          {draggedLevel && <div className="profe-level profe-drag-overlay" style={{ height: 'auto' }}>
            <div className="profe-level-row">
              <span className="profe-grip"><Move aria-hidden="true" /></span>
              <span className="profe-level-label">{stationLabel(draggedLevel.topicIndex, draggedLevel.index)}</span>
              <div className="profe-level-title"><strong>{topics[draggedLevel.topicIndex].artifacts[draggedLevel.index].title}</strong></div>
            </div>
          </div>}
        </DragOverlay>, document.body)}
      </DndContext>
      {!topics.length && <p className="profe-empty">Esta asignatura todavía no tiene temas: crea el primero para empezar.</p>}
      <NewTopic busy={busy} onCreate={(title, description) => void run(() => createTopic(tree.id, title, description))} />
    </section>
  </div></ProfeFrame>
}

function SubjectHeader({ tree, topicCount, levelCount, busy, onSave, onDelete }: {
  tree: SubjectTree; topicCount: number; levelCount: number; busy: boolean
  onSave: (changes: { title: string; description: string }) => void; onDelete: () => void
}) {
  const [title, setTitle] = useState(tree.title)
  const [description, setDescription] = useState(tree.description)
  const [copied, copy] = useCopy(tree.join_code)
  useEffect(() => {
    setTitle(tree.title)
    setDescription(tree.description)
  }, [tree.title, tree.description])
  const changed = title.trim() !== tree.title || description.trim() !== tree.description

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

/** Asa para coger la fila: con el ratón se arrastra y con el teclado se coge con espacio o intro. */
function Grip({ label, sortable }: { label: string; sortable: ReturnType<typeof useSortable> }) {
  return <button type="button" className="profe-grip" ref={sortable.setActivatorNodeRef} title={label} aria-label={label}
    {...sortable.attributes} {...sortable.listeners}><Move aria-hidden="true" /></button>
}

const sortableStyle = ({ transform, transition }: ReturnType<typeof useSortable>) => ({ transform: CSS.Translate.toString(transform), transition })

// Hueco de un tema sin niveles: también es destino al arrastrar un nivel.
function EmptyLevels({ topicId, draggingKind }: { topicId: string; draggingKind?: DragKind }) {
  const { setNodeRef, isOver } = useDroppable({ id: emptySlot(topicId), disabled: draggingKind !== 'level' })
  return <li ref={setNodeRef} className={`profe-empty${draggingKind === 'level' ? ' profe-drop' : ''}${isOver ? ' over' : ''}`}>
    {draggingKind === 'level' ? 'Suelta aquí para llevar el nivel a este tema.' : 'Este tema todavía no tiene niveles.'}</li>
}

function TopicCard({ topic, index, topics, busy, run, subjectId, onError, draggingKind }: {
  topic: TopicNode; index: number; topics: TopicNode[]; busy: boolean; run: (action: () => Promise<unknown>) => Promise<void>
  subjectId: string; onError: (message: string) => void; draggingKind?: DragKind
}) {
  const sortable = useSortable({
    id: topic.id, data: { kind: 'topic', title: topic.title } satisfies DragData,
    disabled: { draggable: busy, droppable: draggingKind === 'level' }, attributes: { roleDescription: 'tema que se puede mover' },
  })
  const number = String(index + 1).padStart(2, '0')
  return <article ref={sortable.setNodeRef} style={sortableStyle(sortable)} className={`profe-topic${sortable.isDragging ? ' dragging' : ''}`}
    aria-labelledby={`topic-${topic.id}`}>
    <header className="profe-topic-head">
      <Grip label={`Mover el tema «${topic.title}»`} sortable={sortable} />
      <span className="profe-island-number">TEMA {number}</span>
      <div className="profe-topic-title">
        <h3 id={`topic-${topic.id}`}>{topic.title}</h3>
        {topic.description && <p>{topic.description}</p>}
      </div>
      <div className="profe-actions">
        <Rename value={topic.title} label="Renombrar el tema" disabled={busy} onSave={(title) => void run(() => updateTopic(topic.id, { title }))} />
        <ConfirmDelete label="Borrar el tema" disabled={busy}
          question={topic.artifacts.length ? `¿Borrar el tema y sus ${topic.artifacts.length} ${topic.artifacts.length === 1 ? 'nivel' : 'niveles'}?` : '¿Borrar el tema?'}
          onConfirm={() => void run(() => deleteTopic(topic.id))} />
      </div>
    </header>
    <SortableContext id={topic.id} items={topic.artifacts.map(({ id }) => id)} strategy={verticalListSortingStrategy}>
      <ol className="profe-levels">
        {topic.artifacts.map((artifact, artifactIndex) => <LevelRow key={artifact.id} artifact={artifact} label={stationLabel(index, artifactIndex)}
          topic={topic} topics={topics} busy={busy} run={run} subjectId={subjectId} draggingKind={draggingKind} />)}
        {!topic.artifacts.length && <EmptyLevels topicId={topic.id} draggingKind={draggingKind} />}
      </ol>
    </SortableContext>
    <NewLevel busy={busy} onError={onError} onCreate={(body) => run(() => createArtifact(topic.id, body))} />
  </article>
}

function LevelRow({ artifact, label, topic, topics, busy, run, subjectId, draggingKind }: {
  artifact: ArtifactNode; label: string; topic: TopicNode; topics: TopicNode[]; busy: boolean
  run: (action: () => Promise<unknown>) => Promise<void>; subjectId: string; draggingKind?: DragKind
}) {
  const sortable = useSortable({
    id: artifact.id, data: { kind: 'level', title: artifact.title } satisfies DragData,
    disabled: { draggable: busy, droppable: draggingKind === 'topic' }, attributes: { roleDescription: 'nivel que se puede mover' },
  })
  const [editingPrerequisites, setEditingPrerequisites] = useState(false)
  const labels = new Map(topics.flatMap((other, t) => other.artifacts.map((level, a) => [level.id, { label: stationLabel(t, a), title: level.title }])))
  return <li ref={sortable.setNodeRef} style={sortableStyle(sortable)} className={`profe-level${sortable.isDragging ? ' dragging' : ''}`}>
    <div className="profe-level-row">
      <Grip label={`Mover el nivel «${artifact.title}»`} sortable={sortable} />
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
