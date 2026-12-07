import { AnimatePresence, motion } from 'motion/react'
import { useSyncExternalStore } from 'react'

interface Toast {
  id: number
  text: string
  action?: { label: string; run: () => void }
}

let current: Toast | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let seq = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function toast(text: string, action?: Toast['action'], ms = 4500) {
  current = { id: ++seq, text, action }
  emit()
  clearTimeout(timer)
  timer = setTimeout(() => {
    current = null
    emit()
  }, ms)
}

function hide() {
  clearTimeout(timer)
  current = null
  emit()
}

export function Toaster() {
  const t = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
  )
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--bottom)+var(--dock)+14px)] z-[60] flex justify-center px-4 md:bottom-[calc(var(--dock)+32px)]">
      <AnimatePresence mode="popLayout">
        {t && (
          <motion.div
            key={t.id}
            role="status"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 500, damping: 36 }}
            className="pointer-events-auto flex max-w-md items-center gap-4 rounded-full bg-ink py-2.5 pr-2.5 pl-5 text-[15px] text-bg shadow-lg"
          >
            <span className="min-w-0 flex-1">{t.text}</span>
            {t.action && (
              <button
                type="button"
                className="rounded-full px-3 py-1.5 font-semibold underline-offset-4 hover:underline"
                onClick={() => {
                  t.action!.run()
                  hide()
                }}
              >
                {t.action.label}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
