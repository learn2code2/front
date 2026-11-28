import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Keyboard, Lock, Trophy, Volume2, VolumeX } from 'pixelarticons/react'
import { OverworldCanvas } from '../components/OverworldCanvas.tsx'
import type { Barrier, Journey, ScreenPoint } from '../components/OverworldCanvas.tsx'
import type { Avatar } from '../game/avatar.ts'
import { playSound, saveSound, soundEnabled } from '../game/cartridgeSound.ts'
import { nextStation } from '../game/mapRoutes.ts'
import type { Direction } from '../game/mapRoutes.ts'
import type { MapSpace } from '../game/mapViewport.ts'
import { islandLabels, nodes, routePoints } from '../game/overworldArt.ts'
import { canVisitIsland, kindLabel, roomLock } from '../game/worlds.ts'
import type { World } from '../types/world.ts'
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

const worldPosition = ({ x, y }: { x: number; y: number }) => ({
  left: `calc(${x}px * var(--map-scale, 1))`, top: `calc(${y}px * var(--map-scale, 1))`,
})

export function OverworldMap({ world, completed, avatar, avatarControl, onEnter, busy }: {
  world: World; completed: string[]; avatar: Avatar; avatarControl: ReactNode
  onEnter: (href: string, point: ScreenPoint | null) => void; busy: boolean
}) {
  const scene = useRef<HTMLElement>(null)
  const topbar = useRef<HTMLElement>(null)
  const dock = useRef<HTMLDivElement>(null)
  const pending = useRef<Direction | 'enter' | null>(null)
  const focusOnArrival = useRef(false)
  const actor = useRef<ScreenPoint | null>(null)
  const attempts = useRef(0)
  const rooms = world.islands.flatMap(({ rooms }) => rooms)
  const [selected, setSelected] = useState(() => {
    const requested = new URLSearchParams(location.search).get('puesto')
    return requested && canVisitIsland(world, requested, completed) ? requested : rooms[0].id
  })
  const [journey, setJourney] = useState<Journey | null>(null)
  const [barrier, setBarrier] = useState<Barrier | null>(null)
  const [sound, setSound] = useState(soundEnabled)
  const [space, setSpace] = useState<MapSpace>()
  const current = rooms.find(({ id }) => id === selected)!
  const lock = roomLock(world, selected, completed)
  const finished = rooms.filter(({ id }) => completed.includes(id)).length
  const link = `/play/${world.id}/${selected}`

  function showBarrier(from: string, to: string, message: string) {
    const point = from === to ? nodes[to] : routePoints(from, to)[1]
    setBarrier({ point, to, message, attempt: ++attempts.current })
    if (sound) void playSound('blocked')
  }

  function enterStation(id: string) {
    const reason = roomLock(world, id, completed)
    if (reason) showBarrier(id, id, reason)
    else {
      if (sound) void playSound('enter')
      onEnter(`/play/${world.id}/${id}`, actor.current)
    }
  }

  function startJourney(from: string, to: string, focusMarker: boolean) {
    if (!canVisitIsland(world, to, completed)) {
      const reason = roomLock(world, to, completed)
      if (reason) showBarrier(from, to, reason)
      return
    }
    if (to === from) return
    setBarrier(null)
    if (sound) void playSound('step')
    focusOnArrival.current = focusMarker
    if (focusMarker) scene.current?.focus({ preventScroll: true })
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
      const destination = nextStation(id, next)
      if (destination) startJourney(id, destination, focusOnArrival.current)
    }
  }

  useLayoutEffect(() => {
    const map = scene.current!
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
    if (document.activeElement !== scene.current) return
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
    const id = nextStation(selected, direction)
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

  return <main className="cartridge" onKeyDown={(event) => handleKey(event.nativeEvent)}>
    <header className="cartridge-top" ref={topbar}>
      <div className="cartridge-brand">
        <span className="brand-icon" aria-hidden="true">[2]</span>
        <div><strong>Code2Escape</strong><h1>{world.title}</h1></div>
      </div>
      <div className="cartridge-progress">
        <span>{finished}/{rooms.length} salas</span>
        <div aria-hidden="true">{rooms.map(({ id }) => <i key={id} className={completed.includes(id) ? 'filled' : ''} />)}</div>
        {finished === rooms.length && <strong><Trophy aria-hidden="true" /> Expedición completada</strong>}
      </div>
      {avatarControl}
      <button type="button" className="cartridge-sound" aria-label="Sonido" aria-pressed={sound} onClick={() => {
        setSound(!sound)
        saveSound(!sound)
        if (!sound) void playSound('step')
      }}>{sound ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}</button>
    </header>

    <section className="cartridge-scene" aria-label="Mapa de exploración" tabIndex={0} ref={scene}>
      <OverworldCanvas space={space} avatar={avatar} selected={selected} journey={journey} barrier={barrier} actor={actor} onArrive={arrive}>
        {world.islands.map(({ id, name }) => <div key={id} className={`island-label island-${id}`}
          style={worldPosition(islandLabels[id - 1])}><b>0{id}</b><span>{name}</span></div>)}
        {rooms.map((room) => {
          const locked = Boolean(roomLock(world, room.id, completed))
          const done = completed.includes(room.id)
          const active = !journey && selected === room.id
          return <button key={room.id} id={`station-${room.id}`} type="button" data-map-control="" data-station={room.id}
            style={worldPosition(nodes[room.id])} tabIndex={-1}
            className={`cartridge-node ${done ? 'done' : locked ? 'locked' : 'open'}`} aria-current={active ? 'location' : undefined}
            aria-label={`${room.id} ${room.name}${done ? ' (completada)' : locked ? ' (bloqueada)' : ''}`}
            onClick={() => !journey && startJourney(selected, room.id, true)}>
            {locked ? <Lock key={barrier?.to === room.id ? barrier.attempt : 0}
              className={barrier?.to === room.id ? 'lock-shake' : undefined} aria-hidden="true" />
              : done ? <Check aria-hidden="true" /> : <span>{room.id}</span>}
          </button>
        })}
      </OverworldCanvas>
    </section>

    <div className="cartridge-dock" ref={dock}>
      <div className="cartridge-inputs">
        <div className="cartridge-keys"><Keyboard aria-hidden="true" /><span><kbd>WASD</kbd> / <kbd>↑ ↓ ← →</kbd> · <kbd>Intro</kbd></span></div>
        <div className="cartridge-pad" aria-label="Moverse por el mapa" role="group">
          {controls.map(({ direction, icon: Icon, label }) => {
            const id = nextStation(selected, direction)
            return <button key={direction} type="button" data-map-control="" data-direction={direction}
              aria-label={id ? `${label}: ir a ${id}` : `${label}: sin ruta`} disabled={!id} onClick={() => move(direction)}>
              <Icon aria-hidden="true" />
            </button>
          })}
        </div>
      </div>
      <aside className={`station-card${journey ? ' travelling' : ''}`} aria-label="Puesto activo">
        <div className="station-heading"><span>PUESTO {selected}</span><span>{kindLabel[current.kind]}</span></div>
        <h2>{current.name}</h2>
        <p>{current.objective}</p>
        {lock
          ? <button className="button station-entry" type="button" onClick={() => enterStation(selected)}>Entrar a la sala <Lock aria-hidden="true" /></button>
          : <a className="button station-entry primary" href={link} onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
            event.preventDefault()
            enterStation(selected)
          }}>Entrar a la sala <span aria-hidden="true">↵</span></a>}
      </aside>
    </div>
    <p className="sr-only" aria-live="polite" aria-atomic="true">Puesto {selected}: {current.name}. {current.objective}</p>
  </main>
}
