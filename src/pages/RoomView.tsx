import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { DndContext, PointerSensor, pointerWithin, useSensor, useSensors } from '@dnd-kit/core'
import { ArrowLeft, ArrowRight, Check, Code, Flag, Forward, Pause, Play, Reload, Volume2, VolumeX } from 'pixelarticons/react'
import type { MemoryBoard } from '../components/MemoryPuzzle.tsx'
import { Choice, PuzzlePanel } from '../components/PuzzlePanel.tsx'
import { RoomCanvas } from '../components/RoomCanvas.tsx'
import type { DataTransfer } from '../components/RoomCanvas.tsx'
import type { Avatar } from '../game/avatar.ts'
import { playSound, saveSound, soundEnabled } from '../game/cartridgeSound.ts'
import { runProgram } from '../game/program.ts'
import type { Step } from '../game/program.ts'
import type { RoomFocus } from '../game/roomArt.ts'
import { expected, kindLabel } from '../game/worlds.ts'
import type { Room } from '../types/world.ts'
import './roomView.css'

const phases = ['Predecir', 'Ejecutar', 'Investigar', 'Modificar']
const tokenPattern = /(datos\[i\]|\btotal\b|\bi\b)/g

function tokenTarget(token: string): 'i' | 'total' | 'data' {
  if (token === 'datos[i]') return 'data'
  return token === 'total' ? 'total' : 'i'
}

function isTokenLit(target: 'i' | 'total' | 'data', highlight: RoomFocus) {
  if (target === 'data') return highlight === 'data' || (typeof highlight === 'object' && highlight !== null)
  return highlight === target
}

export function RoomView({ room, avatar, avatarControl, mapLink, frozen, onComplete }: {
  room: Room; avatar: Avatar; avatarControl: ReactNode; mapLink: string; frozen: boolean; onComplete: () => void
}) {
  const [phase, setPhase] = useState(0)
  const [available, setAvailable] = useState(0)
  const [position, setPosition] = useState(0)
  const [direction, setDirection] = useState(1)
  const [walkFrame, setWalkFrame] = useState(1)
  const [fallen, setFallen] = useState(false)
  const [opened, setOpened] = useState<'i' | 'total' | null>(null)
  const [inspected, setInspected] = useState<string[]>([])
  const [prediction, setPrediction] = useState<number | null>(null)
  const [cursor, setCursor] = useState(-1)
  const [running, setRunning] = useState(false)
  const [puzzleIndex, setPuzzleIndex] = useState(0)
  const [solved, setSolved] = useState(false)
  const [error, setError] = useState('')
  const [sound, setSound] = useState(soundEnabled)
  const [codeHover, setCodeHover] = useState<'i' | 'total' | 'data' | null>(null)
  const [stageHover, setStageHover] = useState<RoomFocus>(null)
  const [pulse, setPulse] = useState<'i' | 'total' | 'data' | null>(null)
  const [transfer, setTransfer] = useState<DataTransfer | null>(null)
  const [sandboxTrace, setSandboxTrace] = useState<Step[] | null>(null)
  const [sandboxRunning, setSandboxRunning] = useState(false)
  const [tryFeedback, setTryFeedback] = useState('')
  const [slots, setSlots] = useState<(number | null)[]>(() => room.values.map(() => null))
  const [selectedCube, setSelectedCube] = useState<number | null>(null)
  const transferCounter = useRef(0)
  const pulseTimer = useRef<number | undefined>(undefined)
  const transferTimer = useRef<number | undefined>(undefined)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))
  const exam = room.kind === 'exam'
  const [baseTrace] = useState(() => exam ? [] : runProgram(room.code, room.values, true).steps)
  const activeTrace = phase === 3 && sandboxTrace ? sandboxTrace : baseTrace
  const step = cursor >= 0 ? activeTrace[cursor] ?? null : null
  const finished = cursor >= 0 && cursor === activeTrace.length - 1
  const result = expected(room.concept, room.values)
  const quiz = room.prediction
  const puzzle = room.puzzles[puzzleIndex]
  const rebuilding = !solved && phase === 3 && puzzle.type === 'memory'
  const highlight: RoomFocus = codeHover ?? stageHover

  function triggerPulse(target: 'i' | 'total' | 'data', duration = 180) {
    window.clearTimeout(pulseTimer.current)
    setPulse(target)
    pulseTimer.current = window.setTimeout(() => setPulse(null), duration)
  }

  function spawnTransfer(fromTile: number, delta: number) {
    window.clearTimeout(transferTimer.current)
    setTransfer({ id: ++transferCounter.current, label: delta > 0 ? `+${delta}` : String(delta), fromTile })
    transferTimer.current = window.setTimeout(() => setTransfer(null), 350)
  }

  useEffect(() => () => {
    window.clearTimeout(pulseTimer.current)
    window.clearTimeout(transferTimer.current)
  }, [])

  function applyStep(next: number, sourceTrace: Step[], previousStep: Step | null) {
    setCursor(next)
    if (next < 0) {
      setPosition(0)
      setDirection(1)
      setWalkFrame(1)
      setFallen(false)
      setTransfer(null)
      return
    }
    const current = sourceTrace[next]
    if (!current) return
    const nextIdx = current.index
    if (nextIdx != null && nextIdx >= 0 && nextIdx < room.values.length) {
      setDirection(nextIdx < position ? 2 : 0)
      setPosition(nextIdx)
      setWalkFrame((previous) => (previous + 1) % 3)
      setFallen(false)
    }
    const prevTotal = previousStep?.total ?? 0
    if (current.total != null && current.total !== prevTotal && nextIdx != null && nextIdx >= 0 && nextIdx < room.values.length) {
      spawnTransfer(nextIdx, current.total - prevTotal)
      triggerPulse('total', 300)
      if (sound) void playSound('step')
    } else if (nextIdx != null && nextIdx !== previousStep?.index) {
      triggerPulse('i', 180)
      if (sound) void playSound('step')
    }
  }

  function placeCube(index: number, id: number | null) {
    setSlots((previous) => previous.map((value, i) => i === index ? id : id !== null && value === id ? null : value))
    setSelectedCube(null)
  }

  const memory: MemoryBoard | null = rebuilding && puzzle.type === 'memory' ? {
    slots, source: puzzle.values, selected: selectedCube,
    select: (id) => setSelectedCube((previous) => previous === id ? null : id),
    activateSlot: (index) => placeCube(index, selectedCube),
  } : null

  const autoPlaying = (running && phase === 1) || (sandboxRunning && phase === 3)
  const advanceAutoStep = useEffectEvent(() => {
    const next = cursor + 1
    applyStep(next, activeTrace, step)
    if (next >= activeTrace.length - 1) {
      setRunning(false)
      setSandboxRunning(false)
      setWalkFrame(1)
    }
  })

  useEffect(() => {
    if (!autoPlaying || finished) return
    const timer = window.setTimeout(advanceAutoStep, 205)
    return () => window.clearTimeout(timer)
  }, [autoPlaying, finished, cursor])

  function move(next: number) {
    if (fallen) return
    setDirection(next < position ? 2 : next > position ? 0 : direction)
    setPosition(next)
    setWalkFrame((previous) => (previous + 1) % 3)
    triggerPulse('data', 180)
    if (next < 0 || next >= room.values.length) {
      setFallen(true)
      if (sound) void playSound('blocked')
    } else if (sound) {
      void playSound('step')
    }
  }

  function inspect(name: 'i' | 'total') {
    if (exam || fallen) return
    setOpened(name)
    triggerPulse(name, 180)
    if (sound) void playSound('step')
    if (phase === 2) setInspected((previous) => previous.includes(name) ? previous : [...previous, name])
  }

  function advance(next: number) {
    if (next === 3) {
      setFallen(false)
      setSandboxTrace(null)
      setSandboxRunning(false)
      setTryFeedback('')
    }
    setRunning(false)
    setAvailable((previous) => Math.max(next, previous))
    setPhase(next)
    if (sound) void playSound('step')
  }

  function showStep(index: number) {
    setRunning(false)
    setSandboxRunning(false)
    applyStep(index, activeTrace, step)
  }

  function tryInRoom(source: string) {
    setRunning(false)
    setSandboxRunning(false)
    setFallen(false)
    try {
      const run = runProgram(source, room.values, true)
      setSandboxTrace(run.steps)
      setCursor(-1)
      setTryFeedback(`Probando en la sala: resultado total = ${run.total ?? '—'}.`)
      if (run.steps.length > 0) setSandboxRunning(true)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo ejecutar en la sala.'
      setTryFeedback(message)
      if (/fuera del array/i.test(message)) {
        setPosition(room.values.length)
        setDirection(0)
        setFallen(true)
        if (sound) void playSound('blocked')
      }
    }
  }

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (frozen || event.metaKey || event.ctrlKey || event.altKey || document.querySelector('dialog[open]')
      || (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, button, a'))) return
    const key = event.key.toLowerCase()
    if (!exam && !solved && phase === 0 && quiz) {
      const optionIndex = Number(key) - 1
      if (Number.isInteger(optionIndex) && optionIndex >= 0 && optionIndex < quiz.options.length) {
        event.preventDefault()
        setPrediction(optionIndex)
        return
      }
      if (event.key === 'Enter' && prediction !== null) {
        event.preventDefault()
        advance(1)
        return
      }
    }
    if (!exam && !solved && phase === 1 && event.code === 'Space' && !running && !finished) {
      event.preventDefault()
      showStep(cursor + 1)
      return
    }
    if (fallen || rebuilding) return
    switch (key) {
      case 'a': case 'arrowleft':
        event.preventDefault()
        move(position - 1)
        break
      case 'd': case 'arrowright':
        event.preventDefault()
        move(position + 1)
        break
      case 'e': {
        if (exam || (position !== 0 && position !== room.values.length - 1)) break
        inspect(position === 0 ? 'i' : 'total')
        break
      }
    }
  })

  useEffect(() => {
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  function solvePuzzle() {
    setSandboxTrace(null)
    setSandboxRunning(false)
    setTryFeedback('')
    if (puzzleIndex + 1 < room.puzzles.length) {
      setPuzzleIndex(puzzleIndex + 1)
      if (sound) void playSound('step')
      return
    }
    try {
      onComplete()
      setSolved(true)
      setError('')
      if (sound) void playSound('enter')
    } catch {
      setError('No se pudo guardar el progreso. Comprueba el almacenamiento del navegador y vuelve a intentarlo.')
    }
  }

  function renderCodeLine(line: string) {
    return line.split(tokenPattern).map((part, i) => {
      if (part !== 'datos[i]' && part !== 'total' && part !== 'i') return part
      const target = tokenTarget(part)
      return <span key={i} className={`code-tok${isTokenLit(target, highlight) ? ' lit' : ''}`} data-tok={target}
        onMouseEnter={() => setCodeHover(target)} onMouseLeave={() => setCodeHover(null)}>{part}</span>
    })
  }

  return <main className="room-console">
    <header className="room-topbar">
      <div className="room-topbar-left">
        <a className="room-back" href={mapLink}><ArrowLeft aria-hidden="true" /><span>Mapa</span></a>
        <span className="room-code-pill">SALA {room.id}</span>
        <h1 tabIndex={-1}>{room.name}</h1>
      </div>
      <div className="room-topbar-right">
        <span className="room-kind-badge"><Flag aria-hidden="true" /> {kindLabel[room.kind]}</span>
        {avatarControl}
        <button type="button" className="room-sound" aria-label="Sonido" aria-pressed={sound} onClick={() => {
          setSound(!sound)
          saveSound(!sound)
          if (!sound) void playSound('step')
        }}>{sound ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}</button>
      </div>
    </header>

    <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragEnd={({ active, over }) => {
      if (!memory || !over) return
      const id = Number(String(active.id).slice('cube:'.length))
      const index = Number(String(over.id).slice('slot:'.length))
      if (Number.isInteger(id) && id >= 0 && id < memory.source.length && Number.isInteger(index) && index >= 0 && index < slots.length) placeCube(index, id)
    }}>
    <div className="room-split">
      <RoomCanvas
        avatar={avatar} kind={room.kind} objective={room.objective} values={room.values}
        position={position} direction={direction} walkFrame={walkFrame} fallen={fallen}
        step={step} opened={opened} inspected={inspected} highlight={highlight} pulse={pulse} transfer={transfer}
        onMove={move} onInspect={inspect} onHover={setStageHover} memory={memory}
        onReset={() => {
          setPosition(position < 0 ? 0 : room.values.length - 1)
          setDirection(1)
          setWalkFrame(1)
          setFallen(false)
        }} />

      <section className="room-panel learning" aria-label={exam ? 'Panel de examen' : 'Panel pedagógico PRIMM'}>
        {exam ? <div className="room-panel-head">
          <h2>Evaluación final</h2>
          <span className="room-primm-chip">SIN AYUDAS</span>
        </div> : <nav className="phase-tabs" aria-label="Fases pedagógicas">
          {phases.map((name, i) => {
            const done = solved || i < available
            return <button type="button" key={name} className={`${phase === i ? 'active' : ''}${done ? ' done' : ''}`}
              aria-current={phase === i ? 'step' : undefined} disabled={i > available} onClick={() => advance(i)}>
              <span className="phase-num">{done && phase !== i ? <Check aria-hidden="true" /> : `0${i + 1}`}</span>
              <strong>{name}</strong>
            </button>
          })}
        </nav>}

        <div className="learning-body">
          {!exam && phase !== 3 && <div className="code-view">
            <div className="code-view-bar"><Code aria-hidden="true" /> memoria.js <span>JAVASCRIPT · PASA EL CURSOR POR LAS VARIABLES</span></div>
            <pre>{room.code.split('\n').map((line, i) => <code key={i} className={step?.line === i + 1 ? 'active-line' : ''}>
              <span className="line-no" aria-hidden="true">{i + 1}</span>{renderCodeLine(line)}
            </code>)}</pre>
          </div>}

          {solved ? <div className="completion">
            <div className="completion-badge"><Check aria-hidden="true" /></div>
            <h3>Sala completada</h3>
            <p>Tu progreso se ha guardado en este navegador.</p>
            <a className="button primary" href={mapLink}>Volver al mapa <ArrowRight aria-hidden="true" /></a>
          </div> : exam || phase === 3 ? <div className="phase-body">
            <div className="puzzle-kicker">{exam ? 'ENTREGA FINAL' : `RETO ${puzzleIndex + 1} / ${room.puzzles.length}`}</div>
            <PuzzlePanel key={puzzleIndex} puzzle={puzzle} values={room.values} roomCode={room.code}
              exam={exam} memory={memory} tryFeedback={tryFeedback} onTryInRoom={tryInRoom} onSolved={solvePuzzle} />
          </div> : phase === 0 ? <div className="phase-body">
            <h3>{quiz?.prompt}</h3>
            <p>Elige una predicción (teclas <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd>) antes de ejecutar. No pasa nada si luego resulta distinta.</p>
            <Choice options={quiz?.options ?? []} value={prediction} select={setPrediction} name="Predicción" shortcuts />
            <button type="button" className="button primary" aria-label="Guardar predicción" disabled={prediction === null} onClick={() => advance(1)}>
              Guardar predicción <span aria-hidden="true">↵</span>
            </button>
          </div> : phase === 1 ? <div className="phase-body">
            <h3>Observa la ejecución</h3>
            <p>Cada paso ilumina la línea activa, mueve el personaje y transfiere el dato al cofre <code>total</code>.</p>
            <div className="trace-strip">
              <code>i = {step?.index ?? '—'}</code>
              <code>total = {step?.total ?? '—'}</code>
              <span>Paso {cursor + 1}/{activeTrace.length}</span>
            </div>
            {finished && quiz && <div className="success" role="status">{prediction === quiz.answer
              ? `Tu predicción coincide: total = ${result}.` : `Predijiste ${prediction === null ? '—' : quiz.options[prediction]}. El resultado fue ${result}.`}</div>}
            <div className="action-row deck-row">
              <button type="button" className="button deck-btn" disabled={!finished && cursor < 0} onClick={() => showStep(-1)}>
                <Reload aria-hidden="true" /> Reiniciar
              </button>
              {!finished && <button type="button" className="button deck-btn" aria-label="Paso a paso" disabled={running} onClick={() => showStep(cursor + 1)}>
                <Play aria-hidden="true" /> Paso <kbd aria-hidden="true">Espacio</kbd>
              </button>}
              <button type="button" className="button primary deck-btn"
                aria-label={finished ? 'Ir a investigar' : running ? 'Pausar' : 'Ejecutar todo'}
                onClick={() => finished ? advance(2) : setRunning(!running)}>
                {finished ? <>Ir a investigar <ArrowRight aria-hidden="true" /></>
                  : running ? <><Pause aria-hidden="true" /> Pausar</>
                  : <><Forward aria-hidden="true" /> Auto</>}
              </button>
            </div>
          </div> : <div className="phase-body">
            <h3>¿Qué guarda cada cofre tras la traza?</h3>
            <p>Abre los cofres <code>i</code> y <code>total</code> desde la bandeja inferior o pulsándolos en la sala. Uno señala la posición del array y el otro conserva el resultado (<code>{result}</code>).</p>
            <div className="inspect-checklist">
              <div className={`inspect-pill${inspected.includes('i') ? ' checked' : ''}`}>
                {inspected.includes('i') && <Check aria-hidden="true" />}
                <span><code>i</code> · índice del recorrido</span>
              </div>
              <div className={`inspect-pill${inspected.includes('total') ? ' checked' : ''}`}>
                {inspected.includes('total') && <Check aria-hidden="true" />}
                <span><code>total</code> · acumulador</span>
              </div>
            </div>
            <div className="trace-strip"><span>Cofres investigados: {inspected.length}/2</span></div>
            <button type="button" className="button primary" disabled={inspected.length < 2} onClick={() => advance(3)}>
              Ir a modificar <ArrowRight aria-hidden="true" />
            </button>
          </div>}
          {error && <div className="error" role="alert">{error}</div>}
        </div>
      </section>
    </div>
    </DndContext>
  </main>
}
