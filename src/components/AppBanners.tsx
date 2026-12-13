import { AnimatePresence, motion } from 'motion/react'
import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { isAndroid, isMobile, isStandalone, openInAppHref, promptInstall, useInstall } from '../lib/install'
import { getPrefs, setPref } from '../lib/prefs'
import { Button, IconButton } from './ui'

/** Écrans où une saisie ou une cuisine est en cours : on n'y recharge jamais l'app. */
const busy = () => /\/(importer|nouvelle|modifier|cuisiner)(\/|\?|$)/.test(location.hash)

/**
 * Nouvelle version prête : elle s'installe sans rien demander, au moment où personne ne s'en aperçoit.
 * À l'ouverture ou au retour dans l'app (rien n'est encore commencé), sinon dès que l'app passe en
 * arrière-plan. Jamais pendant une saisie ou en cuisine : on attend la sortie de ces écrans.
 */
export function AutoUpdate() {
  const shownAt = useRef(Date.now())
  const {
    needRefresh: [needRefresh],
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

  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState === 'visible') shownAt.current = Date.now()
    }
    document.addEventListener('visibilitychange', onShow)
    return () => document.removeEventListener('visibilitychange', onShow)
  }, [])

  useEffect(() => {
    if (!needRefresh) return
    const apply = () => {
      if (!busy()) void updateServiceWorker(true)
    }
    if (document.visibilityState === 'hidden' || Date.now() - shownAt.current < 8000) apply()
    const onHide = () => {
      if (document.visibilityState === 'hidden') apply()
    }
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
  }, [needRefresh, updateServiceWorker])

  return null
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
