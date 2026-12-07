import { AnimatePresence, motion } from 'motion/react'
import { BookOpen, CalendarDays, CloudOff, ListChecks, Pause, Play, Settings, X } from 'lucide-react'
import { useSyncExternalStore, type ReactNode } from 'react'
import { navigate, openTab, tabOf, useRoute, type Tab } from '../lib/router'
import { syncState } from '../lib/sync'
import { dismissTimer, formatClock, remaining, toggleTimer, useNow, useTimers } from '../lib/timers'
import { IconButton, cx, iconProps } from './ui'

const TABS: { tab: Tab; label: string; Icon: typeof ListChecks }[] = [
  { tab: 'liste', label: 'Liste', Icon: ListChecks },
  { tab: 'recettes', label: 'Recettes', Icon: BookOpen },
  { tab: 'semaine', label: 'Semaine', Icon: CalendarDays },
]

export function useSyncStatus() {
  return useSyncExternalStore(syncState.subscribe, syncState.get)
}

/** Icône discrète, seulement quand la synchro ne se fait pas. */
export function SyncIndicator() {
  const s = useSyncStatus()
  if (s !== 'offline' && s !== 'error') return null
  return (
    <IconButton label={s === 'offline' ? 'Hors ligne' : 'Synchro en échec'} onClick={() => navigate('reglages')}>
      <CloudOff {...iconProps} className={s === 'error' ? 'text-accent' : 'text-ink-3'} />
    </IconButton>
  )
}

/** En-tête de page : grand titre à gauche, actions à droite. */
export function Header({
  title,
  actions,
  leading,
  below,
  wide = false,
  settings = true,
}: {
  title: ReactNode
  actions?: ReactNode
  leading?: ReactNode
  below?: ReactNode
  /** Même largeur que les pages en grille (semaine). */
  wide?: boolean
  /** Raccourci vers les réglages sur téléphone (pas sur la page Réglages elle-même). */
  settings?: boolean
}) {
  return (
    <header className="pt-safe sticky top-0 z-20 bg-bg/90 backdrop-blur-md">
      <div className={cx('mx-auto flex items-center gap-1 px-4 pt-4 pb-2 md:pt-8', wide ? 'max-w-6xl md:px-6' : 'max-w-3xl md:px-8')}>
        {leading}
        <h1 className="min-w-0 flex-1 truncate font-display text-[30px] font-medium leading-tight tracking-tight md:text-[34px]">
          {title}
        </h1>
        <div className="-mr-2 flex items-center">
          {actions}
          <SyncIndicator />
          {settings && (
            <IconButton label="Réglages" onClick={() => navigate('reglages')} className="md:hidden">
              <Settings {...iconProps} />
            </IconButton>
          )}
        </div>
      </div>
      {below}
    </header>
  )
}

export function TabBar() {
  const route = useRoute()
  const active = tabOf(route)
  return (
    <nav className="tabbar pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/95 backdrop-blur-md md:hidden">
      <div className="mx-auto flex max-w-md">
        {TABS.map(({ tab, label, Icon }) => {
          const on = active === tab
          return (
            <button
              key={tab}
              type="button"
              data-tab={tab}
              onClick={() => openTab(tab, on)}
              className={cx('flex flex-1 flex-col items-center gap-0.5 pt-2 pb-2', on ? 'text-ink' : 'text-ink-3')}
            >
              <span className="relative grid h-8 w-14 place-items-center">
                {on && (
                  <motion.span
                    layoutId="tab-pill"
                    className="absolute inset-0 rounded-full bg-accent-soft"
                    transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                  />
                )}
                <Icon size={21} strokeWidth={on ? 2 : 1.75} className={cx('relative', on && 'text-accent')} />
              </span>
              <span className="text-[12px] font-medium">{label}</span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}

export function SideNav() {
  const route = useRoute()
  const active = tabOf(route)
  const onSettings = route.path[0] === 'reglages'
  const item = (on: boolean) =>
    cx(
      'relative flex w-full items-center gap-3 rounded-full px-4 py-2.5 text-[15px] font-medium transition-colors',
      on ? 'text-ink' : 'text-ink-2 hover:text-ink',
    )
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line px-4 py-8 md:flex">
      <div className="px-4 pb-8 font-display text-[28px] font-medium tracking-tight">Mijote</div>
      <nav className="flex flex-col gap-1">
        {TABS.map(({ tab, label, Icon }) => {
          const on = active === tab
          return (
            <button key={tab} type="button" data-tab={tab} onClick={() => openTab(tab, on)} className={item(on)}>
              {on && (
                <motion.span
                  layoutId="side-pill"
                  className="absolute inset-0 rounded-full bg-accent-soft"
                  transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                />
              )}
              <Icon size={20} strokeWidth={1.75} className={cx('relative', on && 'text-accent')} />
              <span className="relative">{label}</span>
            </button>
          )
        })}
      </nav>
      <div className="mt-auto">
        <button type="button" onClick={() => navigate('reglages')} className={item(onSettings)}>
          {onSettings && <span className="absolute inset-0 rounded-full bg-accent-soft" />}
          <Settings size={20} strokeWidth={1.75} className={cx('relative', onSettings && 'text-accent')} />
          <span className="relative">Réglages</span>
        </button>
      </div>
    </aside>
  )
}

/** Minuteurs en cours, dans une barre discrète au-dessus des onglets. */
export function TimerBar() {
  const timers = useTimers()
  const now = useNow(timers.some((t) => t.endAt))
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--bottom)+var(--dock)+10px)] z-40 flex flex-col items-center gap-2 px-4 md:bottom-[calc(var(--dock)+24px)] md:items-end md:px-8">
      <AnimatePresence>
        {timers.map((t) => {
          const left = remaining(t, now)
          const running = !!t.endAt
          return (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 20, scale: 0.95 }}
              animate={t.done ? { opacity: 1, y: 0, scale: [1, 1.04, 1] } : { opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={t.done ? { scale: { repeat: Infinity, duration: 1.1 } } : { type: 'spring', stiffness: 450, damping: 34 }}
              className={cx(
                'pointer-events-auto flex w-full max-w-sm items-center gap-2 rounded-full py-1.5 pr-1.5 pl-5 shadow-lg',
                t.done ? 'bg-accent text-accent-ink' : 'bg-ink text-bg',
              )}
            >
              <span className="min-w-0 flex-1 truncate text-[14px]">{t.label}</span>
              <span className="text-[17px] font-semibold tabular-nums">{t.done ? 'Terminé' : formatClock(left)}</span>
              {!t.done && (
                <button
                  type="button"
                  aria-label={running ? 'Pause' : 'Reprendre'}
                  onClick={() => toggleTimer(t.id)}
                  className="grid size-9 place-items-center rounded-full hover:bg-white/10"
                >
                  {running ? <Pause size={18} /> : <Play size={18} />}
                </button>
              )}
              <button
                type="button"
                aria-label="Arrêter"
                onClick={() => dismissTimer(t.id)}
                className="grid size-9 place-items-center rounded-full hover:bg-white/10"
              >
                <X size={18} />
              </button>
            </motion.div>
          )
        })}
      </AnimatePresence>
    </div>
  )
}

/** Page vide ou d'attente, centrée et sobre. */
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center px-6 py-16 text-center">
      <div className="font-display text-[22px] font-medium tracking-tight">{title}</div>
      {children && <div className="mt-2 text-[15px] leading-relaxed text-ink-2">{children}</div>}
    </div>
  )
}
