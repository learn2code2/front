import { useEffect, useEffectEvent, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, BookOpen, Check, Compass, Flag, Keyboard, Lock, Trophy } from 'pixelarticons/react'
import { PixelCanvas } from '../components/PixelCanvas.tsx'
import type { Avatar } from '../game/avatar.ts'
import { nextStation } from '../game/mapRoutes.ts'
import type { Direction } from '../game/mapRoutes.ts'
import { drawOverworld, mapHeight, mapWidth, nodes, routePoints, stationPosition } from '../game/overworldArt.ts'
import { canVisitIsland, kindLabel, roomLock } from '../game/worlds.ts'
import type { World } from '../types/world.ts'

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

export function OverworldMap({ world, completed, avatar }: { world: World; completed: string[]; avatar: Avatar }) {
  const rooms = world.islands.flatMap(({ rooms }) => rooms)
  const [selected, setSelected] = useState(() => {
    const requested = new URLSearchParams(location.search).get('puesto')
    return requested && canVisitIsland(world, requested, completed) ? requested : rooms[0].id
  })
  const [journey, setJourney] = useState<{ from: string; to: string } | null>(null)
  const [pose, setPose] = useState(() => ({ ...stationPosition(selected), direction: 1, frame: 1 }))
  const [notice, setNotice] = useState('')
  const current = rooms.find(({ id }) => id === selected)!
  const island = world.islands.find(({ rooms }) => rooms.includes(current))!
  const lock = roomLock(world, selected, completed)
  const finished = rooms.filter(({ id }) => completed.includes(id)).length
  const link = `/play/${world.id}/${selected}`

  useEffect(() => {
    if (!journey) return
    const points = routePoints(journey.from, journey.to)
    const lengths = points.slice(1).map(({ x, y }, i) => Math.hypot(x - points[i].x, y - points[i].y))
    const total = lengths.reduce((sum, length) => sum + length, 0)
    const duration = Math.min(630, Math.max(240, total * 3.5))
    const start = performance.now()
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0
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
      setPose({ x: a.x + dx * t, y: a.y + dy * t, direction, frame: progress < 1 ? [0, 1, 2, 1][Math.floor((now - start) / 87) % 4] : 1 })
      if (progress < 1) frame = requestAnimationFrame(animate)
    }
    frame = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(frame)
  }, [journey])

  function choose(id: string, focusStation = false) {
    if (!canVisitIsland(world, id, completed)) {
      setNotice(`Paso a ${id} cerrado. ${roomLock(world, id, completed)}`)
      return
    }
    setNotice('')
    if (id === selected) return
    setJourney({ from: selected, to: id })
    setSelected(id)
    if (focusStation) document.getElementById(`station-${id}`)?.focus({ preventScroll: true })
    const url = new URL(location.href)
    url.searchParams.set('puesto', id)
    history.replaceState(null, '', url)
  }

  function handleKey(event: KeyboardEvent) {
    if (event.defaultPrevented || event.repeat || event.metaKey || event.ctrlKey || event.altKey || document.querySelector('dialog[open]')) return
    const element = event.target instanceof HTMLElement ? event.target : null
    const key = event.key.toLowerCase()
    const direction = Object.hasOwn(keys, key) ? keys[key] : undefined
    const interactive = element?.closest('input, textarea, select, button, a')
    const focusedStation = interactive?.getAttribute('data-station')
    if (direction && (!interactive || interactive.hasAttribute('data-map-control'))) {
      event.preventDefault()
      const id = nextStation(selected, direction)
      if (id) choose(id, Boolean(focusedStation))
    } else if (event.key === 'Enter' && (!interactive || focusedStation)) {
      event.preventDefault()
      if (focusedStation && focusedStation !== selected) choose(focusedStation)
      else if (lock) setNotice(lock)
      else location.assign(link)
    }
  }

  const onMapKey = useEffectEvent(handleKey)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => onMapKey(event)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return <main className="page map-page" onKeyDown={(event) => handleKey(event.nativeEvent)}>
    <div className="page-heading map-heading">
      <div><div className="eyebrow">CARTUCHO 01 <span /> BUCLES Y ARRAYS</div><h1>{world.title}</h1></div>
      <div className="map-progress">
        <span>{finished}/{rooms.length} salas</span>
        <div aria-hidden="true">{rooms.map(({ id }) => <i key={id} className={completed.includes(id) ? 'filled' : ''} />)}</div>
      </div>
    </div>
    <div className="navigation-deck">
      <section className="map-panel" aria-label="Mapa de exploración" tabIndex={0}>
        <div className="map-ribbon"><span><Compass aria-hidden="true" /> Carta de navegación</span><span>03 ISLAS · 09 PUESTOS</span></div>
        <div className="map-scene">
          <PixelCanvas width={mapWidth} height={mapHeight} label="Tres islas conectadas por puentes."
            draw={(ctx) => drawOverworld(ctx, avatar, pose)} />
          <div className="chart-key" aria-hidden="true"><Compass /><span>N</span></div>
          {world.islands.map(({ id, name }) => <div key={id} className={`island-label island-${id}`}><b>0{id}</b><span>{name}</span></div>)}
          {rooms.map((room) => {
            const locked = Boolean(roomLock(world, room.id, completed))
            const done = completed.includes(room.id)
            const { x, y } = nodes[room.id]
            const Icon = done ? Check : locked ? Lock : room.kind === 'exam' ? Flag : BookOpen
            return <button key={room.id} id={`station-${room.id}`} type="button" data-map-control="" data-station={room.id}
              style={{ left: `${x / mapWidth * 100}%`, top: `${y / mapHeight * 100}%` }}
              className={`map-node ${done ? 'done' : locked ? 'locked' : 'open'}`} aria-current={selected === room.id ? 'location' : undefined}
              aria-label={`${room.id} ${room.name}${locked ? ' (bloqueada)' : ''}`} onClick={() => choose(room.id)}>
              {selected === room.id ? <span>{room.id}</span> : <Icon aria-hidden="true" />}
            </button>
          })}
        </div>
        <div className="map-footer"><span><Keyboard aria-hidden="true" /> <kbd>WASD</kbd> / <kbd>↑ ↓ ← →</kbd> Un puesto por pulsación</span>
          <span><i /> Abierto <i className="locked" /> Cerrado</span></div>
      </section>
      <aside className="navigation-console" aria-label="Control del mapa">
        <div className="console-header"><span>PUESTO {selected}</span><span>{kindLabel[current.kind]}</span></div>
        <div className="console-room" aria-live="polite"><span>{island.name}</span><h2>{current.name}</h2><p>{current.objective}</p></div>
        <ul className="console-stamps" aria-label="Puestos de esta isla">
          {island.rooms.map((room) => <li key={room.id}>
            <button type="button" data-map-control="" data-station={room.id} aria-current={selected === room.id ? 'location' : undefined}
              onClick={() => choose(room.id)}>
              <span>{room.kind === 'exam' ? 'Faro' : room.kind === 'practice' ? 'Taller' : 'Teoría'}</span>
              {completed.includes(room.id) ? <Check aria-label="Completado" /> : roomLock(world, room.id, completed) ? <Lock aria-label="Cerrado" /> : <span>{room.id}</span>}
            </button>
          </li>)}
        </ul>
        {lock ? <p className="console-lock"><Lock aria-hidden="true" /> {lock}</p>
          : <a className="button primary enter-station" href={link}>Entrar a la sala <span>↵</span></a>}
        <p className="navigation-note" role="status">{notice}</p>
        <div className="direction-pad" aria-label="Moverse por el mapa">
          {controls.map(({ direction, icon: Icon, label }) => {
            const id = nextStation(selected, direction)
            return <button key={direction} type="button" data-map-control="" data-direction={direction}
              aria-label={id ? `${label}: ir a ${id}` : `${label}: sin ruta`} disabled={!id} onClick={() => id && choose(id)}>
              <Icon aria-hidden="true" />
            </button>
          })}
        </div>
        <small>Selecciona un puesto y pulsa Entrar.</small>
      </aside>
    </div>
    <div className="island-board" aria-label="Progreso por isla">
      {world.islands.map(({ id, name, rooms }) => <section key={id}>
        <span className="island-number">0{id}</span><div><h2>{name}</h2>
          <p>{rooms.filter(({ id }) => completed.includes(id)).length}/{rooms.length} salas</p></div>
        {rooms.every(({ id }) => completed.includes(id)) && <Check aria-hidden="true" />}
      </section>)}
    </div>
    {finished === rooms.length && <div className="campaign-finish"><Trophy aria-hidden="true" /> Expedición completada</div>}
  </main>
}
