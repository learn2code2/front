import { useEffectEvent, useLayoutEffect, useRef } from 'react'
import type { ReactNode, RefObject } from 'react'
import { Lock } from 'pixelarticons/react'
import type { Avatar } from '../game/avatar.ts'
import { mapViewport, projectMapPoint } from '../game/mapViewport.ts'
import type { MapSpace, MapView } from '../game/mapViewport.ts'
import { drawOverworld, drawTerrain, islandsGeometry, nodes, routePoints, stationPosition, terrainHeight, terrainWidth } from '../game/overworldArt.ts'

export type ScreenPoint = { left: number; top: number }
export type Journey = { from: string; to: string }
export type Barrier = { point: { x: number; y: number }; to: string; message: string; attempt: number }
type Point = { x: number; y: number }
type Pose = Point & { direction: number; frame: number }

/** Lo que el lienzo necesita de un mapa: cómo pintarlo, dónde está cada puesto y por dónde se camina. */
export interface MapScene {
  label: string
  terrain: { width: number; height: number }
  drawTerrain: (ctx: CanvasRenderingContext2D) => void
  draw: (ctx: CanvasRenderingContext2D, terrain: HTMLCanvasElement, avatar: Avatar, pose: Pose, view: MapView, time: number) => void
  /** Punto del marcador HTML (pedestal) y punto donde se planta el avatar. */
  marker: (id: string) => Point
  stand: (id: string) => Point
  route: (from: string, to: string) => Point[]
  viewport: (space: MapSpace, focus: Point, station: string, travel?: { to: string; progress: number }) => MapView
}

// El mapa fijo de la demo (/play/mundo-1).
const islandsScene: MapScene = {
  label: 'Tres islas conectadas por puentes.',
  terrain: { width: terrainWidth, height: terrainHeight },
  drawTerrain,
  draw: drawOverworld,
  marker: (id) => nodes[id],
  stand: stationPosition,
  route: routePoints,
  viewport: (space, focus, station, travel) => mapViewport(islandsGeometry, space, focus, station, travel),
}

function prepareJourney(points: Point[]) {
  const lengths = points.slice(1).map(({ x, y }, i) => Math.hypot(x - points[i].x, y - points[i].y))
  const total = lengths.reduce((sum, length) => sum + length, 0)
  return { points, lengths, total, duration: Math.min(630, Math.max(240, total * 3.5)) }
}

function walkingPose({ points, lengths, total }: ReturnType<typeof prepareJourney>, progress: number, elapsed: number) {
  let distance = total * progress
  let segment = 0
  while (distance > lengths[segment] && segment < lengths.length - 1) distance -= lengths[segment++]
  const a = points[segment]
  const b = points[segment + 1]
  const t = Math.min(1, distance / (lengths[segment] || 1))
  const dx = b.x - a.x
  const dy = b.y - a.y
  const direction = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 2) : (dy > 0 ? 1 : 3)
  return { x: a.x + dx * t, y: a.y + dy * t, direction, frame: progress < 1 ? [0, 1, 2, 1][Math.floor(elapsed / 87) % 4] : 1 }
}

export function OverworldCanvas({ scene = islandsScene, space, avatar, selected, journey, barrier, actor, onArrive, children }: {
  scene?: MapScene; space?: MapSpace; avatar: Avatar; selected: string; journey: Journey | null; barrier: Barrier | null
  actor: RefObject<ScreenPoint | null>; onArrive: (id: string) => void; children: ReactNode
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const markers = useRef<HTMLDivElement>(null)
  const notice = useRef<HTMLDivElement>(null)
  const refresh = useRef<() => void>(null)
  const settings = useEffectEvent(() => ({ scene, space, avatar, selected, journey, barrier, actor, onArrive }))

  useLayoutEffect(() => {
    const raster = canvas.current!
    const overlay = markers.current!
    const callout = notice.current!
    const terrain = document.createElement('canvas')
    // La escena no cambia durante la vida del lienzo: quien la cambie tiene que remontarlo con otra key.
    const { scene } = settings()
    terrain.width = scene.terrain.width
    terrain.height = scene.terrain.height
    const cached = terrain.getContext('2d')
    const ctx = raster.getContext('2d')
    if (!ctx || !cached) return
    scene.drawTerrain(cached)
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const stations = [...overlay.querySelectorAll<HTMLButtonElement>('[data-station]')]
    let raf = 0
    let previous: number | undefined
    let time = 0
    let direction = 1
    let lastProjection = ''
    let currentBarrier: Barrier | null = null
    let barrierStart = 0
    let walking: { journey: Journey; start: number; route: ReturnType<typeof prepareJourney>; arrived: boolean } | null = null

    function paint(now: number) {
      if (!ctx) return
      const { space, avatar, selected, journey, barrier, actor, onArrive } = settings()
      if (!space) return
      if (!motion.matches && previous !== undefined) time += Math.min(64, Math.max(0, now - previous))
      previous = now
      if (journey && walking?.journey !== journey) {
        walking = { journey, start: time, route: prepareJourney(scene.route(journey.from, journey.to)), arrived: false }
      } else if (!journey) walking = null
      if (currentBarrier !== barrier) {
        currentBarrier = barrier
        barrierStart = time
      }

      const elapsed = walking ? time - walking.start : 0
      const progress = walking ? (motion.matches ? 1 : Math.min(1, elapsed / walking.route.duration)) : 0
      const pose = walking ? walkingPose(walking.route, progress, elapsed) : { ...scene.stand(selected), direction, frame: 1 }
      direction = pose.direction
      const view = scene.viewport(space, pose, selected, journey ? { to: journey.to, progress } : undefined)
      if (!walking && barrier && !motion.matches && time - barrierStart < 210) {
        const dx = barrier.point.x - pose.x
        const dy = barrier.point.y - pose.y
        const length = Math.hypot(dx, dy) || 1
        const offset = 6 * Math.sin(Math.PI * (time - barrierStart) / 210)
        pose.x += dx / length * offset
        pose.y += dy / length * offset
      } else if (!walking && !motion.matches && time % 3200 > 3010) {
        pose.y -= 1
      }

      const projection = `${view.width}:${view.height}:${view.scale}:${view.originX}:${view.originY}:${space.top}:${space.bottom}`
      if (lastProjection !== projection) {
        lastProjection = projection
        if (raster.width !== view.width) raster.width = view.width
        if (raster.height !== view.height) raster.height = view.height
        raster.style.width = `${view.width * view.scale}px`
        overlay.style.setProperty('--map-scale', String(view.scale))
        overlay.style.transform = `translate(${view.originX * view.scale}px, ${view.originY * view.scale}px)`
        for (const station of stations) {
          const { left, top } = projectMapPoint(scene.marker(station.dataset.station!), view)
          station.tabIndex = left >= 17 && left <= space.width - 17 && top >= space.top + 12 && top <= space.bottom - 17 ? 0 : -1
        }
      }
      if (barrier) {
        const { left, top } = projectMapPoint(barrier.point, view)
        const anchor = Math.max(11, Math.min(space.width - 11, left))
        const center = Math.max(115, Math.min(space.width - 115, anchor))
        const below = top >= space.top + 6 && top + 75 <= space.bottom
        callout.dataset.side = below ? 'below' : 'above'
        callout.style.left = `${anchor}px`
        callout.style.top = `${below ? top : Math.max(space.top + 58, Math.min(space.bottom - 4, top))}px`
        callout.style.setProperty('--callout-shift', `${center - anchor}px`)
      }
      actor.current = projectMapPoint({ x: pose.x, y: pose.y - 15 }, view)
      ctx.imageSmoothingEnabled = false
      scene.draw(ctx, terrain, avatar, pose, view, motion.matches ? 0 : time)
      if (walking && !walking.arrived && progress === 1) {
        walking.arrived = true
        onArrive(walking.journey.to)
      }
    }

    function tick(now: number) {
      raf = 0
      paint(now)
      if (!document.hidden && !motion.matches) raf = requestAnimationFrame(tick)
    }
    function wake() {
      cancelAnimationFrame(raf)
      raf = 0
      if (document.hidden) {
        previous = undefined
        return
      }
      if (motion.matches) {
        // El salto se resuelve en el siguiente frame para no actualizar el padre desde este efecto.
        raf = requestAnimationFrame(tick)
      } else {
        tick(performance.now())
      }
    }
    refresh.current = wake
    document.addEventListener('visibilitychange', wake)
    motion.addEventListener('change', wake)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', wake)
      motion.removeEventListener('change', wake)
      refresh.current = null
    }
  }, [])

  useLayoutEffect(() => refresh.current?.(), [space, avatar, selected, journey, barrier])

  return <>
    <div className="cartridge-raster">
      <canvas ref={canvas} className="pixel-canvas" role="img" aria-label={scene.label} />
    </div>
    <div className="cartridge-markers" ref={markers}>{children}</div>
    <div className="cartridge-callout" ref={notice} role="status">
      {barrier && <span className="cartridge-notice"><Lock key={barrier.attempt} aria-hidden="true" />{barrier.message}</span>}
    </div>
  </>
}
