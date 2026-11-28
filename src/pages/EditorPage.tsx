// Editor de contenidos del profe. El editor, el player y el formato de artifact
// viven como estáticos en public/aula/ (el player tiene que ser un HTML aparte
// que se carga en un iframe: ARTIFACT_SPEC.md §12). Aquí solo se integra en la app.
export function EditorPage() {
  return <main className="editor-page" aria-label="Editor de contenidos">
    <iframe className="editor-frame" src="/aula/editor/index.html" title="Editor de contenidos" />
  </main>
}
