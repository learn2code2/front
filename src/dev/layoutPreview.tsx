// Vista previa de desarrollo del archipiélago generado: /layout-preview.html?code=CUATRO-4 (por defecto SOLO-1).
// No pasa por main.tsx: el árbol sale siempre de los mocks (no hay sesión ni back) y el progreso guardado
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
import { withProgress } from '../game/worldRules.ts'
import { storedAvatar } from '../services/avatarStore.ts'
import { getSubjectById, USE_MOCKS } from '../services/worldApi.ts'
import { mockSubjectByJoinCode } from '../services/worldMocks.ts'
import type { SubjectTree } from '../types/db.ts'
import '../style.css'

const code = new URLSearchParams(location.search).get('code') ?? 'SOLO-1'

function Preview() {
  const [avatar, setAvatar] = useState(storedAvatar)
  const [world, setWorld] = useState<SubjectTree | null | 'missing'>(null)
  useEffect(() => {
    let alive = true
    void mockSubjectByJoinCode(code).then(async (tree) => {
      const found = tree && (USE_MOCKS ? await getSubjectById(tree.id) : withProgress(tree, []))
      if (alive) setWorld(found ?? 'missing')
    })
    return () => { alive = false }
  }, [])
  if (world === 'missing') return <main className="page empty-page"><h1>Código no encontrado</h1><p>No hay ninguna asignatura con el código {code}.</p></main>
  if (!world) return <main className="cartridge" aria-busy="true" />
  return <div className="game-shell"><div className="game-frame">
    <DynamicMap tree={world} avatar={avatar} busy={false}
      avatarControl={<AvatarEditor avatar={avatar} onChange={setAvatar} />}
      onEnter={(href, point) => console.log('Entrar en', href, point)} />
  </div></div>
}

createRoot(document.getElementById('root')!).render(<StrictMode><Preview /></StrictMode>)
