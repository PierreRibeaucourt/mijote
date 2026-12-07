import { AnimatePresence, motion } from 'motion/react'
import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { isAndroid, isMobile, isStandalone, openInAppHref, promptInstall, useInstall } from '../lib/install'
import { getPrefs, setPref } from '../lib/prefs'
import { Button, IconButton } from './ui'

/** Nouvelle version prête : on propose, on n'impose pas (pas de rechargement en plein milieu des courses). */
export function UpdateToast() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (!reg) return
      setInterval(() => void reg.update(), 60 * 60 * 1000)
      // Sur téléphone, l'app reste souvent en arrière-plan : on regarde aussi à chaque retour dedans.
      let last = Date.now()
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible' || Date.now() - last < 60_000) return
        last = Date.now()
        void reg.update()
      })
    },
  })
  return (
    <AnimatePresence>
      {needRefresh && (
        <motion.div
          initial={{ opacity: 0, y: -16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -16 }}
          className="fixed inset-x-0 top-0 z-[60] flex justify-center px-3 pt-[calc(env(safe-area-inset-top)+12px)]"
        >
          <div className="flex items-center gap-3 rounded-full bg-ink py-1.5 pr-1.5 pl-5 text-[15px] text-bg shadow-lg">
            Nouvelle version prête
            <Button variant="primary" className="h-9" onClick={() => void updateServiceWorker(true)}>
              Mettre à jour
            </Button>
            <button type="button" aria-label="Plus tard" className="grid size-9 place-items-center" onClick={() => setNeedRefresh(false)}>
              <X size={18} />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

const TWO_WEEKS = 14 * 24 * 3600 * 1000

/** Sur téléphone, dans le navigateur : installer l'app, ou l'ouvrir si elle l'est déjà. */
export function InstallBanner() {
  const { canPrompt, installedElsewhere } = useInstall()
  const [ready, setReady] = useState(false)
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setReady(true), 2500)
    return () => clearTimeout(t)
  }, [])

  const dismissed = Date.now() - (getPrefs().installDismissedAt ?? 0) < TWO_WEEKS
  const show = ready && !hidden && isMobile() && !isStandalone() && (installedElsewhere || (!dismissed && (canPrompt || isAndroid())))

  const dismiss = () => {
    setHidden(true)
    if (!installedElsewhere) setPref('installDismissedAt', Date.now())
  }

  let text: string
  let action: React.ReactNode
  if (installedElsewhere) {
    text = 'Mijote est installée sur ce téléphone.'
    action = (
      <a href={openInAppHref()} className="inline-flex h-9 items-center rounded-full bg-accent px-4 text-[14px] font-medium text-accent-ink">
        Ouvrir l'app
      </a>
    )
  } else if (canPrompt) {
    text = 'Installe Mijote sur ton écran d’accueil.'
    action = (
      <Button variant="primary" className="h-9 px-4 text-[14px]" onClick={() => void promptInstall().then(() => setHidden(true))}>
        Installer
      </Button>
    )
  } else {
    text = 'Pour installer Mijote : menu ⋮, puis « Ajouter à l’écran d’accueil ».'
    action = null
  }

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -20 }}
          transition={{ type: 'spring', stiffness: 400, damping: 34 }}
          className="fixed inset-x-0 top-0 z-50 px-3 pt-[calc(env(safe-area-inset-top)+12px)]"
        >
          <div className="mx-auto flex max-w-md items-center gap-3 rounded-3xl bg-surface py-2 pr-2 pl-5 shadow-[0_8px_30px_rgba(40,28,20,0.14)]">
            <span className="min-w-0 flex-1 text-[15px] leading-snug">{text}</span>
            {action}
            <IconButton label="Fermer" className="size-9" onClick={dismiss}>
              <X size={18} strokeWidth={1.75} />
            </IconButton>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
