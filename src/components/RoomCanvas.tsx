import { useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { ArrowLeft, ArrowRight, Check, Key, Reload } from 'pixelarticons/react'
import { PixelCanvas } from './PixelCanvas.tsx'
import { MemorySlot } from './MemoryPuzzle.tsx'
import type { MemoryBoard } from './MemoryPuzzle.tsx'
import type { Step } from '../game/program.ts'
import type { Avatar } from '../game/avatar.ts'
import { chestY, drawRoom, memoryX, memoryY, roomHeight, roomHitTest, roomWidth, tileWidth } from '../game/roomArt.ts'
import type { RoomFocus } from '../game/roomArt.ts'
import type { RoomKind } from '../types/world.ts'

export interface DataTransfer {
  id: number
  label: string
  fromTile: number
}

const scenery: Record<RoomKind, [string, string]> = {
  theory: ['Archivo de memoria', 'El suelo guarda los datos; los cofres, el estado.'],
  practice: ['Taller de puentes', 'Trabaja sobre el array y prueba cómo cambia.'],
  exam: ['Sala del faro', 'Entrega tu solución para completar la isla.'],
}

export function RoomCanvas({
  avatar, kind, objective, values, position, direction, walkFrame, fallen, step, opened, inspected,
  highlight, pulse, transfer, onMove, onInspect, onReset, onHover, memory,
}: {
  avatar: Avatar
  kind: RoomKind; objective: string; values: number[]; position: number; direction: number; walkFrame: number
  fallen: boolean; step: Step | null; opened: string | null; inspected: string[]
  highlight: RoomFocus; pulse: 'i' | 'total' | 'data' | null; transfer: DataTransfer | null
  memory: MemoryBoard | null
  onMove: (position: number) => void; onInspect: (name: 'i' | 'total') => void
  onReset: () => void; onHover: (target: RoomFocus) => void
}) {
  const viewport = useRef<HTMLDivElement>(null)
  const [stageWidth, setStageWidth] = useState<number | null>(null)
  const allowInspect = kind !== 'exam'
  const start = memoryX(values.length)
  const currentIndex = step?.index ?? position
  const validIndex = currentIndex >= 0 && currentIndex < values.length
  const dataValue = validIndex ? values[currentIndex] : '—'
  const totalValue = step?.total ?? 0
  const dataHighlighted = highlight === 'data' || (typeof highlight === 'object' && highlight !== null)

  useLayoutEffect(() => {
    const host = viewport.current
    if (!host) return
    function measure() {
      if (!host) return
      const { width, height } = host.getBoundingClientRect()
      if (width <= 0 || height <= 0) return
      const scale = Math.max(1, Math.floor(Math.min(width / roomWidth, height / roomHeight)))
      setStageWidth(Math.min(Math.floor(width), roomWidth * scale))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(host)
    return () => observer.disconnect()
  }, [])

  const particleStyle = transfer ? ({
    '--from-x': `${(start + (transfer.fromTile + .5) * tileWidth) / roomWidth * 100}%`,
    '--from-y': `${(memoryY + 4) / roomHeight * 100}%`,
    '--to-x': `${(start + (values.length - .5) * tileWidth) / roomWidth * 100}%`,
    '--to-y': `${(chestY - 6) / roomHeight * 100}%`,
  } as CSSProperties) : undefined

  return <section className="room-stage" aria-label="Escenario interactivo">
    <div className="room-stage-bar">
      <div className="room-stage-meta">
        <h2>{scenery[kind][0]}</h2>
        <p>{objective}</p>
      </div>
      <span className="room-array-chip">ARRAY [{values.length}]</span>
    </div>

    <div className="room-stage-viewport" ref={viewport}>
      <div className="room-canvas-wrap" style={stageWidth ? { width: `${stageWidth}px` } : undefined}
        onMouseLeave={() => onHover(null)}
        onMouseMove={(event) => {
          if (memory || fallen) return
          const canvas = event.currentTarget.querySelector('canvas')
          if (!canvas) return
          const bounds = canvas.getBoundingClientRect()
          const x = (event.clientX - bounds.left) / bounds.width * roomWidth
          const y = (event.clientY - bounds.top) / bounds.height * roomHeight
          onHover(roomHitTest(x, y, values.length, allowInspect))
        }}>
        <PixelCanvas width={roomWidth} height={roomHeight} label={`Array: ${values.join(', ')}. Posición del personaje: ${position}.`}
          draw={(ctx) => drawRoom(ctx, avatar, {
            kind, values, pos: position, direction, frame: walkFrame,
            active: step?.index ?? null, opened, fallen, rebuilding: Boolean(memory), highlight, pulse,
          })}
          onClick={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect()
            const x = (event.clientX - bounds.left) / bounds.width * roomWidth
            const y = (event.clientY - bounds.top) / bounds.height * roomHeight
            if (y < chestY - 14 || y > memoryY + 41 || memory) return
            const index = Math.floor((x - start) / tileWidth)
            onMove(Math.max(-1, Math.min(values.length, index)))
            if (allowInspect && y < memoryY - 2) {
              if (index === 0) onInspect('i')
              if (index === values.length - 1) onInspect('total')
            }
          }} />
        {transfer && !memory && <span key={transfer.id} className="data-particle" style={particleStyle} aria-hidden="true">{transfer.label}</span>}
        {memory && memory.slots.map((id, index) => <MemorySlot key={index} index={index}
          value={id === null ? null : memory.source[id]} onActivate={() => memory.activateSlot(index)}
          style={{ left: `${(start + index * tileWidth + 1) / roomWidth * 100}%`,
            top: `${memoryY / roomHeight * 100}%`, width: `${(tileWidth - 2) / roomWidth * 100}%`,
            height: `${26 / roomHeight * 100}%` }} />)}
        {fallen && <div className="fall-notice" role="status"><strong>IndexOutOfBounds</strong><span>Fuera del array no hay suelo.</span>
          <button type="button" className="button" onClick={onReset}><Reload aria-hidden="true" /> Volver al array</button></div>}
      </div>
    </div>

    <div className="room-hud">
      <div className="room-registers-bar">
        {memory ? <span className="bridge-hint">Coloca un cubo distinto en cada casilla del puente.</span> : <>
          <div className="move-buttons">
            <button type="button" aria-label="Mover a la izquierda" onClick={() => onMove(position - 1)}><ArrowLeft aria-hidden="true" /></button>
            <button type="button" aria-label="Mover a la derecha" onClick={() => onMove(position + 1)}><ArrowRight aria-hidden="true" /></button>
            <span className="move-keys"><kbd>A</kbd><kbd>D</kbd></span>
          </div>
          {allowInspect && <div className="register-rack" role="group" aria-label="Registros de memoria">
            <button type="button" aria-label="Cofre i"
              className={`register-cell register-button${opened === 'i' ? ' selected' : ''}${highlight === 'i' ? ' lit' : ''}${pulse === 'i' ? ' pop' : ''}`}
              onClick={() => onInspect('i')} onMouseEnter={() => onHover('i')} onMouseLeave={() => onHover(null)}>
              <Key aria-hidden="true" />
              <span className="reg-name">i</span>
              <span className="reg-eq">=</span>
              <strong className="reg-val">{currentIndex}</strong>
              {inspected.includes('i') && <Check className="reg-check" aria-hidden="true" />}
            </button>
            <div className={`register-cell register-data${dataHighlighted ? ' lit' : ''}${pulse === 'data' ? ' pop' : ''}`}
              onMouseEnter={() => onHover('data')} onMouseLeave={() => onHover(null)}>
              <span className="reg-name">datos[i]</span>
              <span className="reg-eq">=</span>
              <strong className="reg-val">{dataValue}</strong>
            </div>
            <button type="button" aria-label="Cofre total"
              className={`register-cell register-button${opened === 'total' ? ' selected' : ''}${highlight === 'total' ? ' lit' : ''}${pulse === 'total' ? ' pop' : ''}`}
              onClick={() => onInspect('total')} onMouseEnter={() => onHover('total')} onMouseLeave={() => onHover(null)}>
              <Key aria-hidden="true" />
              <span className="reg-name">total</span>
              <span className="reg-eq">=</span>
              <strong className="reg-val">{totalValue}</strong>
              {inspected.includes('total') && <Check className="reg-check" aria-hidden="true" />}
            </button>
          </div>}
        </>}
      </div>
      {opened && allowInspect && !memory
        ? <div className="room-readout chest-readout" role="status">
          <code>{opened} = {opened === 'i' ? currentIndex : totalValue}</code>
          <span>{opened === 'i' ? 'Posición que está leyendo el programa.' : 'Resultado que se ha acumulado hasta ahora.'}</span>
        </div>
        : <p className="room-readout room-caption">{scenery[kind][1]}</p>}
    </div>
  </section>
}
