import { useState } from 'react'
import { closestCenter, DndContext, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { arrayMove, SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowDown, ArrowUp, Check, GripVertical } from 'lucide-react'
import { checkProgram } from '../game/program.ts'
import type { Puzzle } from '../types/world.ts'

function Line({ id, text, first, last, move }: {
  id: number; text: string; first: boolean; last: boolean; move: (offset: number) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id })
  return <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}>
    <button type="button" className="drag-handle" {...attributes} {...listeners} tabIndex={-1} aria-label="Arrastrar línea"><GripVertical size={15} /></button>
    <code>{text}</code>
    <button type="button" aria-label={`Subir línea: ${text.trim()}`} disabled={first} onClick={() => move(-1)}><ArrowUp size={14} /></button>
    <button type="button" aria-label={`Bajar línea: ${text.trim()}`} disabled={last} onClick={() => move(1)}><ArrowDown size={14} /></button>
  </li>
}

export function Choice({ options, value, select, name }: {
  options: string[]; value: number | null; select: (value: number) => void; name: string
}) {
  return <div className="choices" role="radiogroup" aria-label={name}>
    {options.map((option, i) => <label key={i} className={value === i ? 'selected' : ''}>
      <input type="radio" name={name} checked={value === i} onChange={() => select(i)} /><span>{option}</span>
    </label>)}
  </div>
}

export function PuzzlePanel({ puzzle, values, exam, onSolved }: {
  puzzle: Puzzle; values: number[]; exam: boolean; onSolved: () => void
}) {
  const [selection, setSelection] = useState<number | null>(null)
  const [order, setOrder] = useState(() => puzzle.type === 'blocks' ? puzzle.lines.map((_, i) => i) : [])
  const [code, setCode] = useState(puzzle.type === 'code' ? puzzle.starter : '')
  const [error, setError] = useState('')
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

  function check() {
    let failure: string | null
    switch (puzzle.type) {
      case 'quiz':
        failure = selection === puzzle.answer ? null : 'No es el valor que produce este programa.'
        break
      case 'operator':
        failure = selection !== null && puzzle.options[selection] === puzzle.answer ? null
          : 'Revisa si tu condición excluye el índice datos.length.'
        break
      case 'blocks':
        failure = order.every((id, i) => id === puzzle.order[i]) ? null
          : 'El orden todavía no es correcto. ¿Dónde se declara total?'
        break
      case 'code':
        failure = checkProgram(code, puzzle.concept, values, exam)
        break
    }
    setError(failure ?? '')
    if (!failure) onSolved()
  }

  return <div className="puzzle">
    <p>{puzzle.prompt}</p>
    {puzzle.type === 'quiz' && <Choice options={puzzle.options} value={selection} select={setSelection} name="Respuesta" />}
    {puzzle.type === 'operator' && <>
      <div className="code-inline"><code>{puzzle.before}<mark>{selection === null ? '?' : puzzle.options[selection]}</mark>{puzzle.after}</code></div>
      <Choice options={puzzle.options} value={selection} select={setSelection} name="Operador" />
    </>}
    {puzzle.type === 'blocks' && <DndContext sensors={sensors} collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (over && active.id !== over.id) setOrder((ids) => arrayMove(ids, ids.indexOf(Number(active.id)), ids.indexOf(Number(over.id))))
      }}>
      <SortableContext items={order} strategy={verticalListSortingStrategy}>
        <ol className="block-list">{order.map((id, i) => <Line key={id} id={id} text={puzzle.lines[id]} first={!i}
          last={i === order.length - 1} move={(offset) => setOrder((ids) => arrayMove(ids, i, i + offset))} />)}</ol>
      </SortableContext>
    </DndContext>}
    {puzzle.type === 'code' && <>
      <label className="editor-label" htmlFor="student-code">Tu código <span>JavaScript · subconjunto didáctico</span></label>
      <textarea id="student-code" className="code-editor" value={code} maxLength={3000}
        spellCheck={false} autoCapitalize="off" onChange={(event) => setCode(event.target.value)} rows={6} />
    </>}
    {error && <div className="error" role="alert">{error}</div>}
    <button type="button" className="button primary" disabled={((puzzle.type === 'operator' || puzzle.type === 'quiz') && selection === null)
      || (puzzle.type === 'code' && !code.trim())} onClick={check}><Check size={16} />{exam ? 'Entregar examen' : 'Comprobar'}</button>
  </div>
}
