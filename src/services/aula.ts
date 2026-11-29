// Puente del mundo de ejemplo (/play/mundo-1) con el contenido que el editor guardaba en localStorage
// antes de existir el back («Mapa del juego»: un artifact por estación). El editor ya guarda en el API
// y no escribe aquí: si quedan datos de entonces se siguen usando; si no, cada sala juega su minijuego.
export interface StationArtifact {
  id: string
  title: string
  topic: string
  document: unknown
}

const LEGACY_KEY = 'mvp-editor.datos'

interface LegacyData {
  subjects?: { estaciones?: Record<string, string>; topics?: { title: string; artifacts?: { id: string; title: string; document: unknown }[] }[] }[]
}

/** El artifact que el profe puso en esta estación, o null si se juega el minijuego original. */
export async function artifactForRoom(roomId: string): Promise<StationArtifact | null> {
  try {
    const data = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? 'null') as LegacyData | null
    const subject = data?.subjects?.[0]
    const id = subject?.estaciones?.[roomId]
    for (const topic of id ? subject?.topics ?? [] : []) {
      const found = topic.artifacts?.find((artifact) => artifact.id === id)
      if (found) return { id: found.id, title: found.title, topic: topic.title, document: found.document }
    }
    return null
  } catch {
    return null
  }
}
