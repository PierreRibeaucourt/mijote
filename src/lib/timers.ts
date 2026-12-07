import { useEffect, useState, useSyncExternalStore } from 'react'
import { buzz, ring } from './feedback'

export interface Timer {
  id: string
  label: string
  totalMs: number
  /** Heure de fin quand il tourne, null en pause. */
  endAt: number | null
  remainingMs: number
  done: boolean
}

const KEY = 'mijote:minuteurs'
let timers: Timer[] = (() => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as Timer[]
  } catch {
    return []
  }
})()

const listeners = new Set<() => void>()
function commit(next: Timer[]) {
  timers = next
  localStorage.setItem(KEY, JSON.stringify(next))
  listeners.forEach((l) => l())
  schedule()
}

export function useTimers(): Timer[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => timers,
  )
}

export function remaining(t: Timer, now = Date.now()): number {
  return t.endAt ? Math.max(0, t.endAt - now) : t.remainingMs
}

export function startTimer(label: string, minutes: number) {
  const ms = minutes * 60_000
  if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission()
  commit([...timers, { id: crypto.randomUUID(), label, totalMs: ms, endAt: Date.now() + ms, remainingMs: ms, done: false }])
}

export function toggleTimer(id: string) {
  commit(
    timers.map((t) => {
      if (t.id !== id || t.done) return t
      return t.endAt
        ? { ...t, endAt: null, remainingMs: remaining(t) }
        : { ...t, endAt: Date.now() + t.remainingMs }
    }),
  )
}

export function dismissTimer(id: string) {
  commit(timers.filter((t) => t.id !== id))
}

function notify(t: Timer) {
  ring()
  buzz([250, 120, 250, 120, 500])
  if (document.visibilityState === 'visible') return
  if (!('Notification' in window) || Notification.permission !== 'granted') return
  void navigator.serviceWorker?.ready.then((reg) =>
    reg.showNotification('Minuteur terminé', { body: t.label, tag: t.id, requireInteraction: true }),
  )
}

let loop: ReturnType<typeof setInterval> | undefined

function check() {
  const now = Date.now()
  let changed = false
  const next = timers.map((t) => {
    if (!t.done && t.endAt && t.endAt <= now) {
      changed = true
      notify(t)
      return { ...t, done: true, endAt: null, remainingMs: 0 }
    }
    return t
  })
  if (changed) commit(next)
}

function schedule() {
  const running = timers.some((t) => t.endAt && !t.done)
  if (running && !loop) loop = setInterval(check, 500)
  if (!running && loop) {
    clearInterval(loop)
    loop = undefined
  }
}
schedule()
document.addEventListener('visibilitychange', check)

/** Re-rend le composant toutes les demi-secondes, pour afficher un compte à rebours. */
export function useNow(active: boolean): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!active) return
    const i = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(i)
  }, [active])
  return now
}

export function formatClock(ms: number): string {
  const s = Math.ceil(ms / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const mm = String(m).padStart(h ? 2 : 1, '0')
  return h ? `${h}:${mm}:${String(sec).padStart(2, '0')}` : `${mm}:${String(sec).padStart(2, '0')}`
}
