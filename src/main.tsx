import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, GraduationCap, Map, Radio, Route } from 'lucide-react'
import '@fontsource/silkscreen/latin-400.css'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import { DEMO_ID, isUnlocked } from './game/worlds.ts'
import { TeacherLogin } from './pages/TeacherLogin.tsx'
import { TeacherDashboard } from './pages/TeacherDashboard.tsx'
import { OverworldMap } from './pages/OverworldMap.tsx'
import { RoomView } from './pages/RoomView.tsx'
import { api } from './services/api.ts'
import './style.css'

const demoLink = `/play/${DEMO_ID}`

function Message({ title, text, href = demoLink }: { title: string; text: string; href?: string }) {
  return <main className="page empty-page"><h1>{title}</h1><p>{text}</p><a className="button primary" href={href}><ArrowLeft size={16} /> Volver al mapa</a></main>
}

function Play({ worldId, roomId }: { worldId: string; roomId?: string }) {
  const invitation = location.hash.slice(1)
  const [world] = useState(() => api.getWorld(worldId, invitation))
  const [completed, setCompleted] = useState(() => api.progress(worldId))
  if (!world) return <Message title="Mundo no encontrado" text="Comprueba que tienes el enlace de invitación completo." />
  if (!roomId) return <OverworldMap world={world} completed={completed} />
  const mapLink = `/play/${worldId}${location.hash}`
  const rooms = world.islands.flatMap(({ rooms }) => rooms)
  const index = rooms.findIndex(({ id }) => id === roomId)
  if (index < 0) return <Message title="Sala no encontrada" text="Elige una sala que aparezca en el mapa." href={mapLink} />
  if (!isUnlocked(world, roomId, completed)) {
    return <Message title="Sala bloqueada" text="Completa la sala anterior para desbloquearla." href={mapLink} />
  }
  const next = rooms[index + 1]
  return <RoomView room={rooms[index]} mapLink={mapLink} nextLink={next ? `/play/${worldId}/${next.id}${location.hash}` : undefined}
    onComplete={() => setCompleted(api.complete(world, roomId))} />
}

function Teacher() {
  const [active, setActive] = useState(api.isTeacher)
  return active ? <TeacherDashboard onLogout={() => { api.logout(); setActive(false) }} />
    : <TeacherLogin onLogin={() => setActive(true)} />
}

function App() {
  const { pathname } = location
  const teacher = /^\/teacher\/?$/.test(pathname)
  const play = /^\/play\/([a-z0-9-]{1,64})(?:\/([0-9]+-[0-9]+))?\/?$/.exec(pathname)
  return <>
    <header className="site-header">
      <div className="header-inner">
        <a className="brand" href="/" aria-label="Archipiélago, inicio"><div className="brand-icon"><Route size={21} /></div>
          <div><strong>ARCHIPIÉLAGO</strong><small>LABORATORIO DE CÓDIGO</small></div></a>
        <nav aria-label="Navegación principal">
          <a href={demoLink} aria-current={!teacher ? 'page' : undefined}><Map size={16} /> Explorar</a>
          <a href="/teacher" aria-current={teacher ? 'page' : undefined}><GraduationCap size={17} /> Profesor</a>
        </nav>
        <span className="local"><Radio size={14} /> MODO LOCAL</span>
      </div>
    </header>
    {teacher ? <Teacher /> : play ? <Play worldId={play[1]} roomId={play[2]} />
      : pathname === '/' ? <Play worldId={DEMO_ID} /> : <Message title="Página no encontrada" text="Vuelve al archipiélago para continuar." />}
    <footer className="site-footer"><span>ARCHIPIÉLAGO <b>·</b> LABORATORIO DE CÓDIGO</span><span>Aprende explorando.</span></footer>
  </>
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
