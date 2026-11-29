import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Flag, Keyboard, Lock, Trophy, Volume2, VolumeX } from 'pixelarticons/react'
import { OverworldCanvas } from '../components/OverworldCanvas.tsx'
import type { Barrier, Journey, MapScene, ScreenPoint } from '../components/OverworldCanvas.tsx'
import type { Avatar } from '../game/avatar.ts'
import { playSound, saveSound, soundEnabled } from '../game/cartridgeSound.ts'
import { layoutGeometry, mapViewport } from '../game/mapViewport.ts'
import type { MapSpace } from '../game/mapViewport.ts'
import { drawLayoutOverworld, drawLayoutTerrain, layoutTerrainSize } from '../game/overworldArt.ts'
import { buildWorldLayout, layoutRoute } from '../game/worldLayout.ts'
import type { Direction, LayoutNode, WorldLayout } from '../game/worldLayout.ts'
import { artifactLock, completedIds, worldStations } from '../game/worldRules.ts'
import type { Station } from '../game/worldRules.ts'
import type { SubjectTree } from '../types/db.ts'
import './overworldMap.css'

const keys: Record<string, Direction> = {
  arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down',
  arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right',
}
const controls = [
  { direction: 'up', icon: ArrowUp, label: 'Arriba' },
  { direction: 'left', icon: ArrowLeft, label: 'Izquierda' },
  { direction: 'down', icon: ArrowDown, label: 'Abajo' },
  { direction: 'right', icon: ArrowRight, label: 'Derecha' },
] as const
const kindLabel = { theory: 'Teoría', practice: 'Práctica' }

const worldPosition = ({ x, y }: { x: number; y: number }) => ({
  left: `calc(${x}px * var(--map-scale, 1))`, top: `calc(${y}px * var(--map-scale, 1))`,
})

function layoutScene(layout: WorldLayout): MapScene {
  const geometry = layoutGeometry(layout)
  const nodes = new Map(layout.nodes.map((node) => [node.id, node]))
  const count = layout.islands.length
  return {
    label: count === 1 ? 'Mapa de la asignatura: un tema, en una isla.' : `Mapa de la asignatura: ${count} temas, cada uno en una isla unida por puentes.`,
    terrain: layoutTerrainSize(layout),
    drawTerrain: (ctx) => drawLayoutTerrain(ctx, layout),
    draw: (ctx, terrain, avatar, pose, view, time) => drawLayoutOverworld(ctx, terrain, layout, avatar, pose, view, time),
    marker: (id) => nodes.get(id)?.pedestal ?? { x: 0, y: 0 },
    stand: (id) => geometry.stationPosition(id),
    route: (from, to) => layoutRoute(layout, from, to).points,
    viewport: (space, focus, station, travel) => mapViewport(geometry, space, focus, station, travel),
  }
}

// El progreso y los bloqueos vienen en el árbol (GET /subjects/{id}). Solo bloquean los prerrequisitos:
// todas las islas y sus puentes están abiertos, y un puesto bloqueado enseña su candado y el motivo.
// Con preview (el profe dueño mirando su asignatura) no hay bloqueos: puede entrar en cualquier puesto.
export function DynamicMap({ tree, avatar, avatarControl, onEnter, busy, preview = false, backLink }: {
  tree: SubjectTree; avatar: Avatar; avatarControl: ReactNode
  onEnter: (href: string, point: ScreenPoint | null) => void; busy: boolean; preview?: boolean; backLink?: ReactNode
}) {
  const layout = useMemo(() => buildWorldLayout(tree), [tree])
  const scene = useMemo(() => layoutScene(layout), [layout])
  const section = useRef<HTMLElement>(null)
  const topbar = useRef<HTMLElement>(null)
  const dock = useRef<HTMLDivElement>(null)
  const pending = useRef<Direction | 'enter' | null>(null)
  const focusOnArrival = useRef(false)
  const actor = useRef<ScreenPoint | null>(null)
  const attempts = useRef(0)
  const stations = useMemo(() => new Map<string, Station>(worldStations(tree)
    .map((station) => [station.artifact.id, preview ? { ...station, lock: null } : station])), [tree, preview])
  const completed = completedIds(tree)
  const nodes = layout.nodes
  const [selected, setSelected] = useState(() => {
    const requested = new URLSearchParams(location.search).get('puesto')
    const node = nodes.find(({ id }) => id === requested)
    return node ? node.id : layout.start
  })
  const [journey, setJourney] = useState<Journey | null>(null)
  const [barrier, setBarrier] = useState<Barrier | null>(null)
  const [sound, setSound] = useState(soundEnabled)
  const [space, setSpace] = useState<MapSpace>()
  const current = nodes.find(({ id }) => id === selected)
  const station = current?.artifactId ? stations.get(current.artifactId) : undefined
  const lock = station ? station.lock : null
  const playable = nodes.filter(({ artifactId }) => artifactId)
  const finished = playable.filter(({ artifactId }) => completed.has(artifactId!)).length
  const href = (node: LayoutNode) => `/w/${tree.id}/${node.artifactId}`

  function showBarrier(point: { x: number; y: number }, to: string, message: string) {
    setBarrier({ point, to, message, attempt: ++attempts.current })
    if (sound) void playSound('blocked')
  }

  function enterStation(id: string) {
    const node = nodes.find((node) => node.id === id)
    if (!node?.artifactId) return
    const reason = preview ? null : artifactLock(tree, node.artifactId)
    if (reason) showBarrier(node.pedestal, id, reason)
    else {
      if (sound) void playSound('enter')
      onEnter(href(node), actor.current)
    }
  }

  // Se puede ir a cualquier sitio: los puentes nunca se cierran. Lo bloqueado es entrar en un puesto.
  function startJourney(from: string, to: string, focusMarker: boolean) {
    if (to === from) return
    setBarrier(null)
    if (sound) void playSound('step')
    focusOnArrival.current = focusMarker
    if (focusMarker) section.current?.focus({ preventScroll: true })
    setJourney({ from, to })
  }

  function arrive(id: string) {
    setSelected(id)
    setJourney(null)
    const url = new URL(location.href)
    url.searchParams.set('puesto', id)
    history.replaceState(history.state, '', url)
    const next = pending.current
    pending.current = null
    if (next === 'enter') {
      enterStation(id)
    } else if (next) {
      const destination = layout.neighbors[id]?.[next]
      if (destination) startJourney(id, destination, focusOnArrival.current)
    }
  }

  useLayoutEffect(() => {
    const map = section.current!
    const header = topbar.current!
    const controls = dock.current!
    function measure() {
      const rect = map.getBoundingClientRect()
      setSpace({
        width: rect.width, height: rect.height, top: header.getBoundingClientRect().bottom - rect.top,
        bottom: controls.getBoundingClientRect().top - rect.top, pixelRatio: window.devicePixelRatio || 1,
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(map)
    observer.observe(header)
    observer.observe(controls)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])

  useLayoutEffect(() => {
    if (journey || !focusOnArrival.current) return
    focusOnArrival.current = false
    if (document.activeElement !== section.current) return
    const marker = document.getElementById(`station-${selected}`)
    if (marker && marker.tabIndex >= 0) marker.focus({ preventScroll: true })
  }, [journey, selected])

  useEffect(() => {
    if (!barrier) return
    const timeout = window.setTimeout(() => setBarrier(null), 3100)
    return () => window.clearTimeout(timeout)
  }, [barrier])

  function move(direction: Direction, focusMarker = false) {
    if (journey) {
      pending.current ??= direction
      return
    }
    const id = layout.neighbors[selected]?.[direction]
    if (id) startJourney(selected, id, focusMarker)
  }

  function handleKey(event: KeyboardEvent) {
    if (busy || event.defaultPrevented || event.repeat || event.metaKey || event.ctrlKey || event.altKey || document.querySelector('dialog[open]')) return
    const element = event.target instanceof HTMLElement ? event.target : null
    const key = event.key.toLowerCase()
    const direction = Object.hasOwn(keys, key) ? keys[key] : undefined
    const interactive = element?.closest('input, textarea, select, button, a')
    if (direction && (!interactive || interactive.hasAttribute('data-map-control'))) {
      event.preventDefault()
      move(direction, Boolean(interactive?.hasAttribute('data-station')))
    } else if (event.key === 'Enter' && (!interactive || interactive.getAttribute('data-station') === selected)) {
      event.preventDefault()
      if (journey) pending.current ??= 'enter'
      else enterStation(selected)
    }
  }

  const onMapKey = useEffectEvent(handleKey)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => onMapKey(event)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const heading = station ? `NIVEL ${station.label}` : current ? `TEMA ${current.label}` : 'MAPA'
  const topic = current ? layout.islands[current.island] : undefined
  const describe = (node: LayoutNode) => {
    const found = node.artifactId ? stations.get(node.artifactId) : undefined
    if (!found) return `Tema ${node.label} sin niveles`
    return `${found.label} ${found.artifact.title}${found.completed ? ' (completado)' : found.lock ? ' (bloqueado)' : ''}`
  }

  return <main className="cartridge" onKeyDown={(event) => handleKey(event.nativeEvent)}>
    <header className="cartridge-top" ref={topbar}>
      <div className="cartridge-brand">
        <span className="brand-icon" aria-hidden="true">[2]</span>
        <div><strong>Learn2Code</strong><h1>{tree.title}</h1></div>
        {preview && <span className="cartridge-preview" title="Eres el profe de esta asignatura: no tienes bloqueos">Vista del profe · sin bloqueos</span>}
        {backLink}
      </div>
      <div className="cartridge-progress">
        <span>{finished}/{playable.length} niveles</span>
        <div aria-hidden="true">{playable.map(({ id, artifactId }) => <i key={id} className={completed.has(artifactId!) ? 'filled' : ''} />)}</div>
        {playable.length > 0 && finished === playable.length && <strong><Trophy aria-hidden="true" /> ¡Asignatura completada!</strong>}
      </div>
      {avatarControl}
      <button type="button" className="cartridge-sound" aria-label="Sonido" aria-pressed={sound} onClick={() => {
        setSound(!sound)
        saveSound(!sound)
        if (!sound) void playSound('step')
      }}>{sound ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}</button>
    </header>

    <section className="cartridge-scene" aria-label="Mapa de la asignatura" tabIndex={0} ref={section}>
      <OverworldCanvas key={layout.subjectId} scene={scene} space={space} avatar={avatar} selected={selected} journey={journey}
        barrier={barrier} actor={actor} onArrive={arrive}>
        {layout.islands.map(({ topicId, title, biome, label }, i) => <div key={topicId} className="island-label" data-biome={biome}
          style={worldPosition(label)}><b>{String(i + 1).padStart(2, '0')}</b><span>{title}</span></div>)}
        {nodes.map((node) => {
          const found = node.artifactId ? stations.get(node.artifactId) : undefined
          const locked = Boolean(found?.lock)
          const done = Boolean(found?.completed)
          const active = !journey && selected === node.id
          return <button key={node.id} id={`station-${node.id}`} type="button" data-map-control="" data-station={node.id}
            style={worldPosition(node.pedestal)} tabIndex={-1}
            className={`cartridge-node ${found ? '' : 'waypoint '}${done ? 'done' : locked ? 'locked' : 'open'}`}
            aria-current={active ? 'location' : undefined} aria-label={describe(node)}
            onClick={() => !journey && startJourney(selected, node.id, true)}>
            {locked ? <Lock key={barrier?.to === node.id ? barrier.attempt : 0}
              className={barrier?.to === node.id ? 'lock-shake' : undefined} aria-hidden="true" />
              : done ? <Check aria-hidden="true" /> : found ? <span>{found.label}</span> : <Flag aria-hidden="true" />}
          </button>
        })}
      </OverworldCanvas>
    </section>

    <div className="cartridge-dock" ref={dock}>
      <div className="cartridge-inputs">
        <div className="cartridge-keys"><Keyboard aria-hidden="true" /><span><kbd>WASD</kbd> / <kbd>↑ ↓ ← →</kbd> · <kbd>Intro</kbd></span></div>
        <div className="cartridge-pad" aria-label="Moverse por el mapa" role="group">
          {controls.map(({ direction, icon: Icon, label }) => {
            const id = layout.neighbors[selected]?.[direction]
            const target = nodes.find((node) => node.id === id)
            return <button key={direction} type="button" data-map-control="" data-direction={direction}
              aria-label={target ? `${label}: ir a ${target.label}` : `${label}: sin ruta`} disabled={!target} onClick={() => move(direction)}>
              <Icon aria-hidden="true" />
            </button>
          })}
        </div>
      </div>
      <aside className={`station-card${journey ? ' travelling' : ''}`} aria-label="Nivel seleccionado">
        <div className="station-heading"><span>{heading}</span>{station && <span>{kindLabel[station.artifact.kind]}</span>}</div>
        <h2>{station ? station.artifact.title : topic?.title ?? tree.title}</h2>
        <p>{station ? `Tema ${station.topicIndex + 1} · ${station.topic.title}` : tree.topics.length ? 'Este tema todavía no tiene niveles.' : 'Esta asignatura todavía no tiene temas.'}</p>
        {lock && <p className="station-lock"><Lock aria-hidden="true" /> {lock}</p>}
        {station && (lock
          ? <button className="button station-entry" type="button" onClick={() => enterStation(selected)}>Empezar el nivel <Lock aria-hidden="true" /></button>
          : <a className="button station-entry primary" href={current ? href(current) : undefined} onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
            event.preventDefault()
            enterStation(selected)
          }}>Empezar el nivel <span aria-hidden="true">↵</span></a>)}
      </aside>
    </div>
    <p className="sr-only" aria-live="polite" aria-atomic="true">{station ? `Nivel ${station.label}: ${station.artifact.title}.` : current ? describe(current) : ''}</p>
  </main>
}
