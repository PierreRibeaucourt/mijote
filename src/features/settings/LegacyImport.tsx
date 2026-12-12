import { CloudDownload, LoaderCircle } from 'lucide-react'
import { useState } from 'react'
import { Sheet } from '../../components/Sheet'
import { toast } from '../../components/toast'
import { Button, Input, Label, iconProps } from '../../components/ui'
import { LegacyError, importLegacy, legacyAvailable } from '../../lib/legacy'

/** Récupérer, une fois, les données de l'ancienne adresse de Mijote. */
export function LegacyImport({ email: initial }: { email: string }) {
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState(initial)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState('')
  const [error, setError] = useState<string | null>(null)
  if (!legacyAvailable) return null

  const run = async () => {
    setBusy(true)
    setError(null)
    try {
      const { records, photos } = await importLegacy(email, password, setStep)
      setOpen(false)
      setPassword('')
      toast(`${records} éléments et ${photos} photo${photos > 1 ? 's' : ''} récupérés`)
    } catch (e) {
      setError(e instanceof LegacyError ? e.message : 'La récupération a échoué. Réessaie dans un instant.')
    } finally {
      setBusy(false)
      setStep('')
    }
  }

  return (
    <>
      <Button variant="ghost" className="-ml-4" icon={<CloudDownload {...iconProps} />} onClick={() => setOpen(true)}>
        Récupérer l'ancienne version
      </Button>
      <Sheet open={open} onClose={() => !busy && setOpen(false)} title="Récupérer l'ancienne version">
        <p className="text-[15px] leading-relaxed text-ink-2">
          Recettes, listes, carnets et repas de l'ancienne adresse de Mijote sont recopiés ici, puis envoyés sur le nouveau
          serveur. Il suffit de le faire une fois, sur un seul appareil.
        </p>
        <form
          className="mt-5 flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            void run()
          }}
        >
          <div>
            <Label>E-mail de l'ancien compte</Label>
            <Input type="email" autoComplete="off" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <Label>Mot de passe de l'ancien compte</Label>
            <Input type="password" autoComplete="off" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {error && <p className="px-1 text-[15px] text-accent">{error}</p>}
          {busy && step && <p className="px-1 text-[15px] text-ink-2">{step}</p>}
          <div className="flex justify-end">
            <Button
              type="submit"
              variant="primary"
              disabled={busy}
              icon={busy ? <LoaderCircle size={17} strokeWidth={2} className="animate-spin" /> : undefined}
            >
              Récupérer
            </Button>
          </div>
        </form>
      </Sheet>
    </>
  )
}
