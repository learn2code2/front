import { useState } from 'react'
import { closestCenter, DndContext, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { arrayMove, defaultAnimateLayoutChanges, SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowDown, ArrowUp, Check, Move, Play } from 'pixelarticons/react'
import { MemoryRack } from './MemoryPuzzle.tsx'
import type { MemoryBoard } from './MemoryPuzzle.tsx'
import { checkProgram } from '../game/program.ts'
import type { Exercise } from '../types/world.ts'

function Line({ id, text, first, last, move }: {
  id: number; text: string; first: boolean; last: boolean; move: (offset: number) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id,
    animateLayoutChanges: (args) => args.isSorting && defaultAnimateLayoutChanges(args),
  })
  const category = text.trim().startsWith('let ') ? 'variable' : text.trim().startsWith('for ') || text.trim() === '}' ? 'control' : 'operation'
  return <li ref={setNodeRef} data-category={category} style={{ transform: CSS.Transform.toString(transform), transition }}>
    <button type="button" className="drag-handle" {...attributes} {...listeners} tabIndex={-1} aria-label="Arrastrar línea"><Move aria-hidden="true" /></button>
    <code>{text}</code>
    <button type="button" aria-label={`Subir línea: ${text.trim()}`} disabled={first} onClick={() => move(-1)}><ArrowUp aria-hidden="true" /></button>
    <button type="button" aria-label={`Bajar línea: ${text.trim()}`} disabled={last} onClick={() => move(1)}><ArrowDown aria-hidden="true" /></button>
  </li>
}

export function Choice({ options, value, select, name, shortcuts = false }: {
  options: string[]; value: number | null; select: (value: number) => void; name: string; shortcuts?: boolean
}) {
  return <div className="choices" role="radiogroup" aria-label={name}>
    {options.map((option, i) => <label key={i} className={`choice-card${value === i ? ' selected' : ''}`}>
      <input type="radio" name={name} aria-label={option} checked={value === i} onChange={() => select(i)} />
      {shortcuts && <kbd className="choice-key" aria-hidden="true">{i + 1}</kbd>}
      <span className="choice-value" aria-hidden="true">{option}</span>
    </label>)}
  </div>
}

export function PuzzlePanel({ puzzle, values, roomCode, exam, memory, tryFeedback, onTryInRoom, onSolved }: {
  puzzle: Exercise; values: number[]; roomCode?: string; exam: boolean; memory: MemoryBoard | null
  tryFeedback?: string; onTryInRoom?: (source: string) => void; onSolved: () => void
}) {
  const [selection, setSelection] = useState<number | null>(null)
  const [order, setOrder] = useState(() => puzzle.type === 'blocks' ? puzzle.lines.map((_, i) => i) : [])
  const [code, setCode] = useState(puzzle.type === 'code' ? puzzle.starter : '')
  const [error, setError] = useState('')
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

  function candidateSource(): string | null {
    if (puzzle.type === 'operator' && selection !== null && roomCode) {
      return roomCode.replace(/i\s*(?:<=|<|===|!==|>=|>)\s*datos\.length/, `i ${puzzle.options[selection]} datos.length`)
    }
    if (puzzle.type === 'blocks') return order.map((id) => puzzle.lines[id]).join('\n')
    if (puzzle.type === 'code' && code.trim()) return code
    return null
  }

  function check() {
    let failure: string | null
    switch (puzzle.type) {
      case 'operator':
        failure = selection !== null && puzzle.options[selection] === puzzle.answer ? null
          : 'Revisa si tu condición excluye el índice datos.length.'
        break
      case 'blocks':
        failure = order.every((id, i) => id === puzzle.order[i]) ? null
          : 'El orden todavía no es correcto. ¿Dónde se declara total?'
        break
      case 'memory':
        failure = memory?.slots.every((id, i) => id !== null && puzzle.values[id] === puzzle.values.at(-i - 1))
          ? null : 'Aún no está invertido. El primer hueco corresponde al último valor de datos.'
        break
      case 'code':
        failure = checkProgram(code, puzzle.concept, values, exam)
        break
    }
    setError(failure ?? '')
    if (!failure) onSolved()
  }

  const canTry = !exam && Boolean(onTryInRoom) && puzzle.type !== 'memory'
  const trySource = canTry ? candidateSource() : null

  return <div className="puzzle">
    <p>{puzzle.prompt}</p>
    {puzzle.type === 'operator' && <>
      <div className="code-inline"><code>{puzzle.before}<mark>{selection === null ? '?' : puzzle.options[selection]}</mark>{puzzle.after}</code></div>
      <Choice options={puzzle.options} value={selection} select={setSelection} name="Operador" />
    </>}
    {puzzle.type === 'memory' && memory && <MemoryRack board={memory} />}
    {puzzle.type === 'blocks' && <DndContext sensors={sensors} collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (over && active.id !== over.id) setOrder((ids) => arrayMove(ids, ids.indexOf(Number(active.id)), ids.indexOf(Number(over.id))))
      }}>
      <SortableContext items={order} strategy={verticalListSortingStrategy}>
        <ol className="block-list">{order.map((id, i) => <Line key={id} id={id} text={puzzle.lines[id]} first={!i}
          last={i === order.length - 1} move={(offset) => setOrder((ids) => {
            const from = ids.indexOf(id)
            const to = from + offset
            return to < 0 || to >= ids.length ? ids : arrayMove(ids, from, to)
          })} />)}</ol>
      </SortableContext>
    </DndContext>}
    {puzzle.type === 'code' && <>
      <label className="editor-label" htmlFor="student-code">Tu código <span>JavaScript · subconjunto didáctico</span></label>
      <textarea id="student-code" className="code-editor" value={code} maxLength={3000}
        spellCheck={false} autoCapitalize="off" onChange={(event) => setCode(event.target.value)} rows={6} />
    </>}
    {tryFeedback && !error && <div className="try-feedback" role="status">{tryFeedback}</div>}
    {error && <div className="error" role="alert">{error}</div>}
    <div className="action-row">
      {canTry && <button type="button" className="button" disabled={!trySource}
        onClick={() => trySource && onTryInRoom?.(trySource)}><Play aria-hidden="true" /> Probar en la sala</button>}
      <button type="button" className="button primary" disabled={(puzzle.type === 'operator' && selection === null)
        || (puzzle.type === 'memory' && memory?.slots.includes(null)) || (puzzle.type === 'code' && !code.trim())}
        onClick={check}><Check aria-hidden="true" />{exam ? 'Entregar examen' : 'Comprobar'}</button>
    </div>
  </div>
}
