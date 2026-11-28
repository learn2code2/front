import { ArrowLeft, ArrowRight, Key, Reload } from 'pixelarticons/react'
import { PixelCanvas } from './PixelCanvas.tsx'
import { MemorySlot } from './MemoryPuzzle.tsx'
import type { MemoryBoard } from './MemoryPuzzle.tsx'
import type { Step } from '../game/program.ts'
import type { Avatar } from '../game/avatar.ts'
import { drawRoom, memoryX, memoryY, roomHeight, roomWidth, tileWidth } from '../game/roomArt.ts'
import type { RoomKind } from '../types/world.ts'

const scenery: Record<RoomKind, [string, string]> = {
  theory: ['Archivo de memoria', 'El suelo guarda los datos; los cofres, el estado.'],
  practice: ['Taller de puentes', 'Trabaja sobre el array y prueba cómo cambia.'],
  exam: ['Sala del faro', 'Entrega tu solución para completar la isla.'],
}

export function RoomCanvas({ avatar, kind, values, position, direction, fallen, step, opened, onMove, onInspect, onReset, memory }: {
  avatar: Avatar
  kind: RoomKind; values: number[]; position: number; direction: number; fallen: boolean
  step: Step | null; opened: string | null; memory: MemoryBoard | null
  onMove: (position: number) => void; onInspect: (name: 'i' | 'total') => void; onReset: () => void
}) {
  const allowInspect = kind !== 'exam'
  return <section className="panel room-scene" aria-label="Escenario interactivo">
    <div className="room-title"><h2>{scenery[kind][0]}</h2><span className="chip">ARRAY [{values.length}]</span></div>
    <div className="room-canvas-wrap">
      <PixelCanvas width={roomWidth} height={roomHeight} label={`Array: ${values.join(', ')}. Posición del personaje: ${position}.`}
        draw={(ctx) => drawRoom(ctx, avatar, {
          kind, values, pos: position, direction, active: step?.index ?? null, opened, fallen, rebuilding: Boolean(memory),
        })}
        onClick={(event) => {
          const bounds = event.currentTarget.getBoundingClientRect()
          const x = (event.clientX - bounds.left) / bounds.width * roomWidth
          const y = (event.clientY - bounds.top) / bounds.height * roomHeight
          if (y < 124 || y > 199 || memory) return
          const index = Math.floor((x - memoryX(values.length)) / tileWidth)
          onMove(Math.max(-1, Math.min(values.length, index)))
          if (allowInspect && y < 147) {
            if (index === 0) onInspect('i')
            if (index === values.length - 1) onInspect('total')
          }
        }} />
      {memory && memory.slots.map((id, index) => <MemorySlot key={index} index={index}
        value={id === null ? null : memory.source[id]} onActivate={() => memory.activateSlot(index)}
        style={{ left: `${(memoryX(values.length) + index * tileWidth + 1) / roomWidth * 100}%`,
          top: `${memoryY / roomHeight * 100}%`, width: `${(tileWidth - 2) / roomWidth * 100}%`,
          height: `${26 / roomHeight * 100}%` }} />)}
      {fallen && <div className="fall-notice" role="status"><strong>IndexOutOfBounds</strong><span>Fuera del array no hay suelo.</span>
        <button className="button" onClick={onReset}><Reload aria-hidden="true" /> Volver al array</button></div>}
    </div>
    <div className="room-controls">
      {memory ? <span>Coloca un cubo distinto en cada casilla del puente.</span> : <>
        <div className="move-buttons"><button type="button" aria-label="Mover a la izquierda" onClick={() => onMove(position - 1)}><ArrowLeft aria-hidden="true" /></button>
          <button type="button" aria-label="Mover a la derecha" onClick={() => onMove(position + 1)}><ArrowRight aria-hidden="true" /></button><span>o <kbd>A</kbd> <kbd>D</kbd></span></div>
        {allowInspect && <div className="chest-buttons">
          <button type="button" className={opened === 'i' ? 'selected' : ''} onClick={() => onInspect('i')}><Key aria-hidden="true" /> Cofre <code>i</code></button>
          <button type="button" className={opened === 'total' ? 'selected' : ''} onClick={() => onInspect('total')}><Key aria-hidden="true" /> Cofre <code>total</code></button>
        </div>}
      </>}
    </div>
    {opened && allowInspect && !memory ? <div className="chest-readout" role="status"><code>{opened} = {opened === 'i' ? (step?.index ?? position) : (step?.total ?? 0)}</code>
      <span>{opened === 'i' ? 'Posición que está leyendo el programa.' : 'Resultado que se ha acumulado hasta ahora.'}</span></div>
      : <p className="room-caption">{scenery[kind][1]}</p>}
  </section>
}
