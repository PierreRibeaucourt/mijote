import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { Button, Input, Label, cx } from '../../components/ui'
import { goBack } from '../../lib/router'
import { continueWithoutAccount, signIn, signUp, useAuth } from '../../lib/session'

export function AuthScreen() {
  const auth = useAuth()
  // « reset » : mot de passe oublié, avec un code de remise donné par l'administrateur du serveur.
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const fromApp = auth.status === 'local'

  const submit = async () => {
    setBusy(true)
    setError(null)
    const res = mode === 'in' ? await signIn(email.trim(), password) : await signUp(email.trim(), password, code)
    setBusy(false)
    if (res) setError(res)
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

        {          <>
            <div className="mt-10 flex rounded-full bg-sunken p-1 text-[15px] font-medium">
              {(['in', 'up'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setMode(m)
                    setError(null)
                  }}
                  className={cx('relative flex-1 rounded-full py-2', (mode === 'reset' ? 'up' : mode) === m ? 'text-ink' : 'text-ink-3')}
                >
                  {(mode === 'reset' ? 'up' : mode) === m && (
                    <motion.span
                      layoutId="auth-mode"
                      className="absolute inset-0 rounded-full bg-surface shadow-sm"
                      transition={{ type: 'spring', stiffness: 500, damping: 36 }}
                    />
                  )}
                  <span className="relative">{m === 'in' ? 'Se connecter' : mode === 'reset' ? 'Mot de passe' : 'Créer un compte'}</span>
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
                <Label>{mode === 'reset' ? 'Nouveau mot de passe' : 'Mot de passe'}</Label>
                <Input
                  type="password"
                  autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
                  required
                  minLength={mode === 'in' ? undefined : 8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              {mode !== 'in' && (
                <div>
                  <Label>{mode === 'reset' ? 'Code de remise' : "Code d'invitation"}</Label>
                  <Input
                    autoComplete="one-time-code"
                    autoCapitalize="characters"
                    spellCheck={false}
                    required
                    placeholder="XXXX-XXXX-XXXX-XXXX"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                  />
                  <p className="mt-2 px-1 text-[14px] leading-snug text-ink-3">
                    {mode === 'reset'
                      ? "Demande un code de remise à celui qui gère le serveur de Mijote. Il ne sert qu'une fois."
                      : "Mijote est sur invitation : demande un code à celui qui gère le serveur. Il ne sert qu'une fois."}
                  </p>
                </div>
              )}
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
                {mode === 'in' ? 'Se connecter' : mode === 'reset' ? 'Changer le mot de passe' : 'Créer mon compte'}
              </Button>
            </form>
            {mode === 'in' && (
              <button
                type="button"
                onClick={() => {
                  setMode('reset')
                  setError(null)
                }}
                className="mt-4 w-full text-center text-[15px] text-ink-2 underline decoration-line underline-offset-4"
              >
                Mot de passe oublié ?
              </button>
            )}
          </>
        }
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
