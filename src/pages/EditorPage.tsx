// Editor de contenidos del profe. El editor, el player y el formato de artifact
// viven como estáticos en public/aula/ (el player tiene que ser un HTML aparte
// que se carga en un iframe: ARTIFACT_SPEC.md §12). Aquí solo se integra en la app.
// search lleva el nivel que se abre: ?subject=sub_…&artifact=art_… (lo pone el menú del profe).
// Detrás va el archipiélago de la portada: el editor deja ver el fondo donde no hay paneles.
import { TitleBackdrop } from '../components/TitleBackdrop.tsx'

export function EditorPage({ search }: { search: string }) {
  return <main className="editor-page" aria-label="Editor de contenidos">
    <TitleBackdrop />
    <iframe className="editor-frame" src={`/aula/editor/index.html${search}`} title="Editor de contenidos" />
  </main>
}
