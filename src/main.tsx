import { StrictMode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, Home, Logout, Map, Pencil } from 'pixelarticons/react'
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
import type { Room, World } from './types/world.ts'
import { ArtifactRoom } from './pages/ArtifactRoom.tsx'
import { EditorPage } from './pages/EditorPage.tsx'
import { HomePage } from './pages/HomePage.tsx'
import { LoginPage } from './pages/LoginPage.tsx'
import { RolePage } from './pages/RolePage.tsx'
import { locales, useI18n } from './i18n/index.ts'
import type { Locale } from './i18n/index.ts'
import { backend } from './services/backend.ts'
import { OverworldMap } from './pages/OverworldMap.tsx'
import { RoomView } from './pages/RoomView.tsx'
import { api } from './services/api.ts'
import { artifactForRoom, publishWorld } from './services/aula.ts'
import type { StationArtifact } from './services/aula.ts'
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
  const account = /^\/(home|login|role)\/?$/.exec(pathname)?.[1]
  const { t, locale, setLocale } = useI18n()
  const avatarControl = <AvatarEditor avatar={avatar} onChange={(value) => { api.saveAvatar(value); setAvatar(value) }} />
  const worldId = play?.[1] ?? DEMO_ID
  const roomId = play?.[2]
  function navigate(href: string) {
    history.pushState(null, '', href)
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
  const fullscreen = showingMap || showingRoom
  return <div className="game-shell" data-iris={iris ? iris.opening ? 'opening' : 'closing' : undefined}>
    <div className="game-frame" ref={frame} inert={Boolean(iris)}>
    {fullscreen ? game : <>
    <header className="site-header">
      <div className="header-inner">
        <a className="brand" href="/" aria-label="Code2Escape, inicio">
          <span className="brand-icon" aria-hidden="true">[2]</span><strong>Code<span>2</span>Escape</strong></a>
        <nav aria-label="Navegación principal">
          <a href="/home" aria-current={account === 'home' ? 'page' : undefined}><Home aria-hidden="true" /> {t('nav.home')}</a>
          <a href={demoLink} aria-current={pathname === '/' || Boolean(play) ? 'page' : undefined}><Map aria-hidden="true" /> Mapa</a>
          <a href="/editor" aria-current={editing ? 'page' : undefined}><Pencil aria-hidden="true" /> Editor</a>
        </nav>
        <select className="language-select" aria-label={t('language')} value={locale}
          onChange={(event) => setLocale(event.target.value as Locale)}>
          {locales.map((code) => <option key={code} value={code}>{code.toUpperCase()}</option>)}
        </select>
        {account === 'home' && <a className="logout-link" href={backend.logoutUrl}><Logout aria-hidden="true" /> {t('nav.logout')}</a>}
        {avatarControl}
      </div>
    </header>
      {play ? game : editing ? <EditorPage /> : account === 'home' ? <HomePage /> : account === 'login' ? <LoginPage />
        : account === 'role' ? <RolePage /> : <Message title="Página no encontrada" text="Vuelve al mapa para continuar." />}
    </>}
    </div>
  </div>
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
