import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Keyboard, Lock, Trophy } from 'pixelarticons/react'
import { PixelCanvas } from '../components/PixelCanvas.tsx'
import type { Avatar } from '../game/avatar.ts'
import { nextStation } from '../game/mapRoutes.ts'
import type { Direction } from '../game/mapRoutes.ts'
import { mapViewport, projectMapPoint } from '../game/mapViewport.ts'
import type { MapSpace } from '../game/mapViewport.ts'
import { drawOverworld, islandLabels, nodes, routePoints, stationPosition } from '../game/overworldArt.ts'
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

export function OverworldMap({ world, completed, avatar, avatarControl }: {
  world: World; completed: string[]; avatar: Avatar; avatarControl: ReactNode
}) {
  const scene = useRef<HTMLElement>(null)
  const topbar = useRef<HTMLElement>(null)
  const dock = useRef<HTMLDivElement>(null)
  const pending = useRef<Direction | 'enter' | null>(null)
  const focusOnArrival = useRef(false)
  const rooms = world.islands.flatMap(({ rooms }) => rooms)
  const [selected, setSelected] = useState(() => {
    const requested = new URLSearchParams(location.search).get('puesto')
    return requested && canVisitIsland(world, requested, completed) ? requested : rooms[0].id
  })
  const [journey, setJourney] = useState<{ from: string; to: string } | null>(null)
  const [pose, setPose] = useState(() => ({ ...stationPosition(selected), direction: 1, frame: 1, progress: 0 }))
  const [notice, setNotice] = useState('')
  const [space, setSpace] = useState<MapSpace>()
  const current = rooms.find(({ id }) => id === selected)!
  const lock = roomLock(world, selected, completed)
  const finished = rooms.filter(({ id }) => completed.includes(id)).length
  const link = `/play/${world.id}/${selected}`
  const view = space && mapViewport(space, pose, selected, journey ? { to: journey.to, progress: pose.progress } : undefined)

  function enterStation(id: string) {
    const reason = roomLock(world, id, completed)
    if (reason) setNotice(reason)
    else location.assign(`/play/${world.id}/${id}`)
  }

  function startJourney(from: string, to: string, focusMarker: boolean) {
    if (!canVisitIsland(world, to, completed)) {
      setNotice(`Paso a ${to} cerrado. ${roomLock(world, to, completed)}`)
      return
    }
    if (to === from) return
    setNotice('')
    focusOnArrival.current = focusMarker
    if (focusMarker) scene.current?.focus({ preventScroll: true })
    setPose((previous) => ({ ...previous, progress: 0 }))
    setJourney({ from, to })
  }

  const arrive = useEffectEvent((id: string) => {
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
  })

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
    if (!journey) return
    const { from, to } = journey
    const points = routePoints(from, to)
    const lengths = points.slice(1).map(({ x, y }, i) => Math.hypot(x - points[i].x, y - points[i].y))
    const total = lengths.reduce((sum, length) => sum + length, 0)
    const duration = Math.min(630, Math.max(240, total * 3.5))
    const start = performance.now()
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = requestAnimationFrame(animate)
    function animate(now: number) {
      const progress = reduced ? 1 : Math.min(1, (now - start) / duration)
      let distance = total * progress
      let segment = 0
      while (distance > lengths[segment] && segment < lengths.length - 1) distance -= lengths[segment++]
      const a = points[segment]
      const b = points[segment + 1]
      const t = Math.min(1, distance / lengths[segment])
      const dx = b.x - a.x
      const dy = b.y - a.y
      const direction = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 2) : (dy > 0 ? 1 : 3)
      setPose({
        x: a.x + dx * t, y: a.y + dy * t, direction, progress,
        frame: progress < 1 ? [0, 1, 2, 1][Math.floor((now - start) / 87) % 4] : 1,
      })
      if (progress < 1) frame = requestAnimationFrame(animate)
      else arrive(to)
    }
    return () => cancelAnimationFrame(frame)
  }, [journey])

  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(''), 3600)
    return () => window.clearTimeout(timeout)
  }, [notice])

  function move(direction: Direction, focusMarker = false) {
    if (journey) {
      pending.current ??= direction
      return
    }
    const id = nextStation(selected, direction)
    if (id) startJourney(selected, id, focusMarker)
  }

  function handleKey(event: KeyboardEvent) {
    if (event.defaultPrevented || event.repeat || event.metaKey || event.ctrlKey || event.altKey || document.querySelector('dialog[open]')) return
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
    </header>

    <section className="cartridge-scene" aria-label="Mapa de exploración" tabIndex={0} ref={scene}>
      {space && view && <>
        <div className="cartridge-raster" style={{ width: view.width * view.scale }}>
          <PixelCanvas width={view.width} height={view.height} label="Tres islas conectadas por puentes."
            draw={(ctx) => drawOverworld(ctx, avatar, pose, view)} />
        </div>
        {world.islands.map(({ id, name }) => <div key={id} className={`island-label island-${id}`}
          style={projectMapPoint(islandLabels[id - 1], view)}><b>0{id}</b><span>{name}</span></div>)}
        {rooms.map((room) => {
          const locked = Boolean(roomLock(world, room.id, completed))
          const done = completed.includes(room.id)
          const active = !journey && selected === room.id
          const position = projectMapPoint(nodes[room.id], view)
          const visible = position.left >= 17 && position.left <= space.width - 17 &&
            position.top >= space.top + 12 && position.top <= space.bottom - 17
          return <button key={room.id} id={`station-${room.id}`} type="button" data-map-control="" data-station={room.id}
            style={position} tabIndex={visible ? 0 : -1}
            className={`cartridge-node ${done ? 'done' : locked ? 'locked' : 'open'}`} aria-current={active ? 'location' : undefined}
            aria-label={`${room.id} ${room.name}${done ? ' (completada)' : locked ? ' (bloqueada)' : ''}`}
            onClick={() => !journey && startJourney(selected, room.id, true)}>
            {locked ? <Lock aria-hidden="true" /> : done ? <Check aria-hidden="true" /> : <span>{room.id}</span>}
          </button>
        })}
      </>}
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
          ? <button className="button station-entry" type="button" onClick={() => setNotice(lock)}>Entrar a la sala <Lock aria-hidden="true" /></button>
          : <a className="button station-entry primary" href={link}>Entrar a la sala <span aria-hidden="true">↵</span></a>}
      </aside>
      <p className="cartridge-notice" role="status">{notice}</p>
    </div>
    <p className="sr-only" aria-live="polite" aria-atomic="true">Puesto {selected}: {current.name}. {current.objective}</p>
  </main>
}
