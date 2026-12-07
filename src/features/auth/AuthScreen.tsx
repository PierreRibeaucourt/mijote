import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { Button, Input, Label, cx } from '../../components/ui'
import { goBack } from '../../lib/router'
import { continueWithoutAccount, signIn, signUp, useAuth } from '../../lib/session'

export function AuthScreen() {
  const auth = useAuth()
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const fromApp = auth.status === 'local'

  const submit = async () => {
    setBusy(true)
    setError(null)
    const res = mode === 'in' ? await signIn(email.trim(), password) : await signUp(email.trim(), password)
    setBusy(false)
    if (res === 'confirm') setSent(true)
    else if (res) setError(res)
    else if (fromApp) goBack('liste')
  }

  return (
    <div className="flex min-h-dvh items-center justify-center px-6 pt-[calc(env(safe-area-inset-top)+48px)] pb-12">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 300, damping: 30 }}
        className="w-full max-w-sm"
      >
        <div className="font-display text-[52px] leading-none font-medium tracking-tight">Mijote</div>
        <p className="mt-3 text-[17px] text-ink-2">Recettes, liste de courses et repas de la semaine.</p>

        {sent ? (
          <div className="mt-10 rounded-3xl bg-surface p-6">
            <div className="font-display text-[21px] font-medium tracking-tight">Vérifie ta boîte mail</div>
            <p className="mt-2 text-[15px] leading-relaxed text-ink-2">
              Un lien de confirmation est parti à {email}. Ouvre-le sur cet appareil pour activer ton compte.
            </p>
          </div>
        ) : (
          <>
            <div className="mt-10 flex rounded-full bg-sunken p-1 text-[15px] font-medium">
              {(['in', 'up'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setMode(m)
                    setError(null)
                  }}
                  className={cx('relative flex-1 rounded-full py-2', mode === m ? 'text-ink' : 'text-ink-3')}
                >
                  {mode === m && (
                    <motion.span
                      layoutId="auth-mode"
                      className="absolute inset-0 rounded-full bg-surface shadow-sm"
                      transition={{ type: 'spring', stiffness: 500, damping: 36 }}
                    />
                  )}
                  <span className="relative">{m === 'in' ? 'Se connecter' : 'Créer un compte'}</span>
                </button>
              ))}
            </div>
            <form
              className="mt-6 flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault()
                void submit()
              }}
            >
              <div>
                <Label>E-mail</Label>
                <Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div>
                <Label>Mot de passe</Label>
                <Input
                  type="password"
                  autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <AnimatePresence>
                {error && (
                  <motion.p
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="px-1 text-[15px] text-accent"
                  >
                    {error}
                  </motion.p>
                )}
              </AnimatePresence>
              <Button type="submit" variant="primary" size="lg" disabled={busy} className="mt-2">
                {mode === 'in' ? 'Se connecter' : 'Créer mon compte'}
              </Button>
            </form>
          </>
        )}
        <div className="mt-6 text-center">
          {fromApp ? (
            <Button variant="ghost" onClick={() => goBack('liste')}>
              Retour
            </Button>
          ) : (
            <Button variant="ghost" onClick={() => void continueWithoutAccount()}>
              Continuer sans compte
            </Button>
          )}
        </div>
      </motion.div>
    </div>
  )
}
