const key = 'code2escape:v1:sound'
const notes = {
  step: [540],
  blocked: [185, 125],
  enter: [392, 523, 659],
}
let context: AudioContext | undefined

export function soundEnabled() {
  try { return localStorage.getItem(key) === 'on' } catch { return false }
}

export function saveSound(enabled: boolean) {
  try { localStorage.setItem(key, enabled ? 'on' : 'off') } catch { /* Disponible solo durante esta vista. */ }
}

export async function playSound(effect: keyof typeof notes) {
  try {
    const audio = context ??= new AudioContext()
    if (audio.state !== 'running') await audio.resume()
    const start = audio.currentTime
    notes[effect].forEach((frequency, i) => {
      const at = start + i * .065
      const oscillator = audio.createOscillator()
      const gain = audio.createGain()
      oscillator.type = effect === 'blocked' ? 'triangle' : 'square'
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(.0001, at)
      gain.gain.exponentialRampToValueAtTime(.035, at + .008)
      gain.gain.exponentialRampToValueAtTime(.0001, at + .07)
      oscillator.connect(gain).connect(audio.destination)
      oscillator.start(at)
      oscillator.stop(at + .075)
    })
  } catch { /* El navegador puede bloquear el audio sin impedir jugar. */ }
}
