import { islandBounds, mapHeight, mapWidth, nodes, stationPosition } from './overworldArt.ts'

type Point = { x: number; y: number }
export type MapSpace = { width: number; height: number; top: number; bottom: number; pixelRatio: number }
const tallestIsland = Math.max(...islandBounds.map(({ top, bottom }) => bottom - top))
const firstStationY = Math.min(...Object.values(nodes).map(({ y }) => y))

export function mapViewport(space: MapSpace, focus: Point, station: string, travel?: { to: string; progress: number }) {
  const overviewScale = Math.floor(Math.min(space.width / mapWidth, space.height / mapHeight))
  const islandScale = Math.floor((space.bottom - space.top - 16) / tallestIsland)
  const sceneScale = Math.min(Math.max(1, islandScale), Math.max(space.width <= 760 ? 2 : 1, overviewScale))
  const scale = Math.max(1, Math.floor(sceneScale * space.pixelRatio)) / space.pixelRatio
  const width = Math.ceil(space.width / scale)
  const height = Math.ceil(space.height / scale)
  const top = Math.ceil((space.top + 8) / scale)
  const bottom = Math.floor((space.bottom - 8) / scale)
  const violet = islandBounds[2]
  const leftmost = islandBounds[1].left
  // El centro del borde superior queda libre entre los dos grupos del HUD.
  const overviewTop = Math.max(4 - islandBounds[0].top, top + Math.ceil(12 / scale) - firstStationY)
  const overviewBottom = bottom - violet.bottom
  const overview = space.width >= 900 && width >= violet.right - leftmost && overviewTop <= overviewBottom

  if (overview) {
    const originX = Math.max(-leftmost, Math.min(width - violet.right, Math.round((width - mapWidth) / 2)))
    const originY = Math.max(overviewTop, Math.min(overviewBottom, Math.round((height - mapHeight) / 2)))
    return { width, height, scale, originX, originY }
  }

  const center = { x: width / 2, y: Math.max(top, (top + bottom) / 2) }
  function stationOffset(id: string) {
    const bounds = islandBounds[Number(id.split('-')[0]) - 1]
    const position = stationPosition(id)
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

export function projectMapPoint({ x, y }: Point, view: ReturnType<typeof mapViewport>) {
  return { left: (x + view.originX) * view.scale, top: (y + view.originY) * view.scale }
}
