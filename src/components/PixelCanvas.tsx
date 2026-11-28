import { useEffect, useRef } from 'react'
import type { MouseEvent } from 'react'

export function PixelCanvas({ width, height, label, draw, onClick }: {
  width: number
  height: number
  label: string
  draw: (ctx: CanvasRenderingContext2D) => void
  onClick?: (event: MouseEvent<HTMLCanvasElement>) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    ctx.imageSmoothingEnabled = false
    draw(ctx)
  }, [draw, width, height])
  return <canvas ref={canvas} width={width} height={height} role="img"
    aria-label={label} onClick={onClick} className="pixel-canvas" />
}

export function rect(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = color
  ctx.fillRect(Math.round(x), Math.round(y), w, h)
}

export function pixelShape(ctx: CanvasRenderingContext2D, color: string, points: [number, number][]) {
  ctx.fillStyle = color
  ctx.beginPath()
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))
  ctx.fill()
}
