import { KeyRound, RotateCcw } from 'lucide-react'
import { drawAvatar, PixelCanvas, pixelShape, rect } from './PixelCanvas.tsx'
import type { Sprite } from './PixelCanvas.tsx'
import type { Step } from '../game/program.ts'

const width = 380
const height = 248
const tile = 43
const left = (length: number) => Math.round((width - length * tile) / 2)

function chest(ctx: CanvasRenderingContext2D, x: number, y: number, name: string, open: boolean) {
  rect(ctx, '#20677655', x - 16, y + 8, 35, 5)
  rect(ctx, '#563c36', x - 15, y - 6, 30, 18)
  rect(ctx, '#8b5a3c', x - 13, y, 26, 10)
  rect(ctx, '#a97447', x - 13, y - 5, 26, 5)
  rect(ctx, '#e2ba71', x - 3, y - 1, 6, 6)
  if (open) {
    rect(ctx, '#563c36', x - 14, y - 12, 28, 7)
    rect(ctx, '#e1b76a', x - 12, y - 11, 24, 3)
  }
  ctx.font = 'bold 10px monospace'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#264653'
  ctx.fillText(name, x, y - 17)
}

function drawRoom(ctx: CanvasRenderingContext2D, avatar: Sprite, values: number[], pos: number, direction: number,
  active: number | null, opened: string | null, fallen: boolean) {
  rect(ctx, '#1f7a8c', 0, 0, width, height)
  for (let y = 12; y < height; y += 14) {
    for (let x = 8 + y % 3 * 5; x < width; x += 18) rect(ctx, '#4c97a052', x, y, 1, 1)
  }
  pixelShape(ctx, '#235761', [[28, 53], [352, 53], [369, 81], [369, 207], [357, 220], [28, 220], [14, 207], [14, 81]])
  rect(ctx, '#2b626d', 28, 39, 324, 162)
  rect(ctx, '#55a8ba', 33, 42, 314, 59)
  rect(ctx, '#77c5d5', 33, 42, 314, 9)
  rect(ctx, '#478d9e', 33, 96, 314, 5)
  for (let x = 39; x < 340; x += 39) {
    rect(ctx, '#70b8c5', x, 58, 37, 2)
    rect(ctx, '#4596a7', x + 8, 72, 1, 18)
  }
  for (const x of [63, 288]) {
    rect(ctx, '#397784', x, 58, 29, 27)
    rect(ctx, '#c8e4de', x + 3, 61, 23, 20)
    rect(ctx, '#94cbd0', x + 4, 72, 21, 9)
    rect(ctx, '#6babba', x + 14, 61, 1, 19)
  }
  rect(ctx, '#3d8491', 158, 61, 64, 22)
  ctx.font = 'bold 9px monospace'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#e4f4f0'
  ctx.fillText('MEMORIA', 190, 75)
  rect(ctx, '#1b1926', 33, 101, 314, 101)
  const start = left(values.length)
  for (let i = 0; i < values.length; i++) {
    const x = start + i * tile
    rect(ctx, '#b49b76', x, 186, tile, 10)
    rect(ctx, i % 2 ? '#d9be92' : '#e5cfa9', x, 101, tile, 89)
    rect(ctx, '#f2deb4', x, 102, tile - 1, 1)
    rect(ctx, '#bfaa86', x + tile - 1, 102, 1, 88)
    rect(ctx, active === i ? '#f5c655' : '#b47c37', x + 2, 144, tile - 4, 30)
    rect(ctx, active === i ? '#ffe18a' : '#f2b749', x + 3, 145, tile - 6, 23)
    rect(ctx, '#fff1b4', x + 4, 145, tile - 8, 1)
    ctx.fillStyle = '#503c36'
    ctx.font = 'bold 13px monospace'
    ctx.fillText(String(values[i]), x + tile / 2, 160)
    ctx.font = '9px monospace'
    ctx.fillText(`[${i}]`, x + tile / 2, 184)
  }
  chest(ctx, start + tile * .5, 124, 'i', opened === 'i')
  chest(ctx, start + tile * (values.length - .5), 124, 'total', opened === 'total')
  for (const x of [42, 318]) {
    rect(ctx, '#403b51', x, 139, 20, 1)
    rect(ctx, '#554a62', x + 4, 144, 13, 1)
    rect(ctx, '#403b51', x + 9, 149, 9, 1)
  }
  ctx.globalAlpha = fallen ? .3 : 1
  drawAvatar(ctx, avatar, start + tile * (pos + .5), fallen ? 192 : 146, direction)
  ctx.globalAlpha = 1
}

export function RoomCanvas({ values, position, direction, fallen, step, opened, onMove, onInspect, onReset, allowInspect }: {
  values: number[]; position: number; direction: number; fallen: boolean
  step: Step | null; opened: string | null; allowInspect: boolean
  onMove: (position: number) => void; onInspect: (name: 'i' | 'total') => void; onReset: () => void
}) {
  return <section className="panel room-scene" aria-label="Escenario interactivo">
    <div className="panel-heading"><div className="heading-icon"><KeyRound size={17} /></div><div><h2>La sala es la memoria</h2><p>Un suelo para cada posición del array.</p></div><span className="chip ml-auto">ARRAY · {values.length}</span></div>
    <div className="room-canvas-wrap">
      <PixelCanvas width={width} height={height} label={`Array: ${values.join(', ')}. Posición del personaje: ${position}.`}
        draw={(ctx, avatar) => drawRoom(ctx, avatar, values, position, direction, step?.index ?? null, opened, fallen)}
        onClick={(event) => {
          const bounds = event.currentTarget.getBoundingClientRect()
          const x = (event.clientX - bounds.left) / bounds.width * width
          const y = (event.clientY - bounds.top) / bounds.height * height
          if (y < 99 || y > 203) return
          const index = Math.floor((x - left(values.length)) / tile)
          onMove(Math.max(-1, Math.min(values.length, index)))
          if (allowInspect && y <= 135) {
            if (index === 0) onInspect('i')
            if (index === values.length - 1) onInspect('total')
          }
        }} />
      {fallen && <div className="fall-notice" role="status"><strong>IndexOutOfBounds</strong><span>Fuera del array no hay suelo.</span><button className="button" onClick={onReset}><RotateCcw size={15} /> Volver al array</button></div>}
    </div>
    <div className="room-controls">
      <div className="move-buttons"><button type="button" aria-label="Mover a la izquierda" onClick={() => onMove(position - 1)}>←</button><button type="button" aria-label="Mover a la derecha" onClick={() => onMove(position + 1)}>→</button><span>o <kbd>A</kbd> <kbd>D</kbd></span></div>
      {allowInspect && <div className="chest-buttons">
        <button type="button" className={opened === 'i' ? 'selected' : ''} onClick={() => onInspect('i')}><KeyRound size={14} /> Cofre <code>i</code></button>
        <button type="button" className={opened === 'total' ? 'selected' : ''} onClick={() => onInspect('total')}><KeyRound size={14} /> Cofre <code>total</code></button>
      </div>}
    </div>
    {opened && allowInspect && <div className="chest-readout" role="status"><code>{opened} = {opened === 'i' ? (step?.index ?? position) : (step?.total ?? 0)}</code>
      <span>{opened === 'i' ? 'El índice señala la posición que se está leyendo.' : 'El acumulador guarda el resultado parcial.'}</span></div>}
  </section>
}
