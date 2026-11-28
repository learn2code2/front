import { useEffect, useState } from 'react'
import { ArrowRight, Check, ChevronRight, Compass, Gamepad2, LockKeyhole, MapPinned } from 'lucide-react'
import { PixelCanvas } from '../components/PixelCanvas.tsx'
import { canWalk, drawOverworld, mapHeight, mapWidth, nodes, spawn } from '../game/overworldArt.ts'
import { isUnlocked, kindLabel } from '../game/worlds.ts'
import type { World } from '../types/world.ts'

const movement: Record<string, [number, number]> = {
  arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1],
  arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0],
}

export function OverworldMap({ world, completed }: { world: World; completed: string[] }) {
  const rooms = world.islands.flatMap(({ rooms }) => rooms)
  const target = rooms.find(({ id }) => !completed.includes(id))
  const [position, setPosition] = useState({ ...spawn, direction: 1, frame: 1 })
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const held = new Set<string>()
    let current = { ...spawn }
    let time = 0
    let direction = 1
    let frameId = 0
    let nearNode = -1
    const rooms = world.islands.flatMap(({ rooms }) => rooms)

    function update(now: number) {
      const dt = Math.min(now - (time || now), 40) / 1000
      time = now
      let x = 0
      let y = 0
      held.forEach((key) => { x += movement[key][0]; y += movement[key][1] })
      if (x || y) {
        x = Math.sign(x)
        y = Math.sign(y)
        const scale = dt * 83 / Math.hypot(x, y)
        const next = { x: current.x + x * scale, y: current.y + y * scale }
        direction = x < 0 ? 2 : x > 0 ? 0 : y < 0 ? 3 : 1
        const node = nodes.findIndex(({ x, y }) => Math.hypot(x - next.x, y - next.y) < 10)
        if (node >= 0) {
          const id = rooms[node].id
          if (isUnlocked(world, id, completed)) {
            location.assign(`/play/${world.id}/${id}${location.hash}`)
            return
          }
          if (node !== nearNode) setNotice(`Sala ${id} bloqueada. Completa la sala anterior para desbloquearla.`)
        } else if (canWalk(next.x, next.y)) {
          current = next
        }
        nearNode = node
        setPosition({ ...current, direction, frame: [0, 1, 2, 1][Math.floor(now / 110) % 4] })
      }
      frameId = requestAnimationFrame(update)
    }
    function down(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey
        || (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, button, a'))) return
      const key = event.key.toLowerCase()
      if (!Object.hasOwn(movement, key)) return
      event.preventDefault()
      held.add(key)
    }
    function up(event: KeyboardEvent) {
      if (held.delete(event.key.toLowerCase()) && !held.size) setPosition({ ...current, direction, frame: 1 })
    }
    function clear() {
      held.clear()
      setPosition({ ...current, direction, frame: 1 })
    }
    frameId = requestAnimationFrame(update)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    return () => {
      cancelAnimationFrame(frameId)
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', clear)
    }
  }, [world, completed])

  const link = (id: string) => `/play/${world.id}/${id}${location.hash}`
  const lockedMessage = (id: string) => setNotice(`Sala ${id} bloqueada. Completa la sala anterior para desbloquearla.`)
  const ranking = rooms.filter(({ id }) => completed.includes(id)).length

  return <main className="page">
    <div className="eyebrow"><Compass size={15} /> CAMPAÑA DE APRENDIZAJE <ChevronRight size={13} /> MUNDO 01</div>
    <div className="page-heading">
      <div><h1>{world.title}</h1><p>{world.description}</p></div>
      <div className="hero-stat"><span className="stat-dot" /><div><strong>{ranking}/{rooms.length} salas</strong><small>PROGRESO DEL MUNDO</small></div></div>
    </div>
    <div className="map-grid">
      <section className="panel map-panel" aria-label="Mapa de exploración">
        <div className="panel-heading"><div className="heading-icon"><MapPinned size={18} /></div><div><h2>Mapa de exploración</h2><p>Elige una sala o camina hasta ella.</p></div><span className="chip ml-auto">02 ISLAS</span></div>
        <div className="map-scene">
          <PixelCanvas width={mapWidth} height={mapHeight} label="Dos islas, unidas por un puente, con seis salas."
            draw={(ctx, avatar) => drawOverworld(ctx, avatar, position)} />
          <div className="map-tag">CARTA NÁUTICA <span>·</span> EPS</div>
          <div className="map-compass" aria-hidden="true">N<div>✦</div></div>
          {world.islands.map(({ id, name }) => <div key={id} className={`island-label island-${id}`}><b>ISLA 0{id}</b><span>{name}</span></div>)}
          {rooms.map((room, i) => {
            const open = isUnlocked(world, room.id, completed)
            const done = completed.includes(room.id)
            const style = { left: `${nodes[i].x / mapWidth * 100}%`, top: `${nodes[i].y / mapHeight * 100}%` }
            const label = `${room.id} ${room.name}${!open ? ' (bloqueada)' : ''}`
            const content = <>{done ? <Check size={14} /> : open ? <span>{room.id}</span> : <LockKeyhole size={13} />}</>
            return open
              ? <a key={room.id} className={`map-node ${done ? 'done' : 'open'}`} style={style} href={link(room.id)} aria-label={label}>{content}</a>
              : <button key={room.id} type="button" className="map-node locked" style={style} aria-label={label} onClick={() => lockedMessage(room.id)}>{content}</button>
          })}
          {notice && <div className="map-notice" role="status"><LockKeyhole size={15} />{notice}<button type="button" onClick={() => setNotice('')} aria-label="Cerrar aviso">×</button></div>}
        </div>
        <div className="map-footer"><span><Gamepad2 size={16} /> <kbd>WASD</kbd> / <kbd>↑ ↓ ← →</kbd> Moverse</span><span><i /> Disponible <i className="locked" /> Bloqueada</span></div>
      </section>
      <aside className="panel itinerary">
        <div className="panel-heading"><div className="heading-icon"><Compass size={18} /></div><div><h2>Cuaderno de ruta</h2><p>Una sala a la vez.</p></div></div>
        <div className="itinerary-body">
          {world.islands.map((island) => <section key={island.id}>
            <div className="eyebrow">ISLA 0{island.id} <span className="rule" /></div>
            <h3>{island.name}</h3>
            {island.rooms.map((room) => {
              const open = isUnlocked(world, room.id, completed)
              const done = completed.includes(room.id)
              const content = <><span className="room-number">{room.id}</span><span><strong>{room.name}</strong><small>{kindLabel[room.kind]}</small></span>{done ? <Check size={15} /> : open ? <ChevronRight size={15} /> : <LockKeyhole size={14} />}</>
              return open
                ? <a key={room.id} className={`itinerary-row ${target?.id === room.id ? 'current' : ''}`} href={link(room.id)}>{content}</a>
                : <button key={room.id} type="button" className="itinerary-row locked" onClick={() => lockedMessage(room.id)}>{content}</button>
            })}
          </section>)}
          {target ? <a className="button primary w-full" href={link(target.id)}>Continuar exploración <ArrowRight size={17} /></a>
            : <div className="success"><Check size={17} /> Archipiélago completado</div>}
        </div>
      </aside>
    </div>
  </main>
}
