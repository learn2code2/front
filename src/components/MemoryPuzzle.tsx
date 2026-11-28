import { useDraggable, useDroppable } from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import type { CSSProperties } from 'react'

export interface MemoryBoard {
  source: number[]
  slots: (number | null)[]
  selected: number | null
  select: (id: number) => void
  activateSlot: (index: number) => void
}

function Cube({ id, value, selected, onSelect }: { id: number; value: number; selected: boolean; onSelect: () => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: `cube:${id}` })
  return <button type="button" ref={setNodeRef} {...attributes} {...listeners} aria-label={`Cubo ${value}`}
    aria-pressed={selected} className={`memory-cube ${selected ? 'picked' : ''}`} onClick={onSelect}
    style={{ transform: CSS.Translate.toString(transform), zIndex: isDragging ? 10 : undefined }}>{value}</button>
}

export function MemoryRack({ board }: { board: MemoryBoard }) {
  return <>
    <div className="memory-source">datos = [{board.source.join(', ')}]</div>
    <div className="memory-rack" role="group" aria-label="Cubos de memoria">
      {board.source.map((value, id) => board.slots.includes(id) ? <span key={id} className="rack-empty" aria-hidden="true" />
        : <Cube key={id} id={id} value={value} selected={board.selected === id} onSelect={() => board.select(id)} />)}
    </div>
    <p>Arrastra un cubo al escenario o selecciónalo y pulsa una casilla. Pulsa un cubo colocado para recuperarlo.</p>
  </>
}

export function MemorySlot({ index, value, style, onActivate }: {
  index: number; value: number | null; style: CSSProperties; onActivate: () => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `slot:${index}` })
  return <button type="button" ref={setNodeRef} style={style} onClick={onActivate}
    className={`memory-slot${isOver ? ' over' : ''}${value !== null ? ' filled' : ''}`}
    aria-label={`Casilla ${index}: ${value ?? 'vacía'}`}>{value ?? '+'}</button>
}
