import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Check, Flag, Lock } from 'pixelarticons/react'
import type { ArtifactKind } from '../types/db.ts'
import type { PlayerEvent } from '../services/worldApi.ts'
import './artifactRoom.css'

/** Lo que la sala enseña de un nivel: su document lo juega el player. */
export interface RoomArtifact { id: string; title: string; topic: string; kind: ArtifactKind; document: unknown }
const kindLabel = { theory: 'Teoría', practice: 'Ejercicios' }

// Los mensajes del player (ARTIFACT_SPEC §6) que interesan al panel del profe, en la forma del back.
function toPlayerEvent(data: Record<string, unknown>): PlayerEvent | null {
  const object = typeof data.object === 'string' ? data.object : null
  if (data.type === 'attempt') {
    return { type: 'attempt', object, correct: typeof data.correct === 'boolean' ? data.correct : null, answer: data.answer ?? null,
      misconception: typeof data.misconception === 'string' ? data.misconception : null }
  }
  if (data.type === 'hint_request') return { type: 'hint_request', data: { level: data.level ?? null } }
  if (data.type === 'self_assessment') {
    return { type: 'self_assessment', object, correct: typeof data.knewIt === 'boolean' ? data.knewIt : null,
      answer: data.card ? { card: data.card } : null, data: { concepts: data.concepts ?? [] } }
  }
  return null
}

// La sala de un puesto del mapa: el artifact se juega en el player (public/aula/player) y, al completarlo,
// el puesto queda superado. onComplete puede ser asíncrono (guardar en el back): el aviso espera a que acabe
// y, si falla, enseña el motivo. onStep recibe dónde va el alumno cada vez que el player cambia de pantalla o de paso.
export function ArtifactRoom({ label, artifact, avatarControl, mapLink, onComplete, onStep, onEvent, notice }: {
  label: string; artifact: RoomArtifact; avatarControl: ReactNode; mapLink: string; onComplete: () => void | Promise<unknown>
  onStep?: (state: { screen: string; step: string | null }) => void; onEvent?: (event: PlayerEvent) => void; notice?: string
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const completeRef = useRef(onComplete)
  const stepRef = useRef(onStep)
  const eventRef = useRef(onEvent)
  const [done, setDone] = useState<'saving' | 'saved' | { error: string } | null>(null)
  completeRef.current = onComplete
  stepRef.current = onStep
  eventRef.current = onEvent

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.source !== frame.current?.contentWindow) return
      const data = event.data as { source?: string; type?: string; screen?: string; step?: string | null } & Record<string, unknown> | null
      if (data?.source !== 'classroom-player') return
      if (data.type === 'ready') frame.current?.contentWindow?.postMessage({ type: 'init', artifact: artifact.document, mode: 'student' }, '*')
      if (data.type === 'step' && typeof data.screen === 'string') stepRef.current?.({ screen: data.screen, step: data.step ?? null })
      const playerEvent = toPlayerEvent(data)
      if (playerEvent) eventRef.current?.(playerEvent)
      if (data.type === 'complete') {
        setDone('saving')
        Promise.resolve(completeRef.current()).then(() => setDone('saved'), (error: unknown) => setDone({ error: error instanceof Error ? error.message : String(error) }))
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
        <span className="room-code-pill">SALA {label}</span>
        <h1 tabIndex={-1}>{artifact.title}</h1>
        <span className="artifact-topic" title={`Tema: ${artifact.topic}`}>Isla · {artifact.topic}</span>
      </div>
      <div className="room-topbar-right">
        <span className="room-kind-badge"><Flag aria-hidden="true" /> {kindLabel[artifact.kind]}</span>
        {avatarControl}
      </div>
    </header>
    {done === 'saving' && <div className="artifact-done" role="status"><Check aria-hidden="true" /> Estación superada. Guardando tu progreso…</div>}
    {done === 'saved' && <div className="artifact-done" role="status">
      <Check aria-hidden="true" /> Estación superada. Tu progreso se ha guardado.
      <a className="button primary" href={mapLink}>Volver al mapa <ArrowRight aria-hidden="true" /></a>
    </div>}
    {typeof done === 'object' && done && <div className="artifact-done artifact-error" role="alert">
      <Lock aria-hidden="true" /> No se ha podido guardar: {done.error}
      <a className="button primary" href={mapLink}>Volver al mapa <ArrowRight aria-hidden="true" /></a>
    </div>}
    {!done && notice && <div className="artifact-done artifact-error" role="alert"><Lock aria-hidden="true" /> {notice}</div>}
    <iframe ref={frame} className="artifact-frame" src="/aula/player/player.html" title={artifact.title}
      sandbox="allow-scripts allow-same-origin" />
  </main>
}
