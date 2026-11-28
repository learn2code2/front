import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, ArrowRight, Backpack, Check, Close, Compass, Pause, Play, Shuffle, User } from 'pixelarticons/react'
import { accessories, cleanUsername, hairColors, hairstyles, maxUsernameLength, outfits, randomAvatar, skins, usernameError } from '../game/avatar.ts'
import type { Avatar } from '../game/avatar.ts'
import { drawAvatar, drawOutfitIcon } from '../game/avatarArt.ts'
import { PixelCanvas } from './PixelCanvas.tsx'
import './avatarEditor.css'

const callSign = (avatar: Avatar) => cleanUsername(avatar.username) || 'Explorador'
const directions = ['Derecha', 'Frente', 'Izquierda', 'Espalda']
const walkFrames = [1, 0, 1, 2]

function AvatarPreview({ avatar }: { avatar: Avatar }) {
  const [direction, setDirection] = useState(1)
  const [walking, setWalking] = useState(false)
  const [frame, setFrame] = useState(0)
  useEffect(() => {
    if (!walking) return
    const timer = window.setInterval(() => setFrame((step) => (step + 1) % walkFrames.length), 135)
    return () => window.clearInterval(timer)
  }, [walking])

  const look = [callSign(avatar), outfits[avatar.outfit].name, skins[avatar.skin].name, hairstyles[avatar.hairstyle],
    hairColors[avatar.hair].name, accessories[avatar.accessory]].join(' · ')
  return <div className="wardrobe-preview">
    <div className="preview-top"><span><Compass aria-hidden="true" /> CUBIERTA 01</span><span>{directions[direction]}</span></div>
    <PixelCanvas width={64} height={60} label={`Vista previa: ${look}`} draw={(ctx) => {
      ctx.fillStyle = '#1f3840'
      ctx.fillRect(0, 0, 64, 60)
      ctx.fillStyle = '#294952'
      for (let x = 4; x < 64; x += 8) ctx.fillRect(x, 0, 1, 60)
      for (let y = 4; y < 60; y += 8) ctx.fillRect(0, y, 64, 1)
      ctx.fillStyle = '#3a6163'
      ctx.fillRect(13, 9, 38, 40)
      ctx.fillStyle = '#304f55'
      ctx.fillRect(15, 11, 34, 38)
      ctx.fillStyle = '#5d8079'
      ctx.fillRect(14, 11, 1, 32)
      ctx.fillRect(49, 11, 1, 32)
      ctx.fillStyle = '#1a303b'
      ctx.fillRect(9, 49, 46, 4)
      ctx.fillRect(14, 53, 36, 3)
      ctx.fillStyle = '#638b84'
      ctx.fillRect(14, 47, 36, 3)
      ctx.fillRect(18, 46, 28, 1)
      ctx.fillStyle = outfits[avatar.outfit].trim
      ctx.fillRect(17, 48, 4, 1)
      ctx.fillRect(43, 48, 4, 1)
      drawAvatar(ctx, avatar, 32, 48, direction, walking ? walkFrames[frame] : 1)
    }} />
    <div className="preview-name"><span>NOMBRE DE LLAMADA</span><strong><bdi>{callSign(avatar)}</bdi></strong></div>
    <div className="preview-controls">
      <button type="button" aria-label="Girar a la izquierda" onClick={() => setDirection((direction + 1) % 4)}><ArrowLeft aria-hidden="true" /></button>
      <button type="button" aria-pressed={walking} onClick={() => setWalking(!walking)}>{walking ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />} Caminata</button>
      <button type="button" aria-label="Girar a la derecha" onClick={() => setDirection((direction + 3) % 4)}><ArrowRight aria-hidden="true" /></button>
    </div>
  </div>
}

function ChoiceGroup({ name, title, value, options, change, display = 'tiles' }: {
  name: string; title: string; value: number; options: readonly (string | { name: string; light: string })[]
  change: (index: number) => void; display?: 'tiles' | 'colors' | 'outfits'
}) {
  const current = options[value]
  return <fieldset className="wardrobe-field">
    <legend>{title}{display === 'colors' && <span>{typeof current === 'string' ? current : current.name}</span>}</legend>
    <div className={`wardrobe-choices ${display}`}>{options.map((choice, index) => {
      const label = typeof choice === 'string' ? choice : choice.name
      return <label className="wardrobe-option" key={label} title={display === 'colors' ? label : undefined}>
        <input type="radio" name={name} value={index} aria-label={label} checked={value === index} onChange={() => change(index)} />
        <span className="choice-display">
          {display === 'colors' && typeof choice !== 'string' && <i aria-hidden="true" style={{ background: choice.light }} />}
          {display === 'outfits' && <span aria-hidden="true"><PixelCanvas width={20} height={16} label={label} draw={(ctx) => drawOutfitIcon(ctx, index)} /></span>}
          {display !== 'colors' && <span>{label}</span>}
        </span>
      </label>
    })}</div>
  </fieldset>
}

export function AvatarEditor({ avatar, onChange }: { avatar: Avatar; onChange: (avatar: Avatar) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const usernameInput = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState(avatar)
  const [error, setError] = useState('')
  const [nameError, setNameError] = useState('')
  const [section, setSection] = useState<'face' | 'gear'>('face')
  const [opened, setOpened] = useState(false)

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const username = cleanUsername(draft.username)
    const message = usernameError(username)
    if (message) {
      setNameError(message)
      usernameInput.current?.focus()
      return
    }
    try {
      onChange({ ...draft, username })
      dialog.current?.close()
    } catch {
      setError('No se pudo guardar el personaje en este navegador.')
    }
  }

  return <>
    <button type="button" className="wardrobe-trigger" aria-label="Editar personaje" aria-describedby="current-avatar-name" onClick={() => {
      setDraft(avatar); setSection('face'); setError(''); setNameError(''); setOpened(true); dialog.current?.showModal()
    }}><PixelCanvas width={24} height={36} label="Tu personaje"
      draw={(ctx) => { ctx.clearRect(0, 0, 24, 36); drawAvatar(ctx, avatar, 12, 33) }} />
      <span><strong id="current-avatar-name"><bdi>{callSign(avatar)}</bdi></strong><small>Vestuario</small></span>
    </button>
    <dialog ref={dialog} className="wardrobe-dialog" aria-labelledby="wardrobe-title" onClose={() => setOpened(false)}>
      <form onSubmit={save}>
        <header className="wardrobe-top">
          <div><span className="wardrobe-kicker">TRIPULACIÓN / FICHA PERSONAL</span><h2 id="wardrobe-title">Vestuario</h2></div>
          <button type="button" className="dialog-close" aria-label="Cerrar vestuario" onClick={() => dialog.current?.close()}><Close aria-hidden="true" /></button>
        </header>
        <div className="wardrobe-grid">
          {opened && <AvatarPreview avatar={draft} />}
          <div className="wardrobe-options">
            <label className="username-field" htmlFor="avatar-username"><span>Nombre de usuario <small>OPCIONAL</small></span>
              <input id="avatar-username" ref={usernameInput} value={draft.username} placeholder="Explorador" maxLength={maxUsernameLength * 2}
                autoComplete="off" spellCheck={false} dir="auto" aria-invalid={Boolean(nameError)} aria-describedby="username-hint"
                onChange={(event) => { setDraft({ ...draft, username: event.target.value }); setNameError('') }} />
            </label>
            <p id="username-hint" className="username-hint" aria-live="polite">{nameError || `De 2 a ${maxUsernameLength} caracteres. Solo se guarda en este navegador.`}</p>
            <div className="wardrobe-sections" role="group" aria-label="Parte del vestuario">
              <button type="button" aria-pressed={section === 'face'} onClick={() => setSection('face')}><User aria-hidden="true" /> Rostro</button>
              <button type="button" aria-pressed={section === 'gear'} onClick={() => setSection('gear')}><Backpack aria-hidden="true" /> Equipo</button>
            </div>
            {section === 'face' ? <>
              <ChoiceGroup name="avatar-skin" title="Tono de piel" value={draft.skin} options={skins} display="colors" change={(skin) => setDraft({ ...draft, skin })} />
              <ChoiceGroup name="avatar-hairstyle" title="Peinado" value={draft.hairstyle} options={hairstyles} change={(hairstyle) => setDraft({ ...draft, hairstyle })} />
              <ChoiceGroup name="avatar-hair" title="Color de pelo" value={draft.hair} options={hairColors} display="colors" change={(hair) => setDraft({ ...draft, hair })} />
            </> : <>
              <ChoiceGroup name="avatar-outfit" title="Atuendo" value={draft.outfit} options={outfits} display="outfits" change={(outfit) => setDraft({ ...draft, outfit })} />
              <ChoiceGroup name="avatar-accessory" title="Accesorio" value={draft.accessory} options={accessories} change={(accessory) => setDraft({ ...draft, accessory })} />
            </>}
          </div>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <footer className="wardrobe-actions">
          <button type="button" className="button" onClick={() => setDraft((value) => randomAvatar(value))}><Shuffle aria-hidden="true" /> Al azar</button>
          <button type="submit" className="button primary"><Check aria-hidden="true" /> Guardar personaje</button>
        </footer>
      </form>
    </dialog>
  </>
}
