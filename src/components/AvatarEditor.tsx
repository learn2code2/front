import { useRef, useState } from 'react'
import { Check, Shuffle, User } from 'pixelarticons/react'
import { hairColors, outfits, randomAvatar, skins } from '../game/avatar.ts'
import type { Avatar } from '../game/avatar.ts'
import { drawAvatar } from '../game/avatarArt.ts'
import { PixelCanvas } from './PixelCanvas.tsx'

const options = [
  { key: 'skin', title: 'Tono de piel', choices: skins },
  { key: 'outfit', title: 'Atuendo', choices: outfits },
  { key: 'hair', title: 'Color de pelo', choices: hairColors },
] as const

export function AvatarEditor({ avatar, onChange }: { avatar: Avatar; onChange: (avatar: Avatar) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [draft, setDraft] = useState(avatar)
  const [error, setError] = useState('')
  const [facing, setFacing] = useState(1)
  const look = (value: Avatar) => `${outfits[value.outfit].name} · ${skins[value.skin].name} · ${hairColors[value.hair].name}`

  function save() {
    try {
      onChange(draft)
      dialog.current?.close()
    } catch {
      setError('No se pudo guardar el personaje en este navegador.')
    }
  }

  return <>
    <button type="button" className="wardrobe-trigger" aria-label="Editar personaje" onClick={() => {
      setDraft(avatar); setFacing(1); setError(''); dialog.current?.showModal()
    }}><PixelCanvas width={22} height={25} label="Tu personaje"
      draw={(ctx) => { ctx.clearRect(0, 0, 22, 25); drawAvatar(ctx, avatar, 11, 23) }} />
      <span><strong>Vestuario</strong><small>{outfits[avatar.outfit].name}</small></span>
    </button>
    <dialog ref={dialog} className="wardrobe-dialog" aria-labelledby="wardrobe-title">
      <form method="dialog" className="wardrobe-top">
        <div><span className="eyebrow"><User aria-hidden="true" /> FICHA DEL EQUIPO</span><h2 id="wardrobe-title">Vestuario</h2></div>
        <button type="submit" className="dialog-close" aria-label="Cerrar vestuario">×</button>
      </form>
      <div className="wardrobe-grid">
        <div className="wardrobe-preview">
          <PixelCanvas width={48} height={42} label={`Vista previa: ${look(draft)}`} draw={(ctx) => {
            ctx.clearRect(0, 0, 48, 42)
            ctx.fillStyle = '#447174'
            ctx.fillRect(8, 32, 32, 2)
            ctx.fillRect(12, 34, 24, 2)
            drawAvatar(ctx, draft, 24, 31, facing)
          }} />
          <button type="button" className="button" onClick={() => setFacing((facing + 1) % 4)}>Girar vista</button>
        </div>
        <div className="wardrobe-options">
          {options.map(({ key, title, choices }) => <fieldset key={key}>
            <legend>{title}</legend>
            <div className="swatches">{choices.map((choice, index) => <label className="swatch" key={choice.name} title={choice.name}>
              <input type="radio" name={`avatar-${key}`} value={index} aria-label={choice.name}
                checked={draft[key] === index} onChange={() => setDraft({ ...draft, [key]: index })} />
              <i style={{ background: choice.light }} />
              {key === 'outfit' && <span>{choice.name}</span>}
            </label>)}</div>
          </fieldset>)}
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="wardrobe-actions">
        <button type="button" className="button" onClick={() => setDraft(randomAvatar(draft))}><Shuffle aria-hidden="true" /> Al azar</button>
        <button type="button" className="button primary" onClick={save}><Check aria-hidden="true" /> Guardar personaje</button>
      </div>
    </dialog>
  </>
}
