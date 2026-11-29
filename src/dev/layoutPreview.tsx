// Vista previa de desarrollo del archipiélago generado: /layout-preview.html?code=CUATRO-4 (por defecto SOLO-1).
// No pasa por main.tsx: el árbol sale siempre de los mocks (no hay sesión ni back) y el progreso de worldApi
// solo con VITE_USE_MOCKS; monta DynamicMap a pantalla completa.
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/silkscreen/latin-400.css'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import '@fontsource-variable/space-grotesk'
import { AvatarEditor } from '../components/AvatarEditor.tsx'
import { DynamicMap } from '../pages/DynamicMap.tsx'
import { api } from '../services/api.ts'
import { getProgress, USE_MOCKS } from '../services/worldApi.ts'
import { mockSubjectByJoinCode } from '../services/worldMocks.ts'
import type { DbProgress, SubjectTree } from '../types/db.ts'
import '../style.css'

const code = new URLSearchParams(location.search).get('code') ?? 'SOLO-1'

function Preview() {
  const [avatar, setAvatar] = useState(api.avatar)
  const [world, setWorld] = useState<{ tree: SubjectTree; progress: DbProgress[] } | null | 'missing'>(null)
  useEffect(() => {
    let alive = true
    void mockSubjectByJoinCode(code).then(async (tree) => {
      const progress = tree && USE_MOCKS ? await getProgress(tree.id) : []
      if (alive) setWorld(tree ? { tree, progress } : 'missing')
    })
    return () => { alive = false }
  }, [])
  if (world === 'missing') return <main className="page empty-page"><h1>Código no encontrado</h1><p>No hay ninguna asignatura con el código {code}.</p></main>
  if (!world) return <main className="cartridge" aria-busy="true" />
  return <div className="game-shell"><div className="game-frame">
    <DynamicMap tree={world.tree} progress={world.progress} avatar={avatar} busy={false}
      avatarControl={<AvatarEditor avatar={avatar} onChange={setAvatar} />}
      onEnter={(href, point) => console.log('Entrar en', href, point)} />
  </div></div>
}

createRoot(document.getElementById('root')!).render(<StrictMode><Preview /></StrictMode>)
