import { useEffect, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import avatarUrl from '../../assets/characters/char_0.png'

export type Sprite = HTMLImageElement | null

export function PixelCanvas({ width, height, label, draw, onClick }: {
  width: number
  height: number
  label: string
  draw: (ctx: CanvasRenderingContext2D, avatar: Sprite) => void
  onClick?: (event: MouseEvent<HTMLCanvasElement>) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [avatar, setAvatar] = useState<Sprite>(null)
  useEffect(() => {
    const image = new Image()
    image.onload = () => setAvatar(image)
    image.src = avatarUrl
    return () => { image.onload = null }
  }, [])
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    ctx.imageSmoothingEnabled = false
    draw(ctx, avatar)
  }, [draw, avatar])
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

export function drawAvatar(ctx: CanvasRenderingContext2D, avatar: Sprite, x: number, y: number, direction: number, frame = 1) {
  x = Math.round(x)
  y = Math.round(y)
  rect(ctx, '#0F20264D', x - 6, y - 2, 12, 4)
  if (!avatar) {
    rect(ctx, '#162934', x - 4, y - 13, 8, 12)
    rect(ctx, '#addce2', x - 3, y - 8, 6, 5)
    rect(ctx, '#f2bc79', x - 3, y - 14, 6, 6)
    return
  }
  ctx.save()
  ctx.translate(x, y)
  if (direction === 2) ctx.scale(-1, 1)
  const row = direction === 3 ? 1 : direction === 1 ? 0 : 2
  ctx.drawImage(avatar, frame * 16, row * 32, 16, 32, -8, -30, 16, 32)
  ctx.restore()
}
