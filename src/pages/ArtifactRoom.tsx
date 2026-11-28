import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Check, Flag, Gamepad } from 'pixelarticons/react'
import { kindLabel } from '../game/worlds.ts'
import type { StationArtifact } from '../services/aula.ts'
import type { Room } from '../types/world.ts'
import './roomView.css'
import './artifactRoom.css'

// Una estación del mapa cuyo contenido viene del editor: el artifact se juega en el player
// (public/aula/player) y, al completarlo, la estación queda superada como cualquier otra.
// Sin onMinigame (mundo de la base de datos) no hay minijuego al que cambiar y el botón no aparece.
export function ArtifactRoom({ room, artifact, avatarControl, mapLink, onComplete, onMinigame }: {
  room: Room; artifact: StationArtifact; avatarControl: ReactNode; mapLink: string; onComplete: () => void; onMinigame?: () => void
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const completeRef = useRef(onComplete)
  const [done, setDone] = useState(false)
  completeRef.current = onComplete

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.source !== frame.current?.contentWindow) return
      const data = event.data as { source?: string; type?: string } | null
      if (data?.source !== 'classroom-player') return
      if (data.type === 'ready') frame.current?.contentWindow?.postMessage({ type: 'init', artifact: artifact.document, mode: 'student' }, '*')
      if (data.type === 'complete') {
        setDone(true)
        completeRef.current()
      }
    }
    window.addEventListener('message', onMessage)
    // Por si el player ya avisó de que estaba listo antes de montar este efecto.
    frame.current?.contentWindow?.postMessage({ type: 'ping' }, '*')
    return () => window.removeEventListener('message', onMessage)
  }, [artifact])

  return <main className="room-console artifact-room">
    <header className="room-topbar">
      <div className="room-topbar-left">
        <a className="room-back" href={mapLink}><ArrowLeft aria-hidden="true" /><span>Mapa</span></a>
        <span className="room-code-pill">SALA {room.id}</span>
        <h1 tabIndex={-1}>{room.name}</h1>
        <span className="artifact-topic" title={`Tema: ${artifact.topic}`}>{artifact.topic} · {artifact.title}</span>
      </div>
      <div className="room-topbar-right">
        <span className="room-kind-badge"><Flag aria-hidden="true" /> {kindLabel[room.kind]}</span>
        {onMinigame && <button type="button" className="room-minigame" title="Jugar el minijuego original de esta sala" onClick={onMinigame}>
          <Gamepad aria-hidden="true" /> Minijuego
        </button>}
        {avatarControl}
      </div>
    </header>
    {done && <div className="artifact-done" role="status">
      <Check aria-hidden="true" /> Estación superada. Tu progreso se ha guardado.
      <a className="button primary" href={mapLink}>Volver al mapa <ArrowRight aria-hidden="true" /></a>
    </div>}
    <iframe ref={frame} className="artifact-frame" src="/aula/player/player.html" title={artifact.title}
      sandbox="allow-scripts allow-same-origin" />
  </main>
}
