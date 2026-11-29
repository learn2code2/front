import { StrictMode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, Key } from 'pixelarticons/react'
import '@fontsource/silkscreen/latin-400.css'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import '@fontsource-variable/space-grotesk'
import { AvatarEditor } from './components/AvatarEditor.tsx'
import { TitleBackdrop } from './components/TitleBackdrop.tsx'
import type { ScreenPoint } from './components/OverworldCanvas.tsx'
import { defaultAvatar } from './game/avatar.ts'
import type { Avatar } from './game/avatar.ts'
import { artifactLock, worldStations } from './game/worldRules.ts'
import type { ArtifactDetail, Role, SubjectTree } from './types/db.ts'
import { ArtifactRoom } from './pages/ArtifactRoom.tsx'
import { TeacherChat } from './components/TeacherChat.tsx'
import type { RoomArtifact } from './pages/ArtifactRoom.tsx'
import { EditorPage } from './pages/EditorPage.tsx'
import { HomePage } from './pages/HomePage.tsx'
import { DynamicMap } from './pages/DynamicMap.tsx'
import { TeacherHome, TeacherSubject } from './pages/TeacherPage.tsx'
import { storeAvatar, storedAvatar } from './services/avatarStore.ts'
import { afterLogin, me, onSessionChange } from './services/session.ts'
import { ApiError, completeArtifact, getArtifact, getSubjectById, playErrorMessage, saveProgress, sendEvents, USE_MOCKS } from './services/worldApi.ts'
import type { PlayerEvent } from './services/worldApi.ts'
import './style.css'

type Enter = (href: string, point: ScreenPoint | null) => void
type Iris = { href: string; point: ScreenPoint; opening: boolean }

// Avisos (página no encontrada, nivel bloqueado, sin conexión…) en el marco de la portada: el archipiélago de fondo y
// una tarjeta de cartucho con la salida.
function Message({ title, text, href = '/', action = 'Volver al mapa' }: { title: string; text: string; href?: string; action?: string }) {
  return <main className="title-screen">
    <TitleBackdrop />
    <header className="title-top">
      <a className="brand title-pill" href="/" aria-label="Learn2Code, inicio">
        <span className="brand-icon" aria-hidden="true">[2]</span><strong>Learn<span>2</span>Code</strong></a>
    </header>
    <section className="join-cartridge title-card" aria-labelledby="message-title">
      <div className="join-label">
        <span className="join-eyebrow"><Key aria-hidden="true" /> LEARN2CODE</span>
        <h1 id="message-title" tabIndex={-1}>{title}</h1>
        <p>{text}</p>
      </div>
      <div className="title-access"><a className="join-submit" href={href}><ArrowLeft aria-hidden="true" /> {action}</a></div>
    </section>
  </main>
}

// Sala de un puesto: pide el document (GET /artifacts/{id}; si al alumno le falta un prerrequisito, 403
// artifact_locked: SubjectWorld ya lo frena antes con el motivo, esto es por si el mapa estaba viejo), lo da por empezado al entrar, guarda por dónde va el alumno cada vez
// que el player cambia de paso y lo completa al acabar. Al volver, el mapa se pide otra vez con lo completado.
function SubjectRoom({ subjectId, artifactId, topicTitle, label, avatarControl, mapLink }: {
  subjectId: string; artifactId: string; topicTitle: string; label: string
  avatarControl: ReactNode; mapLink: string
}) {
  const [loaded, setLoaded] = useState<ArtifactDetail | { error: unknown } | null>(null)
  const [notice, setNotice] = useState('')
  const timer = useRef<number>(undefined)
  const pendingEvents = useRef<PlayerEvent[]>([])
  const eventsTimer = useRef<number>(undefined)
  const flushEvents = useCallback(() => {
    const batch = pendingEvents.current.splice(0, 50)
    if (batch.length) void sendEvents(artifactId, batch).catch(() => undefined)
    if (pendingEvents.current.length) flushEvents()
  }, [artifactId])
  useEffect(() => {
    window.addEventListener('pagehide', flushEvents)
    return () => { window.removeEventListener('pagehide', flushEvents); window.clearTimeout(eventsTimer.current); flushEvents() }
  }, [flushEvents])
  // Una sola vez aunque StrictMode monte el efecto dos veces: dos PUT a la vez chocan en el back.
  const started = useRef(false)
  useEffect(() => {
    let alive = true
    getArtifact(subjectId, artifactId).then((artifact) => {
      if (!alive) return
      setLoaded(artifact)
      if (!started.current) {
        started.current = true
        saveProgress(subjectId, artifactId, artifact.progress?.state ?? null).catch((error: unknown) => setNotice(playErrorMessage(error)))
      }
    }, (error: unknown) => { if (alive) setLoaded({ error }) })
    return () => {
      alive = false
      window.clearTimeout(timer.current)
    }
  }, [subjectId, artifactId])
  if (!loaded) return <main className="room-console" aria-busy="true" />
  if ('error' in loaded) {
    const { error } = loaded
    if (error instanceof ApiError && error.code === 'artifact_locked') return <Message title="Nivel bloqueado" text={playErrorMessage(error)} href={mapLink} />
    return <Message title="No se ha podido abrir el nivel" text={playErrorMessage(error)} href={mapLink} />
  }
  // Los eventos del player se juntan y se envían cada poco (y al salir de la sala).
  function event(playerEvent: PlayerEvent) {
    pendingEvents.current.push(playerEvent)
    window.clearTimeout(eventsTimer.current)
    eventsTimer.current = window.setTimeout(flushEvents, 1500)
  }
  function step(state: { screen: string; step: string | null }) {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void saveProgress(subjectId, artifactId, state).catch(() => undefined), 600)
  }
  async function complete() {
    window.clearTimeout(timer.current)
    try {
      await completeArtifact(subjectId, artifactId)
    } catch (error) {
      throw new Error(playErrorMessage(error))
    }
  }
  const artifact: RoomArtifact = { id: loaded.id, title: loaded.title, topic: topicTitle, kind: loaded.kind, document: loaded.document }
  return <ArtifactRoom label={label} artifact={artifact} avatarControl={avatarControl} mapLink={mapLink}
    onComplete={complete} onStep={step} onEvent={event} notice={notice} />
}

// Archipiélago de una asignatura (/w/:subjectId): sus topics son las islas y sus artifacts, los puestos.
// Se pide cada vez que se monta, así que al volver de una sala ya trae lo completado.
// El profe dueño (el único que recibe join_code en el árbol) lo ve sin bloqueos, para revisarlo.
function SubjectWorld({ subjectId, artifactId, avatar, avatarControl, enter, busy }: {
  subjectId: string; artifactId?: string; avatar: Avatar; avatarControl: ReactNode; enter: Enter; busy: boolean
}) {
  const [loaded, setLoaded] = useState<{ tree: SubjectTree | null } | { error: unknown } | null>(null)
  useEffect(() => {
    let alive = true
    getSubjectById(subjectId)
      .then((tree) => { if (alive) setLoaded({ tree }) })
      .catch((error: unknown) => { if (alive) setLoaded({ error }) })
    return () => { alive = false }
  }, [subjectId])
  const mapLink = `/w/${subjectId}`
  if (!loaded) return <main className="room-console" aria-busy="true" />
  if ('error' in loaded) {
    const { error } = loaded
    if (error instanceof ApiError && error.status === 401) return <Message title="Inicia sesión" text="Entra con tu cuenta para ver esta asignatura." action="Ir a la portada" />
    if (error instanceof ApiError && error.status === 403) return <Message title="No estás en esta asignatura" text="Entra con el código que te ha dado tu profe." action="Ir a la portada" />
    return <Message title="Sin conexión" text="No se ha podido cargar la asignatura. Inténtalo de nuevo en un momento." href={mapLink} />
  }
  const { tree } = loaded
  if (!tree) return <Message title="No encontramos esa asignatura" text="Revisa el código de clase que te ha dado tu profe." action="Ir a la portada" />
  const preview = !USE_MOCKS && tree.join_code !== null
  if (!artifactId) return <DynamicMap tree={tree} avatar={avatar} avatarControl={avatarControl} onEnter={enter} busy={busy}
    preview={preview} backLink={preview ? <a className="cartridge-back" href={`/profe/${tree.id}`}>← Menú del profe</a>
      : <a className="cartridge-back" href="/">← Mis asignaturas</a>} />
  const station = worldStations(tree).find(({ artifact }) => artifact.id === artifactId)
  const back = `${mapLink}?puesto=${encodeURIComponent(artifactId)}`
  if (!station) return <Message title="Nivel no encontrado" text="Elige un nivel del mapa de la asignatura." href={mapLink} />
  const lock = preview ? null : artifactLock(tree, artifactId)
  if (lock) return <Message title="Nivel bloqueado" text={lock} href={back} />
  return <SubjectRoom key={artifactId} subjectId={subjectId} artifactId={artifactId} topicTitle={station.topic.title} label={station.label}
    avatarControl={avatarControl} mapLink={back} />
}

function App() {
  const [avatar, setAvatar] = useState(storedAvatar)
  const [route, setRoute] = useState(() => location.pathname + location.search)
  const [iris, setIris] = useState<Iris | null>(null)
  const frame = useRef<HTMLDivElement>(null)
  const busy = useRef(false)
  const focusView = useRef(false)
  const pathname = route.split('?')[0]
  const home = pathname === '/'
  const editing = /^\/editor\/?$/.test(pathname)
  // /join y /join/:código se quedan por los enlaces que ya ha repartido el profe: /join es la portada y
  // /join/:código es la portada entrando con ese código.
  const joining = /^\/join(?:\/([^/?#]{1,64}))?\/?$/.exec(pathname)
  const joinAlias = Boolean(joining && !joining[1])
  const teaching = /^\/profe(?:\/(sub_[a-z0-9_]{1,64}))?\/?$/.exec(pathname)
  const subject = /^\/w\/(sub_[a-z0-9_]{1,64})(?:\/(art_[a-z0-9_]{1,64}))?\/?$/.exec(pathname)
  // Al volver de Auth0 el back lleva a /role (usuario nuevo) o a /home: se sigue donde se pidió el login.
  const returning = /^\/(?:role|home)\/?$/.test(pathname)
  // El Explorador (el control del personaje) es solo del alumno: al profe no se le enseña nunca y en el mapa
  // se mueve con el personaje por defecto. Mientras no se sabe el rol (undefined) tampoco se pinta.
  const [role, setRole] = useState<Role | null | undefined>(USE_MOCKS ? null : undefined)
  const teacher = role === 'teacher'
  const avatarControl = role === undefined || teacher ? null
    : <AvatarEditor avatar={avatar} onChange={(value) => { storeAvatar(value); setAvatar(value) }} />
  const shownAvatar = teacher ? defaultAvatar : avatar
  // Cada pantalla lleva su propia cabecera (la flotante sobre el archipiélago, o la barra del editor): no hay barra del sitio.
  function navigate(href: string, replace = false) {
    if (replace) history.replaceState(null, '', href)
    else history.pushState(null, '', href)
    focusView.current = true
    setRoute(href)
    window.scrollTo(0, 0)
  }

  function enter(href: string, point: ScreenPoint | null) {
    if (busy.current) return
    if (!point || matchMedia('(prefers-reduced-motion: reduce)').matches || !frame.current?.animate) {
      navigate(href)
      return
    }
    busy.current = true
    setIris({ href, point, opening: false })
  }

  useEffect(() => {
    if (returning) navigate(afterLogin(), true)
  }, [returning])

  useEffect(() => {
    if (USE_MOCKS) return
    let alive = true
    const load = () => void me().then((user) => { if (alive) setRole(user?.role ?? null) }, () => { if (alive) setRole(null) })
    load()
    const stop = onSessionChange(load)
    return () => {
      alive = false
      stop()
    }
  }, [])

  useEffect(() => {
    if (joinAlias) navigate('/', true)
  }, [joinAlias])

  useEffect(() => {
    function onHistory() {
      busy.current = false
      focusView.current = true
      setIris(null)
      setRoute(location.pathname + location.search)
    }
    window.addEventListener('popstate', onHistory)
    return () => window.removeEventListener('popstate', onHistory)
  }, [])

  useLayoutEffect(() => {
    if (!iris || !frame.current) return
    const { left, top } = iris.point
    const radius = Math.ceil(Math.hypot(Math.max(left, innerWidth - left), Math.max(top, innerHeight - top))) + 3
    const circle = (size: number) => `circle(${size}px at ${left}px ${top}px)`
    const animation = frame.current.animate(
      [{ clipPath: circle(iris.opening ? 0 : radius) }, { clipPath: circle(iris.opening ? radius : 0) }],
      { duration: iris.opening ? 210 : 250, easing: iris.opening ? 'ease-out' : 'ease-in', fill: 'both' },
    )
    animation.onfinish = () => {
      if (iris.opening) {
        busy.current = false
        setIris(null)
      } else {
        navigate(iris.href)
        setIris({ ...iris, opening: true })
      }
    }
    // Si el navegador guarda esta vista en el historial, la entrada pendiente no debe reanudarse al volver.
    const abandon = () => {
      busy.current = false
      setIris(null)
    }
    window.addEventListener('pagehide', abandon)
    return () => {
      animation.onfinish = null
      animation.cancel()
      window.removeEventListener('pagehide', abandon)
    }
  }, [iris])

  useLayoutEffect(() => {
    if (iris || !focusView.current) return
    focusView.current = false
    frame.current?.querySelector<HTMLElement>('.cartridge-scene, main h1[tabindex]')?.focus({ preventScroll: true })
  }, [iris, route])

  let joinCode = joining?.[1]
  try {
    joinCode = joinCode && decodeURIComponent(joinCode)
  } catch {
    // Un % suelto en la URL: se deja tal cual y saldrá como código inválido.
  }
  const page = home || joinCode
    // Desde /join/:joinCode se reemplaza la entrada: volver atrás no debe intentar entrar otra vez.
    ? <HomePage key={route} initialCode={joinCode} avatar={shownAvatar} avatarControl={avatarControl} onJoined={(subjectId) => navigate(`/w/${subjectId}`, Boolean(joinCode))}
      onTeacher={() => navigate('/profe', true)} onCode={(code) => navigate(`/join/${encodeURIComponent(code)}`, true)} />
    : teaching ? teaching[1] ? <TeacherSubject key={route} subjectId={teaching[1]} navigate={navigate} /> : <TeacherHome key={route} navigate={navigate} />
    : editing ? <EditorPage search={route.slice(pathname.length)} />
    : returning || joinAlias ? <main className="title-screen" aria-busy="true" />
    : <Message title="Página no encontrada" text="Esta página no existe. Vuelve a la portada para seguir aprendiendo." action="Ir a la portada" />
  return <div className="game-shell" data-iris={iris ? iris.opening ? 'opening' : 'closing' : undefined}>
    <div className="game-frame" ref={frame} inert={Boolean(iris)}>
    {subject ? <SubjectWorld key={route} subjectId={subject[1]} artifactId={subject[2]} avatar={shownAvatar}
      avatarControl={avatarControl} enter={enter} busy={Boolean(iris)} /> : page}
    </div>
    {subject && !iris && <TeacherChat key={subject[1]} subjectId={subject[1]} artifactId={subject[2]} />}
  </div>
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
