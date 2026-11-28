// Puente entre el juego y el contenido del editor (public/aula/datos.js) mientras no hay back.
// Cada estación del mapa puede tener un artifact asignado desde el editor ("Mapa del juego").
import { demoWorld } from '../game/worlds.ts'

export interface StationArtifact {
  id: string
  title: string
  topic: string
  document: unknown
}

interface DatosModule {
  CLAVE_MUNDO: string
  cargarDatos: () => Promise<unknown>
  artifactDeEstacion: (datos: unknown, roomId: string) => { id: string; title: string; document: unknown; tema: { title: string } } | null
}

let modulo: Promise<DatosModule> | null = null
// Es un módulo estático de public/: se carga en tiempo de ejecución, no lo empaqueta Vite.
// Va con la URL completa porque, con una ruta ("/aula/…"), el servidor de desarrollo de Vite
// le añade "?import" e intenta transformarlo, y no deja importar archivos de public/.
const datos = () => (modulo ??= import(/* @vite-ignore */ new URL('/aula/datos.js', location.origin).href) as Promise<DatosModule>)

/** El artifact que el profe ha puesto en esta estación, o null si se juega el minijuego original. */
export async function artifactForRoom(roomId: string): Promise<StationArtifact | null> {
  try {
    const m = await datos()
    const found = m.artifactDeEstacion(await m.cargarDatos(), roomId)
    return found ? { id: found.id, title: found.title, topic: found.tema.title, document: found.document } : null
  } catch {
    return null
  }
}

/** Publica las islas y estaciones del mapa para que el editor sepa qué puede asignar. */
export function publishWorld() {
  try {
    localStorage.setItem('aula:v1:mundo', JSON.stringify(demoWorld.islands.map(({ id, name, rooms }) => ({
      id, name, rooms: rooms.map((room) => ({ id: room.id, name: room.name, kind: room.kind })),
    }))))
  } catch {
    // Sin almacenamiento: el editor usa unas islas genéricas.
  }
}
