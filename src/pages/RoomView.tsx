import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronRight, Code2, Flag, Play, RotateCcw } from 'lucide-react'
import { Choice, PuzzlePanel } from '../components/PuzzlePanel.tsx'
import { RoomCanvas } from '../components/RoomCanvas.tsx'
import { runProgram } from '../game/program.ts'
import { expected, kindLabel } from '../game/worlds.ts'
import type { Puzzle, Room } from '../types/world.ts'

const phases = ['Predecir', 'Ejecutar', 'Investigar', 'Modificar']
const theoryTask: Puzzle = {
  type: 'operator', prompt: 'Si cambiaras la condición del bucle, ¿qué operador mantiene todos los accesos dentro del array?',
  before: 'i ', after: ' datos.length', options: ['<=', '<', '==='], answer: '<',
}

export function RoomView({ room, mapLink, nextLink, onComplete }: {
  room: Room; mapLink: string; nextLink?: string; onComplete: () => void
}) {
  const [phase, setPhase] = useState(0)
  const [available, setAvailable] = useState(0)
  const [position, setPosition] = useState(0)
  const [direction, setDirection] = useState(1)
  const [fallen, setFallen] = useState(false)
  const [opened, setOpened] = useState<'i' | 'total' | null>(null)
  const [inspected, setInspected] = useState<string[]>([])
  const [prediction, setPrediction] = useState<number | null>(null)
  const [cursor, setCursor] = useState(-1)
  const [running, setRunning] = useState(false)
  const [puzzleIndex, setPuzzleIndex] = useState(0)
  const [solved, setSolved] = useState(false)
  const [error, setError] = useState('')
  const exam = room.kind === 'exam'
  const [trace] = useState(() => exam ? [] : runProgram(room.code, room.values, true).steps)
  const step = cursor >= 0 ? trace[cursor] : null
  const finished = cursor >= 0 && cursor === trace.length - 1
  const result = expected(room.concept, room.values)
  const quiz = room.kind === 'theory' && room.puzzles[0]?.type === 'quiz' ? room.puzzles[0] : null
  const options = quiz?.options ?? ['0', String(result), String(result + 1)]
  const puzzles = room.kind === 'theory' ? [theoryTask] : room.puzzles

  useEffect(() => {
    if (!running || phase !== 1 || finished) return
    const timer = window.setTimeout(() => {
      const next = cursor + 1
      setCursor(next)
      const i = trace[next]?.index
      if (i != null && i >= 0 && i < room.values.length) {
        setPosition(i); setDirection(0); setFallen(false)
      }
      if (next === trace.length - 1) setRunning(false)
    }, 190)
    return () => window.clearTimeout(timer)
  }, [running, phase, finished, cursor, trace, room.values.length])

  function move(next: number) {
    if (fallen) return
    setDirection(next < position ? 2 : next > position ? 0 : direction)
    setPosition(next)
    if (next < 0 || next >= room.values.length) setFallen(true)
  }

  function inspect(name: 'i' | 'total') {
    if (exam || fallen) return
    setOpened(name)
    if (phase === 2) setInspected((previous) => previous.includes(name) ? previous : [...previous, name])
  }

  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey || fallen
        || (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, button, a'))) return
      switch (event.key.toLowerCase()) {
        case 'a': case 'arrowleft':
          event.preventDefault()
          setPosition(position - 1); setDirection(2)
          if (position === 0) setFallen(true)
          break
        case 'd': case 'arrowright':
          event.preventDefault()
          setPosition(position + 1); setDirection(0)
          if (position === room.values.length - 1) setFallen(true)
          break
        case 'e': {
          if (exam || (position !== 0 && position !== room.values.length - 1)) break
          const name = position === 0 ? 'i' : 'total'
          setOpened(name)
          if (phase === 2) setInspected((previous) => previous.includes(name) ? previous : [...previous, name])
          break
        }
      }
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  }, [position, room.values.length, phase, exam, fallen])

  function advance(next: number) {
    setRunning(false)
    setAvailable((previous) => Math.max(next, previous))
    setPhase(next)
  }

  function showStep(index: number) {
    setRunning(false)
    setCursor(index)
    const i = trace[index]?.index
    if (i != null && i >= 0 && i < room.values.length) {
      setPosition(i); setDirection(0); setFallen(false)
    }
  }

  function solvePuzzle() {
    if (puzzleIndex + 1 < puzzles.length) {
      setPuzzleIndex(puzzleIndex + 1)
      return
    }
    try {
      onComplete()
      setSolved(true)
      setError('')
    } catch {
      setError('No se pudo guardar el progreso. Comprueba el almacenamiento del navegador y vuelve a intentarlo.')
    }
  }

  return <main className="page">
    <div className="eyebrow"><a href={mapLink}><ArrowLeft size={15} /> MAPA DE ISLAS</a><ChevronRight size={13} /> SALA {room.id}</div>
    <div className="page-heading"><div><h1>{room.name}</h1><p>{room.objective}</p></div><span className="chip"><Flag size={15} /> {kindLabel[room.kind]}</span></div>
    <div className="room-grid">
      <RoomCanvas values={room.values} position={position} direction={direction} fallen={fallen} step={step} opened={opened}
        onMove={move} onInspect={inspect} allowInspect={!exam} onReset={() => {
          setPosition(position < 0 ? 0 : room.values.length - 1); setFallen(false)
        }} />
      <section className="panel learning" aria-label={exam ? 'Panel de examen' : 'Panel pedagógico PRIMM'}>
        <div className="panel-heading"><div className="heading-icon"><BookOpen size={18} /></div><div>
          <h2>{exam ? 'Evaluación final' : 'Bitácora de código'}</h2><p>{exam ? 'Escribe tu solución sin ayudas.' : 'Predecir, ejecutar, investigar y modificar.'}</p>
        </div>{!exam && <span className="chip ml-auto">PRIMM</span>}</div>
        {!exam && <nav className="phase-tabs" aria-label="Fases pedagógicas">
          {phases.map((name, i) => <button type="button" key={name} className={phase === i ? 'active' : ''}
            aria-current={phase === i ? 'step' : undefined} disabled={i > available} onClick={() => advance(i)}>
            <span>0{i + 1}</span>{name}
          </button>)}
        </nav>}
        <div className="learning-body">
          {!exam && <div className="code-view">
            <div><Code2 size={15} /> memoria.js <span>JAVASCRIPT</span></div>
            <pre>{room.code.split('\n').map((line, i) => <code key={i} className={step?.line === i + 1 ? 'active-line' : ''}>
              <span aria-hidden="true">{i + 1}</span>{line}
            </code>)}</pre>
          </div>}
          {solved ? <div className="completion"><Check size={24} /><h3>Sala completada</h3>
            <p>Tu progreso se ha guardado en este navegador.</p>
            <a className="button primary" href={nextLink ?? mapLink}>{nextLink ? 'Siguiente sala' : 'Volver al mapa'} <ArrowRight size={16} /></a>
            {nextLink && <a className="quiet-link" href={mapLink}>Ver mapa</a>}
          </div> : exam || phase === 3 ? <>
            <div className="eyebrow">{exam ? 'ENTREGA' : `RETO ${puzzleIndex + 1} / ${puzzles.length}`}</div>
            <PuzzlePanel key={puzzleIndex} puzzle={puzzles[puzzleIndex]} values={room.values} exam={exam} onSolved={solvePuzzle} />
          </> : phase === 0 ? <div className="phase-body">
            <h3>{quiz?.prompt ?? '¿Qué valor tendrá total al terminar el recorrido?'}</h3>
            <p>Haz una predicción antes de ejecutar. No pasa nada si luego resulta distinta.</p>
            <Choice options={options} value={prediction} select={setPrediction} name="Predicción" />
            <button className="button primary" disabled={prediction === null} onClick={() => advance(1)}>Guardar predicción <ArrowRight size={16} /></button>
          </div> : phase === 1 ? <div className="phase-body">
            <h3>Observa la ejecución</h3><p>Cada paso conecta una línea del código con lo que pasa en la memoria.</p>
            <div className="trace-strip"><code>i = {step?.index ?? '—'}</code><code>total = {step?.total ?? '—'}</code><span>Paso {cursor + 1}/{trace.length}</span></div>
            {finished && <div className="success" role="status">{prediction !== null && Number(options[prediction]) === result
              ? `Tu predicción coincide: total = ${result}.` : `Predijiste ${prediction === null ? '—' : options[prediction]}. El resultado fue ${result}.`}</div>}
            <div className="action-row">
              <button className="button" disabled={!finished && cursor < 0} onClick={() => showStep(-1)}><RotateCcw size={15} /> Reiniciar</button>
              {!finished && <button className="button" disabled={running} onClick={() => showStep(cursor + 1)}><Play size={15} /> Paso a paso</button>}
              <button className="button primary" onClick={() => finished ? advance(2) : setRunning(!running)}>
                {finished ? 'Ir a investigar' : running ? 'Pausar' : 'Ejecutar todo'} <ArrowRight size={16} />
              </button>
            </div>
          </div> : <div className="phase-body">
            <h3>¿Qué guarda cada cofre?</h3>
            <p>Abre los cofres <code>i</code> y <code>total</code> en la sala. Uno señala la posición y el otro conserva el resultado.</p>
            <div className="trace-strip"><span>Cofres investigados: {inspected.length}/2</span></div>
            <button className="button primary" disabled={inspected.length < 2} onClick={() => advance(3)}>Ir a modificar <ArrowRight size={16} /></button>
          </div>}
          {error && <div className="error" role="alert">{error}</div>}
        </div>
      </section>
    </div>
  </main>
}
