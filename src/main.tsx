import { StrictMode, useState } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, Map } from 'pixelarticons/react'
import '@fontsource/silkscreen/latin-400.css'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import '@fontsource-variable/space-grotesk'
import { AvatarEditor } from './components/AvatarEditor.tsx'
import type { Avatar } from './game/avatar.ts'
import { DEMO_ID, roomLock } from './game/worlds.ts'
import { OverworldMap } from './pages/OverworldMap.tsx'
import { RoomView } from './pages/RoomView.tsx'
import { api } from './services/api.ts'
import './style.css'

const demoLink = `/play/${DEMO_ID}`

function Message({ title, text, href = demoLink }: { title: string; text: string; href?: string }) {
  return <main className="page empty-page"><h1>{title}</h1><p>{text}</p><a className="button primary" href={href}><ArrowLeft aria-hidden="true" /> Volver al mapa</a></main>
}

function Play({ worldId, roomId, avatar, avatarControl }: {
  worldId: string; roomId?: string; avatar: Avatar; avatarControl: ReactNode
}) {
  const world = api.getWorld(worldId)
  const [completed, setCompleted] = useState(() => api.progress(worldId))
  if (!world) return <Message title="Mundo no encontrado" text="Abre el mundo de ejemplo para empezar a jugar." />
  if (!roomId) return <OverworldMap world={world} completed={completed} avatar={avatar} avatarControl={avatarControl} />
  const mapLink = `/play/${worldId}`
  const room = world.islands.flatMap(({ rooms }) => rooms).find(({ id }) => id === roomId)
  if (!room) return <Message title="Sala no encontrada" text="Elige una sala que aparezca en el mapa." href={mapLink} />
  const lock = roomLock(world, roomId, completed)
  if (lock) return <Message title="Sala bloqueada" text={lock} href={mapLink} />
  return <RoomView room={room} avatar={avatar} mapLink={`${mapLink}?puesto=${room.id}`}
    onComplete={() => setCompleted(api.complete(world, roomId))} />
}

function App() {
  const [avatar, setAvatar] = useState(api.avatar)
  const { pathname } = location
  const play = /^\/play\/([a-z0-9-]{1,64})(?:\/([0-9]+-[0-9]+))?\/?$/.exec(pathname)
  const avatarControl = <AvatarEditor avatar={avatar} onChange={(value) => { api.saveAvatar(value); setAvatar(value) }} />
  const worldId = play?.[1] ?? DEMO_ID
  const roomId = play?.[2]
  if ((pathname === '/' || play) && !roomId && api.getWorld(worldId)) {
    return <Play worldId={worldId} avatar={avatar} avatarControl={avatarControl} />
  }
  return <>
    <header className="site-header">
      <div className="header-inner">
        <a className="brand" href="/" aria-label="Code2Escape, inicio">
          <span className="brand-icon" aria-hidden="true">[2]</span><strong>Code<span>2</span>Escape</strong></a>
        <nav aria-label="Navegación principal">
          <a href={demoLink} aria-current={pathname === '/' || Boolean(play) ? 'page' : undefined}><Map aria-hidden="true" /> Mapa</a>
        </nav>
        {avatarControl}
      </div>
    </header>
    {play ? <Play worldId={worldId} roomId={roomId} avatar={avatar} avatarControl={avatarControl} />
      : <Message title="Página no encontrada" text="Vuelve al mapa para continuar." />}
  </>
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
