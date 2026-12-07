import { AnimatePresence, motion } from 'motion/react'
import { Minus, Plus } from 'lucide-react'
import { forwardRef, useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')
export { cx }

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-accent-ink font-medium',
  secondary: 'bg-sunken text-ink font-medium',
  ghost: 'text-ink-2 hover:text-ink hover:bg-sunken',
  danger: 'text-accent hover:bg-accent-soft',
}

type ButtonProps = Omit<ComponentProps<typeof motion.button>, 'children'> & {
  variant?: Variant
  icon?: ReactNode
  children?: ReactNode
  size?: 'md' | 'lg'
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', icon, children, className, size = 'md', type = 'button', ...rest },
  ref,
) {
  return (
    <motion.button
      ref={ref}
      type={type}
      whileTap={{ scale: 0.96 }}
      transition={{ type: 'spring', stiffness: 600, damping: 30 }}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-full select-none transition-colors disabled:opacity-40 disabled:pointer-events-none',
        size === 'lg' ? 'h-12 px-6 text-[16px]' : 'h-10 px-4 text-[15px]',
        VARIANTS[variant],
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </motion.button>
  )
})

type IconButtonProps = Omit<ComponentProps<typeof motion.button>, 'children'> & {
  label: string
  children: ReactNode
  tone?: 'default' | 'accent'
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, children, className, tone = 'default', type = 'button', ...rest },
  ref,
) {
  return (
    <motion.button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      whileTap={{ scale: 0.88 }}
      transition={{ type: 'spring', stiffness: 600, damping: 30 }}
      className={cx(
        'grid size-10 shrink-0 place-items-center rounded-full transition-colors disabled:opacity-30 disabled:pointer-events-none',
        tone === 'accent' ? 'bg-accent text-accent-ink' : 'text-ink-2 hover:bg-sunken hover:text-ink',
        className,
      )}
      {...rest}
    >
      {children}
    </motion.button>
  )
})

export const iconProps = { size: 20, strokeWidth: 1.75 } as const

/** Case ronde : se remplit avec un léger ressort, puis la coche se dessine. */
export function CheckCircle({ checked, size = 24 }: { checked: boolean; size?: number }) {
  return (
    <motion.span
      aria-hidden
      className={cx(
        'grid shrink-0 place-items-center rounded-full border-[1.5px] transition-colors duration-200',
        checked ? 'border-accent bg-accent' : 'border-ink-3 bg-transparent',
      )}
      style={{ width: size, height: size }}
      animate={checked ? { scale: [1, 0.82, 1.1, 1] } : { scale: 1 }}
      transition={{ duration: 0.38, times: [0, 0.25, 0.65, 1] }}
    >
      <svg viewBox="0 0 24 24" width={size * 0.66} height={size * 0.66}>
        <motion.path
          d="M5 12.5l4.3 4.3L19 7.3"
          fill="none"
          stroke="var(--accent-ink)"
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={false}
          animate={{ pathLength: checked ? 1 : 0, opacity: checked ? 1 : 0 }}
          transition={{ duration: checked ? 0.26 : 0.12, delay: checked ? 0.1 : 0, ease: 'easeOut' }}
        />
      </svg>
    </motion.span>
  )
}

/** « Tout cocher » et « Tout décocher », au-dessus d'une liste à cocher. */
export function CheckAll({ count, total, onChange }: { count: number; total: number; onChange: (on: boolean) => void }) {
  const link = 'h-9 text-[15px] text-ink-2 transition-colors hover:text-ink disabled:text-ink-3 disabled:opacity-60'
  return (
    <div className="flex items-center gap-4">
      <button type="button" className={link} disabled={count >= total} onClick={() => onChange(true)}>
        Tout cocher
      </button>
      <button type="button" className={link} disabled={count === 0} onClick={() => onChange(false)}>
        Tout décocher
      </button>
    </div>
  )
}

/** Un trait traverse le texte de gauche à droite quand la ligne est cochée. */
export function Strike({ on, children, className }: { on: boolean; children: ReactNode; className?: string }) {
  return (
    <span className={cx('relative inline', className)}>
      <span className={cx('transition-colors duration-300', on ? 'text-ink-3' : '')}>{children}</span>
      <motion.span
        aria-hidden
        className="pointer-events-none absolute left-0 right-0 top-[55%] h-[1.5px] origin-left rounded-full bg-ink-3"
        initial={false}
        animate={{ scaleX: on ? 1 : 0 }}
        transition={{ duration: on ? 0.34 : 0.18, ease: [0.65, 0, 0.35, 1] }}
      />
    </span>
  )
}

/** Nombre qui défile vers le haut ou le bas quand il change. */
export function RollingNumber({ value, className }: { value: number; className?: string }) {
  const prev = useRef(value)
  const dir = value >= prev.current ? 1 : -1
  useEffect(() => {
    prev.current = value
  }, [value])
  return (
    <span className={cx('relative inline-grid overflow-hidden tabular-nums', className)}>
      <AnimatePresence initial={false} mode="popLayout" custom={dir}>
        <motion.span
          key={value}
          custom={dir}
          initial={{ y: `${dir * 70}%`, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: `${dir * -70}%`, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 500, damping: 34 }}
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}

export function Stepper({
  value,
  onChange,
  min = 1,
  max = 50,
  suffix,
}: {
  value: number
  onChange: (v: number) => void
  min?: number
  max?: number
  suffix?: (v: number) => string
}) {
  return (
    <div className="inline-flex items-center gap-1 rounded-full bg-sunken p-1">
      <IconButton label="Moins" className="size-8" disabled={value <= min} onClick={() => onChange(value - 1)}>
        <Minus size={16} strokeWidth={2} />
      </IconButton>
      <span className="min-w-[5.5rem] text-center text-[15px] font-medium">
        <RollingNumber value={value} /> {suffix?.(value)}
      </span>
      <IconButton label="Plus" className="size-8" disabled={value >= max} onClick={() => onChange(value + 1)}>
        <Plus size={16} strokeWidth={2} />
      </IconButton>
    </div>
  )
}

export const inputClass =
  'w-full rounded-2xl bg-sunken px-4 py-3 text-[16px] text-ink placeholder:text-ink-3 outline-none transition-shadow focus:ring-2 focus:ring-accent/40'

export const Input = forwardRef<HTMLInputElement, ComponentProps<'input'>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cx(inputClass, className)} {...rest} />
})

/** Zone de texte qui grandit avec son contenu. */
export function TextArea({ className, value, ...rest }: ComponentProps<'textarea'>) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [value])
  return <textarea ref={ref} rows={1} value={value} className={cx(inputClass, 'resize-none', className)} {...rest} />
}

export function Label({ children }: { children: ReactNode }) {
  return <div className="mb-1.5 px-1 text-[13px] font-medium text-ink-2">{children}</div>
}

export function SectionTitle({ children, className }: { children: ReactNode; className?: string }) {
  return <h2 className={cx('font-display text-[22px] font-medium tracking-tight text-ink', className)}>{children}</h2>
}

export function Overline({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cx('text-[12px] font-medium uppercase tracking-[0.09em] text-ink-3', className)}>{children}</div>
  )
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={cx('relative h-7 w-12 shrink-0 rounded-full transition-colors', on ? 'bg-accent' : 'bg-line')}
    >
      <motion.span
        className="absolute top-1 left-1 size-5 rounded-full bg-surface shadow-sm"
        animate={{ x: on ? 20 : 0 }}
        transition={{ type: 'spring', stiffness: 600, damping: 34 }}
      />
    </button>
  )
}

/** Petit hook : vrai sur un écran large. */
export function useWide(): boolean {
  const [wide, setWide] = useState(() => matchMedia('(min-width: 768px)').matches)
  useEffect(() => {
    const m = matchMedia('(min-width: 768px)')
    const on = () => setWide(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return wide
}
