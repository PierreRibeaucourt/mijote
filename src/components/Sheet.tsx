import { AnimatePresence, motion, useDragControls } from 'motion/react'
import { X } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { IconButton, cx, useWide } from './ui'

let openCount = 0

/** Panneau qui monte du bas sur téléphone, fenêtre centrée sur ordinateur. */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  className,
}: {
  open: boolean
  onClose: () => void
  title?: ReactNode
  children: ReactNode
  footer?: ReactNode
  className?: string
}) {
  const wide = useWide()
  const drag = useDragControls()

  useEffect(() => {
    if (!open) return
    openCount++
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      if (--openCount === 0) document.body.style.overflow = ''
    }
  }, [open, onClose])

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50">
          <motion.div
            className="absolute inset-0 bg-[#1a1410]/35"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            className={cx(
              'absolute flex max-h-[90dvh] flex-col bg-surface shadow-[0_-8px_40px_rgba(40,28,20,0.12)]',
              wide
                ? 'top-1/2 left-1/2 w-[min(520px,calc(100vw-48px))] -translate-x-1/2 -translate-y-1/2 rounded-[28px]'
                : 'inset-x-0 bottom-0 rounded-t-[28px] pb-safe',
              className,
            )}
            initial={wide ? { opacity: 0, scale: 0.96 } : { y: '100%' }}
            animate={wide ? { opacity: 1, scale: 1 } : { y: 0 }}
            exit={wide ? { opacity: 0, scale: 0.97 } : { y: '100%' }}
            transition={wide ? { duration: 0.18 } : { type: 'spring', stiffness: 420, damping: 38 }}
            drag={wide ? false : 'y'}
            dragControls={drag}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.7 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 110 || info.velocity.y > 700) onClose()
            }}
          >
            {!wide && (
              <div
                className="flex shrink-0 cursor-grab touch-none justify-center pt-2.5 pb-1"
                onPointerDown={(e) => drag.start(e)}
              >
                <span className="h-1 w-10 rounded-full bg-line" />
              </div>
            )}
            {title !== undefined && (
              <div
                className="flex shrink-0 items-center gap-2 px-5 pt-2 pb-2 md:pt-5"
                onPointerDown={(e) => !wide && drag.start(e)}
              >
                <div className="min-w-0 flex-1 font-display text-[21px] font-medium tracking-tight">{title}</div>
                <IconButton label="Fermer" onClick={onClose} className="-mr-2">
                  <X size={20} strokeWidth={1.75} />
                </IconButton>
              </div>
            )}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">{children}</div>
            {footer && <div className="shrink-0 border-t border-line px-5 py-3">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

/** Ligne d'action dans un panneau : icône à gauche, texte, éventuellement un détail. */
export function SheetAction({
  icon,
  children,
  detail,
  onClick,
  tone = 'default',
}: {
  icon?: ReactNode
  children: ReactNode
  detail?: ReactNode
  onClick: () => void
  tone?: 'default' | 'danger'
}) {
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.985 }}
      onClick={onClick}
      className={cx(
        '-mx-2 flex w-[calc(100%+1rem)] items-center gap-3.5 rounded-2xl px-3 py-3 text-left text-[16px] transition-colors hover:bg-sunken',
        tone === 'danger' ? 'text-accent' : 'text-ink',
      )}
    >
      {icon && <span className={tone === 'danger' ? 'text-accent' : 'text-ink-2'}>{icon}</span>}
      <span className="min-w-0 flex-1">{children}</span>
      {detail && <span className="text-[14px] text-ink-3">{detail}</span>}
    </motion.button>
  )
}
