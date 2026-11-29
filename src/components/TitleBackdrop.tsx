import { useLayoutEffect, useRef } from 'react'
import { layoutGeometry, mapViewport } from '../game/mapViewport.ts'
import { drawLayoutScenery, drawLayoutTerrain, layoutTerrainSize } from '../game/overworldArt.ts'
import { buildWorldLayout } from '../game/worldLayout.ts'
import type { ArtifactKind, SubjectTree, TopicNode } from '../types/db.ts'

// Asignatura de adorno para el fondo de la portada: tres temas como la demo del back. No se pide al back
// ni se puede jugar; solo da forma al archipiélago.
function topic(position: number, kinds: ArtifactKind[]): TopicNode {
  const id = `top_portada${position}`
  return {
    id, subject_id: 'sub_portada', position, title: `Tema ${position}`, description: '',
    artifacts: kinds.map((kind, i) => ({
      id: `art_portada${position}${i + 1}`, topic_id: id, position: i + 1, title: `Nivel ${position}-${i + 1}`, kind,
      prerequisite_ids: [], progress: null, locked: false,
    })),
  }
}
const scenery: SubjectTree = {
  id: 'sub_portada', teacher_id: 'usr_portada', title: 'Portada', description: '', join_code: null,
  topics: [topic(1, ['theory', 'practice', 'practice']), topic(2, ['theory', 'practice', 'theory']), topic(3, ['theory', 'practice'])],
}
const layout = buildWorldLayout(scenery)
const geometry = layoutGeometry(layout)

// Fondo vivo de la portada: el mismo arte y la misma cámara que el mapa, sin avatar, sin puestos y sin teclado.
// Con movimiento reducido se queda quieto; con la pestaña oculta no pinta.
export function TitleBackdrop() {
  const canvas = useRef<HTMLCanvasElement>(null)

  useLayoutEffect(() => {
    const raster = canvas.current!
    const ctx = raster.getContext('2d')
    const terrain = document.createElement('canvas')
    Object.assign(terrain, layoutTerrainSize(layout))
    const cached = terrain.getContext('2d')
    if (!ctx || !cached) return
    drawLayoutTerrain(cached, layout)
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let raf = 0
    let previous: number | undefined
    let time = 0

    function paint(now: number) {
      if (!ctx) return
      if (!motion.matches && previous !== undefined) time += Math.min(64, Math.max(0, now - previous))
      previous = now
      const { innerWidth: width, innerHeight: height } = window
      const space = { width, height, top: 0, bottom: height, pixelRatio: window.devicePixelRatio || 1 }
      const view = mapViewport(geometry, space, geometry.stationPosition(layout.start), layout.start)
      if (raster.width !== view.width) raster.width = view.width
      if (raster.height !== view.height) raster.height = view.height
      raster.style.width = `${view.width * view.scale}px`
      raster.style.height = `${view.height * view.scale}px`
      ctx.imageSmoothingEnabled = false
      drawLayoutScenery(ctx, terrain, layout, view, motion.matches ? 0 : time)
    }
    function tick(now: number) {
      raf = 0
      paint(now)
      if (!document.hidden && !motion.matches) raf = requestAnimationFrame(tick)
    }
    function wake() {
      cancelAnimationFrame(raf)
      raf = 0
      previous = undefined
      if (!document.hidden) tick(performance.now())
    }
    wake()
    document.addEventListener('visibilitychange', wake)
    motion.addEventListener('change', wake)
    window.addEventListener('resize', wake)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', wake)
      motion.removeEventListener('change', wake)
      window.removeEventListener('resize', wake)
    }
  }, [])

  return <div className="title-backdrop" aria-hidden="true"><canvas ref={canvas} className="pixel-canvas" /></div>
}
