import type { MouseEvent, ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Check, Lock } from 'pixelarticons/react'
import type { ScreenPoint } from '../components/OverworldCanvas.tsx'
import type { Avatar } from '../game/avatar.ts'
import { bridgeLock, sortedTopics, worldStations } from '../game/worldRules.ts'
import type { DbProgress, SubjectTree } from '../types/db.ts'
import './roomView.css'
import './joinPage.css'

/** Mismas props que tendrá el mapa procedural (DynamicMap) para cambiar uno por otro sin tocar main.tsx. */
export interface WorldMapProps {
  tree: SubjectTree; progress: DbProgress[]; avatar: Avatar; avatarControl: ReactNode
  onEnter: (href: string, point: ScreenPoint | null) => void; busy: boolean
}

const kindText = { theory: 'Teoría', practice: 'Práctica' } as const

// Mapa provisional del mundo de la base de datos: una lista de islas y puestos con su estado,
// hasta que se integre el mapa procedural.
export function WorldStations({ tree, progress, avatarControl, onEnter, busy }: WorldMapProps) {
  const stations = worldStations(tree, progress)
  const done = stations.filter(({ completed }) => completed).length

  function enter(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault()
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect()
    onEnter(event.currentTarget.getAttribute('href')!, { left: left + width / 2, top: top + height / 2 })
  }

  return <main className="world-stations">
    <header className="room-topbar">
      <div className="room-topbar-left">
        <a className="room-back" href="/join"><ArrowLeft aria-hidden="true" /><span>Código</span></a>
        <span className="room-code-pill">{tree.join_code}</span>
        <h1 tabIndex={-1}>{tree.title}</h1>
      </div>
      <div className="room-topbar-right">
        <span className="room-kind-badge"><Check aria-hidden="true" /> {done}/{stations.length} puestos</span>
        {avatarControl}
      </div>
    </header>
    <div className="world-body">
      {tree.description && <p className="world-intro">{tree.description}</p>}
      <ol className="world-islands">
        {sortedTopics(tree).map((topic, topicIndex) => {
          const bridge = bridgeLock(tree, topicIndex, progress)
          return <li key={topic.id} className="world-island" data-locked={bridge ? '' : undefined}>
            <div className="world-island-head">
              <span className="world-island-number">ISLA {topicIndex + 1}</span>
              <h2>{topic.title}</h2>
              {topic.description && <p>{topic.description}</p>}
              {bridge && <p className="world-lock"><Lock aria-hidden="true" /> {bridge}</p>}
            </div>
            <ol className="world-posts">
              {stations.filter((station) => station.topicIndex === topicIndex).map((station) => {
                const body = <>
                  <span className="world-post-label">{station.label}</span>
                  <span className="world-post-text">
                    <strong>{station.artifact.title}</strong>
                    <small>{kindText[station.artifact.kind]}{station.lock && !bridge ? ` · ${station.lock}` : ''}</small>
                  </span>
                  {station.completed ? <Check aria-label="Completado" /> : station.lock ? <Lock aria-label="Bloqueado" />
                    : <ArrowRight aria-hidden="true" />}
                </>
                const state = station.completed ? 'completed' : station.lock ? 'locked' : 'open'
                return <li key={station.artifact.id}>
                  {station.lock ? <div className="world-post" data-state={state}>{body}</div>
                    : <a className="world-post" data-state={state} href={`/w/${tree.id}/${station.artifact.id}`}
                      aria-disabled={busy || undefined} onClick={enter}>{body}</a>}
                </li>
              })}
            </ol>
          </li>
        })}
      </ol>
    </div>
  </main>
}
