import { useState } from 'react'
import type { FormEvent } from 'react'
import { Check, Clipboard, FileText, GraduationCap, LogOut, Map, Plus, Sparkles } from 'lucide-react'
import { assembleWorld, kindLabel, practiceTypes } from '../game/worlds.ts'
import type { PracticeType, WorldDraft } from '../game/worlds.ts'
import { api } from '../services/api.ts'

const names: Record<PracticeType, string> = {
  blocks: 'Reordenar bloques', operator: 'Editar operadores', code: 'Escribir código',
}

export function TeacherDashboard({ onLogout }: { onLogout: () => void }) {
  const [worlds, setWorlds] = useState(api.listWorlds)
  const [draft, setDraft] = useState<WorldDraft | null>(null)
  const [activityTypes, setActivityTypes] = useState<PracticeType[]>([...practiceTypes])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [link, setLink] = useState('')
  const [copied, setCopied] = useState(false)

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const material = form.get('material')
    setBusy(true)
    setError('')
    setDraft(null)
    try {
      setDraft(await api.generateWorld({
        title: String(form.get('title')), content: String(form.get('content')),
        file: material instanceof File && material.name ? material : undefined, activities: activityTypes,
      }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo procesar el contenido.')
    } finally {
      setBusy(false)
    }
  }

  function invite(id: string) {
    setLink(api.invitation(id))
    setCopied(false)
  }

  function save() {
    if (!draft) return
    try {
      const world = api.saveWorld(draft)
      setWorlds((previous) => [...previous, world])
      setDraft(null)
      invite(world.id)
      setError('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo guardar el mundo.')
    }
  }

  return <main className="page">
    <div className="eyebrow"><GraduationCap size={17} /> ESPACIO DOCENTE</div>
    <div className="page-heading"><div><h1>Panel del profesor</h1><p>Convierte tus contenidos en una ruta de aprendizaje jugable.</p></div>
      <button className="button" onClick={onLogout}><LogOut size={16} /> Cerrar sesión</button></div>
    <div className="teacher-grid">
      <section className="panel">
        <div className="panel-heading"><div className="heading-icon"><Sparkles size={17} /></div><div><h2>Crear un mundo</h2><p>Generador local de demostración · guiado por la rúbrica.</p></div></div>
        <form className="teacher-form" onSubmit={generate}>
          <label>Nombre del mundo<input name="title" maxLength={80} placeholder="Ej. Archivo de los arrays" /></label>
          <label>Tema o problemas<textarea name="content" rows={5} maxLength={16000} placeholder="Ej. Recorrer un array y contar los valores positivos." /></label>
          <label><span><FileText size={15} /> Adjuntar material (opcional)</span><input name="material" type="file" accept=".pdf,.txt" /><small>PDF con texto o TXT, hasta 8 MB. Se lee en tu navegador.</small></label>
          <fieldset className="activity-options"><legend>Retos del taller</legend>
            {practiceTypes.map((type) => <label key={type}><input type="checkbox" checked={activityTypes.includes(type)}
              onChange={(event) => setActivityTypes((previous) => event.target.checked ? [...previous, type] : previous.filter((item) => item !== type))} />{names[type]}</label>)}
          </fieldset>
          {error && <div className="error" role="alert">{error}</div>}
          <button className="button primary" disabled={busy || activityTypes.length === 0}><Sparkles size={16} /> {busy ? 'Procesando material…' : 'Generar con Agente IA'}</button>
        </form>
        {draft && <section className="draft">
          <div className="eyebrow">BORRADOR GENERADO</div><h3>{draft.title}</h3>
          {assembleWorld('draft', draft).islands.map((island) => <div key={island.id} className="draft-island">
            <strong>{island.name}</strong>
            <span>{island.rooms.map((room) => `${room.id} ${kindLabel[room.kind]}`).join(' · ')}</span>
          </div>)}
          <button className="button primary" onClick={save}><Plus size={16} /> Guardar y crear invitación</button>
        </section>}
      </section>
      <aside className="panel">
        <div className="panel-heading"><div className="heading-icon"><Map size={17} /></div><div><h2>Mis mundos</h2><p>Gestiona las rutas de esta edición local.</p></div></div>
        <div className="teacher-form">
          {!worlds.length && <p>Aún no tienes mundos. Guarda un borrador para crear el primero.</p>}
          {worlds.map(({ id, title }) => <div className="saved-world" key={id}><strong>{title}</strong>
            <button className="button" onClick={() => invite(id)}><Clipboard size={15} /> Invitación</button></div>)}
          {link && <div className="invite">
            <label>Enlace de invitación<input value={link} readOnly onFocus={(event) => event.target.select()} /></label>
            <div className="action-row"><button className="button" onClick={async () => {
              try { await navigator.clipboard.writeText(link); setCopied(true) } catch { setCopied(false) }
            }}>{copied ? <Check size={15} /> : <Clipboard size={15} />}{copied ? 'Copiado' : 'Copiar enlace'}</button>
              <a className="button" href={link}>Abrir como alumno</a></div>
            <small>Para otro navegador, la misma dirección de la app debe estar accesible.</small>
          </div>}
        </div>
      </aside>
    </div>
  </main>
}
