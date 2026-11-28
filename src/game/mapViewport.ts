import type { Rect, WorldLayout } from './worldLayout.ts'

type Point = { x: number; y: number }
export type MapSpace = { width: number; height: number; top: number; bottom: number; pixelRatio: number }
/** Lo que la cámara necesita saber de un mapa: el de la demo (overworldArt.ts) o uno generado (worldLayout.ts). */
export interface MapGeometry {
  width: number
  height: number
  /** Islas que tiene que abarcar el encuadre panorámico. */
  overview: Rect
  tallestIsland: number
  firstStationY: number
  /** Escala mínima; sin ella, 2 en móvil y 1 en escritorio. */
  minScale?: number
  island: (station: string) => Rect
  stationPosition: (station: string) => Point
}
export type MapView = { width: number; height: number; scale: number; originX: number; originY: number }

export function mapViewport(map: MapGeometry, space: MapSpace, focus: Point, station: string, travel?: { to: string; progress: number }): MapView {
  const overviewScale = Math.floor(Math.min(space.width / map.width, space.height / map.height))
  const islandScale = Math.floor((space.bottom - space.top - 16) / map.tallestIsland)
  const sceneScale = Math.min(Math.max(1, islandScale), Math.max(map.minScale ?? (space.width <= 760 ? 2 : 1), overviewScale))
  const scale = Math.max(1, Math.floor(sceneScale * space.pixelRatio)) / space.pixelRatio
  const width = Math.ceil(space.width / scale)
  const height = Math.ceil(space.height / scale)
  const top = Math.ceil((space.top + 8) / scale)
  const bottom = Math.floor((space.bottom - 8) / scale)
  const { left: leftmost, right: rightmost, top: northmost, bottom: southmost } = map.overview
  // El centro del borde superior queda libre entre los dos grupos del HUD.
  const overviewTop = Math.max(4 - northmost, top + Math.ceil(12 / scale) - map.firstStationY)
  const overviewBottom = bottom - southmost
  const overview = space.width >= 900 && width >= rightmost - leftmost && overviewTop <= overviewBottom

  if (overview) {
    const originX = Math.max(-leftmost, Math.min(width - rightmost, Math.round((width - map.width) / 2)))
    const originY = Math.max(overviewTop, Math.min(overviewBottom, Math.round((height - map.height) / 2)))
    return { width, height, scale, originX, originY }
  }

  const center = { x: width / 2, y: Math.max(top, (top + bottom) / 2) }
  function stationOffset(id: string) {
    const bounds = map.island(id)
    const position = map.stationPosition(id)
    const x = center.x - position.x
    const y = center.y - position.y
    return {
      x: width >= bounds.right - bounds.left ? Math.max(-bounds.left, Math.min(width - bounds.right, x)) - x : 0,
      y: bottom - top >= bounds.bottom - bounds.top ? Math.max(top - bounds.top, Math.min(bottom - bounds.bottom, y)) - y : 0,
    }
  }
  const from = stationOffset(station)
  const to = travel ? stationOffset(travel.to) : from
  const progress = travel?.progress ?? 0
  return {
    width, height, scale,
    originX: Math.round(center.x - focus.x + from.x + (to.x - from.x) * progress),
    originY: Math.round(center.y - focus.y + from.y + (to.y - from.y) * progress),
  }
}

/** Geometría de cámara de un archipiélago generado. Nunca baja de escala 2: con muchas islas sigue al avatar. */
export function layoutGeometry(layout: WorldLayout): MapGeometry {
  const nodes = new Map(layout.nodes.map((node) => [node.id, node]))
  const bounds = layout.islands.map((island) => island.bounds)
  const fallback = { left: 0, top: 0, right: layout.width, bottom: layout.height }
  return {
    width: layout.width,
    height: layout.height,
    overview: bounds.length ? {
      left: Math.min(...bounds.map(({ left }) => left)), right: Math.max(...bounds.map(({ right }) => right)),
      top: Math.min(...bounds.map(({ top }) => top)), bottom: Math.max(...bounds.map(({ bottom }) => bottom)),
    } : fallback,
    tallestIsland: Math.max(1, ...bounds.map(({ top, bottom }) => bottom - top)),
    firstStationY: Math.min(layout.height, ...layout.nodes.map(({ pedestal }) => pedestal.y)),
    minScale: 2,
    island: (id) => bounds[nodes.get(id)?.island ?? -1] ?? fallback,
    stationPosition: (id) => nodes.get(id)?.stand ?? { x: layout.width >> 1, y: layout.height >> 1 },
  }
}

export function projectMapPoint({ x, y }: Point, view: MapView) {
  return { left: (x + view.originX) * view.scale, top: (y + view.originY) * view.scale }
}
