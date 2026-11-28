import { StrictMode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, Key, Map, Pencil } from 'pixelarticons/react'
import '@fontsource/silkscreen/latin-400.css'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import '@fontsource-variable/space-grotesk'
import { AvatarEditor } from './components/AvatarEditor.tsx'
import type { ScreenPoint } from './components/OverworldCanvas.tsx'
import type { Avatar } from './game/avatar.ts'
import { DEMO_ID, roomLock } from './game/worlds.ts'
import { artifactLock, worldStations } from './game/worldRules.ts'
import type { DbProgress, SubjectTree } from './types/db.ts'
import type { Room, World } from './types/world.ts'
import { ArtifactRoom } from './pages/ArtifactRoom.tsx'
import { EditorPage } from './pages/EditorPage.tsx'
import { JoinPage } from './pages/JoinPage.tsx'
import { OverworldMap } from './pages/OverworldMap.tsx'
import { RoomView } from './pages/RoomView.tsx'
import { WorldStations } from './pages/WorldStations.tsx'
import { api } from './services/api.ts'
import { artifactForRoom, publishWorld } from './services/aula.ts'
import type { StationArtifact } from './services/aula.ts'
import { completeArtifact, getProgress, getSubjectById } from './services/worldApi.ts'
import './style.css'

const demoLink = `/play/${DEMO_ID}`
publishWorld()
type Enter = (href: string, point: ScreenPoint | null) => void
type Iris = { href: string; point: ScreenPoint; opening: boolean }

function Message({ title, text, href = demoLink }: { title: string; text: string; href?: string }) {
  return <main className="page empty-page"><h1>{title}</h1><p>{text}</p><a className="button primary" href={href}><ArrowLeft aria-hidden="true" /> Volver al mapa</a></main>
}

function Play({ worldId, roomId, avatar, avatarControl, enter, busy }: {
  worldId: string; roomId?: string; avatar: Avatar; avatarControl: ReactNode; enter: Enter; busy: boolean
}) {
  const world = api.getWorld(worldId)
  const [completed, setCompleted] = useState(() => api.progress(worldId))
  if (!world) return <Message title="Mundo no encontrado" text="Abre el mundo de ejemplo para empezar a jugar." />
  if (!roomId) return <OverworldMap world={world} completed={completed} avatar={avatar} avatarControl={avatarControl}
    onEnter={enter} busy={busy} />
  const mapLink = `/play/${worldId}`
  const room = world.islands.flatMap(({ rooms }) => rooms).find(({ id }) => id === roomId)
  if (!room) return <Message title="Sala no encontrada" text="Elige una sala que aparezca en el mapa." href={mapLink} />
  const lock = roomLock(world, roomId, completed)
  if (lock) return <Message title="Sala bloqueada" text={lock} href={mapLink} />
  return <Station world={world} room={room} avatar={avatar} avatarControl={avatarControl} mapLink={`${mapLink}?puesto=${room.id}`}
    frozen={busy} onComplete={() => setCompleted(api.complete(world, room.id))} />
}

// Una estación muestra el artifact que el profe le ha asignado en el editor; si no tiene, el minijuego original.
function Station({ world, room, avatar, avatarControl, mapLink, frozen, onComplete }: {
  world: World; room: Room; avatar: Avatar; avatarControl: ReactNode; mapLink: string; frozen: boolean; onComplete: () => void
}) {
  const [loaded, setLoaded] = useState<{ roomId: string; artifact: StationArtifact | null } | null>(null)
  const [minigame, setMinigame] = useState(false)
  useEffect(() => {
    let alive = true
    void artifactForRoom(room.id).then((artifact) => { if (alive) setLoaded({ roomId: room.id, artifact }) })
    return () => { alive = false }
  }, [world.id, room.id])
  if (loaded?.roomId !== room.id) return <main className="room-console" aria-busy="true" />
  if (loaded.artifact && !minigame) return <ArtifactRoom room={room} artifact={loaded.artifact} avatarControl={avatarControl}
    mapLink={mapLink} onComplete={onComplete} onMinigame={() => setMinigame(true)} />
  return <RoomView room={room} avatar={avatar} avatarControl={avatarControl} mapLink={mapLink} frozen={frozen} onComplete={onComplete} />
}

// Árboles de asignatura ya pedidos en esta pestaña: entrar en una sala o volver al mapa no los repite.
// El progreso sí se pide cada vez, para que el mapa refleje lo completado en la sala.
const trees: Record<string, Promise<SubjectTree | null>> = {}
function subjectTree(id: string) {
  const found = trees[id] ??= getSubjectById(id)
  found.catch(() => delete trees[id])
  return found
}

// Mundo de una asignatura de la base de datos (/w/:subjectId), entrando por su join_code.
function SubjectWorld({ subjectId, artifactId, avatar, avatarControl, enter, busy }: {
  subjectId: string; artifactId?: string; avatar: Avatar; avatarControl: ReactNode; enter: Enter; busy: boolean
}) {
  const [loaded, setLoaded] = useState<{ tree: SubjectTree | null; progress: DbProgress[] } | 'error' | null>(null)
  useEffect(() => {
    let alive = true
    Promise.all([subjectTree(subjectId), getProgress(subjectId)])
      .then(([tree, progress]) => { if (alive) setLoaded({ tree, progress }) })
      .catch(() => { if (alive) setLoaded('error') })
    return () => { alive = false }
  }, [subjectId])
  const mapLink = `/w/${subjectId}`
  if (!loaded) return <main className="room-console" aria-busy="true" />
  if (loaded === 'error') return <Message title="Sin conexión" text="No se ha podido cargar el archipiélago. Inténtalo de nuevo en un momento." href={mapLink} />
  const { tree, progress } = loaded
  if (!tree) return <Message title="Archipiélago no encontrado" text="Vuelve a escribir el código que te ha dado tu profe." href="/join" />
  // TODO(B): sustituir por <DynamicMap tree progress avatar avatarControl onEnter busy />
  if (!artifactId) return <WorldStations tree={tree} progress={progress} avatar={avatar} avatarControl={avatarControl} onEnter={enter} busy={busy} />
  const station = worldStations(tree, progress).find(({ artifact }) => artifact.id === artifactId)
  if (!station) return <Message title="Puesto no encontrado" text="Elige un puesto que aparezca en el mapa." href={mapLink} />
  const lock = artifactLock(tree, artifactId, progress)
  if (lock) return <Message title="Puesto bloqueado" text={lock} href={mapLink} />
  const { artifact, topic, label } = station
  // ArtifactRoom solo lee id, name y kind de la sala; el resto es del minijuego del mundo viejo.
  const room: Room = { id: label, name: artifact.title, kind: artifact.kind, objective: '', values: [], concept: 'sum', code: '', prediction: null, puzzles: [] }
  return <ArtifactRoom room={room} artifact={{ id: artifact.id, title: artifact.title, topic: topic.title, document: artifact.document }}
    avatarControl={avatarControl} mapLink={mapLink} onComplete={() => void completeArtifact(subjectId, artifactId)} />
}

function App() {
  const [avatar, setAvatar] = useState(api.avatar)
  const [route, setRoute] = useState(() => location.pathname + location.search)
  const [iris, setIris] = useState<Iris | null>(null)
  const frame = useRef<HTMLDivElement>(null)
  const busy = useRef(false)
  const focusView = useRef(false)
  const pathname = route.split('?')[0]
  const play = /^\/play\/([a-z0-9-]{1,64})(?:\/([0-9]+-[0-9]+))?\/?$/.exec(pathname)
  const editing = /^\/editor\/?$/.test(pathname)
  const joining = /^\/join(?:\/([^/?#]{1,64}))?\/?$/.exec(pathname)
  const subject = /^\/w\/(sub_[a-z0-9]{1,64})(?:\/(art_[a-z0-9]{1,64}))?\/?$/.exec(pathname)
  const avatarControl = <AvatarEditor avatar={avatar} onChange={(value) => { api.saveAvatar(value); setAvatar(value) }} />
  const worldId = play?.[1] ?? DEMO_ID
  const roomId = play?.[2]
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

  const game = <Play key={route} worldId={worldId} roomId={roomId} avatar={avatar}
    avatarControl={avatarControl} enter={enter} busy={Boolean(iris)} />
  const world = pathname === '/' || play ? api.getWorld(worldId) : undefined
  const activeRoom = world && roomId ? world.islands.flatMap(({ rooms }) => rooms).find(({ id }) => id === roomId) : undefined
  const showingMap = Boolean(world && !roomId)
  const showingRoom = Boolean(world && activeRoom && !roomLock(world, activeRoom.id, api.progress(worldId)))
  const fullscreen = showingMap || showingRoom || Boolean(subject)
  let joinCode = joining?.[1]
  try {
    joinCode = joinCode && decodeURIComponent(joinCode)
  } catch {
    // Un % suelto en la URL: se deja tal cual y saldrá como código inválido.
  }
  const page = play ? game : editing ? <EditorPage /> : joining
    // Desde /join/:joinCode se reemplaza la entrada: volver atrás no debe intentar entrar otra vez.
    ? <JoinPage key={route} initialCode={joinCode} onJoined={(tree) => {
      trees[tree.id] = Promise.resolve(tree)
      navigate(`/w/${tree.id}`, Boolean(joinCode))
    }} />
    : <Message title="Página no encontrada" text="Vuelve al mapa para continuar." />
  return <div className="game-shell" data-iris={iris ? iris.opening ? 'opening' : 'closing' : undefined}>
    <div className="game-frame" ref={frame} inert={Boolean(iris)}>
    {subject ? <SubjectWorld key={route} subjectId={subject[1]} artifactId={subject[2]} avatar={avatar}
      avatarControl={avatarControl} enter={enter} busy={Boolean(iris)} /> : fullscreen ? game : <>
    <header className="site-header">
      <div className="header-inner">
        <a className="brand" href="/" aria-label="Code2Escape, inicio">
          <span className="brand-icon" aria-hidden="true">[2]</span><strong>Code<span>2</span>Escape</strong></a>
        <nav aria-label="Navegación principal">
          <a href={demoLink} aria-current={pathname === '/' || Boolean(play) ? 'page' : undefined}><Map aria-hidden="true" /> <span>Mapa</span></a>
          <a href="/editor" aria-current={editing ? 'page' : undefined}><Pencil aria-hidden="true" /> <span>Editor</span></a>
          <a href="/join" aria-current={joining ? 'page' : undefined}><Key aria-hidden="true" /> <span>Unirse</span></a>
        </nav>
        {avatarControl}
      </div>
    </header>
      {page}
    </>}
    </div>
  </div>
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
