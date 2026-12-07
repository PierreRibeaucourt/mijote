import { getPrefs } from './prefs'

/** Sons générés à la volée (aucun fichier) et vibrations courtes. */

let ctx: AudioContext | null = null

function audio(): AudioContext | null {
  if (!getPrefs().sound) return null
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch {
    return null
  }
}

function note(ac: AudioContext, freq: number, at: number, length: number, gain: number, type: OscillatorType = 'sine') {
  const o = ac.createOscillator()
  const g = ac.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, at)
  o.frequency.exponentialRampToValueAtTime(freq * 1.012, at + length)
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(gain, at + 0.008)
  g.gain.exponentialRampToValueAtTime(0.0001, at + length)
  o.connect(g).connect(ac.destination)
  o.start(at)
  o.stop(at + length + 0.02)
}

// Gamme pentatonique : chaque article coché sonne un cran plus haut.
const PENTA = [0, 2, 4, 7, 9]
const freqOf = (step: number) => {
  const octave = Math.floor(step / 5)
  return 523.25 * 2 ** ((PENTA[step % 5] + 12 * octave) / 12)
}

export function tick(step: number) {
  const ac = audio()
  if (!ac) return
  const f = freqOf(Math.min(step, 12))
  const t = ac.currentTime
  note(ac, f, t, 0.16, 0.12)
  note(ac, f * 2, t, 0.08, 0.03, 'triangle')
}

export function softTick() {
  const ac = audio()
  if (!ac) return
  note(ac, 392, ac.currentTime, 0.09, 0.06)
}

export function chord() {
  const ac = audio()
  if (!ac) return
  const t = ac.currentTime
  ;[523.25, 659.25, 783.99, 1046.5].forEach((f, i) => note(ac, f, t + i * 0.07, 0.5, 0.08))
}

export function ring() {
  const ac = audio()
  if (!ac) return
  const t = ac.currentTime
  for (let i = 0; i < 3; i++) {
    note(ac, 880, t + i * 0.32, 0.18, 0.18, 'triangle')
    note(ac, 1318.5, t + i * 0.32 + 0.09, 0.14, 0.1)
  }
}

export function buzz(pattern: number | number[] = 10) {
  if (getPrefs().vibration) navigator.vibrate?.(pattern)
}
