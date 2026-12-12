import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, Camera, Images, LoaderCircle, X } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Button, IconButton, iconProps } from '../../components/ui'
import { chord } from '../../lib/feedback'
import { MAX_PAGES, PhotoReadError, pendingPhotos, readRecipePhotos } from '../../lib/photoRecipe'
import { goUp, navigate } from '../../lib/router'

interface Page {
  id: number
  file: File
  url: string
}

let nextId = 0
const toPage = (file: File): Page => ({ id: nextId++, file, url: URL.createObjectURL(file) })

/** Champs cachés qui ouvrent l'appareil photo ou la galerie. */
export function PhotoInputs({
  camera,
  gallery,
  onFiles,
}: {
  camera: React.RefObject<HTMLInputElement | null>
  gallery?: React.RefObject<HTMLInputElement | null>
  onFiles: (files: File[]) => void
}) {
  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    if (files.length) onFiles(files)
  }
  return (
    <>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
      {gallery && <input ref={gallery} type="file" accept="image/*" multiple hidden onChange={pick} />}
    </>
  )
}

export function PhotoImport() {
  const [pages, setPages] = useState<Page[]>(() => pendingPhotos.splice(0).map(toPage))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)

  const urls = useRef(pages)
  urls.current = pages
  useEffect(() => () => urls.current.forEach((p) => URL.revokeObjectURL(p.url)), [])

  const add = (files: File[]) => {
    setError(null)
    setPages((cur) => [...cur, ...files.slice(0, MAX_PAGES - cur.length).map(toPage)])
  }

  const remove = (id: number) => {
    setError(null)
    setPages((cur) => {
      const gone = cur.find((p) => p.id === id)
      if (gone) URL.revokeObjectURL(gone.url)
      return cur.filter((p) => p.id !== id)
    })
  }

  const read = async () => {
    setBusy(true)
    setError(null)
    try {
      const text = await readRecipePhotos(pages.map((p) => p.file))
      chord()
      sessionStorage.setItem('mijote:partage', text)
      navigate('recettes/importer', { replace: true })
    } catch (e) {
      setError(e instanceof PhotoReadError ? e.message : "La lecture n'a pas abouti. Réessaie dans un instant.")
      setBusy(false)
    }
  }

  const full = pages.length >= MAX_PAGES

  return (
    <div className="pb-[calc(var(--bottom)+104px)]">
      <PhotoInputs camera={camera} gallery={gallery} onFiles={add} />
      <div className="pt-safe sticky top-0 z-20 bg-bg/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center gap-1 px-2 py-2 md:px-6 md:pt-6">
          <IconButton label="Toutes les recettes" onClick={() => goUp('recettes')}>
            <ArrowLeft {...iconProps} />
          </IconButton>
          <h1 className="flex-1 font-display text-[24px] font-medium tracking-tight">Recette en photo</h1>
        </div>
      </div>

      <div className="mx-auto max-w-3xl px-4 pt-2 md:px-8">
        {pages.length === 0 ? (
          <div className="rounded-3xl bg-surface px-6 py-10 text-center">
            <Camera size={30} strokeWidth={1.5} className="mx-auto text-ink-3" />
            <p className="mx-auto mt-4 max-w-sm text-[16px] leading-relaxed text-ink-2">
              Prends chaque page de la recette en photo, bien à plat et à la lumière. Même écrite à la main.
            </p>
            <div className="mt-6 flex flex-col items-center gap-2">
              <Button
                variant="primary"
                size="lg"
                icon={<Camera size={18} strokeWidth={1.9} />}
                onClick={() => camera.current?.click()}
              >
                Prendre une photo
              </Button>
              <Button variant="ghost" icon={<Images size={18} strokeWidth={1.9} />} onClick={() => gallery.current?.click()}>
                Choisir dans la galerie
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2 md:grid-cols-4 md:gap-3">
              <AnimatePresence initial={false}>
                {pages.map((p) => (
                  <motion.div
                    key={p.id}
                    layout
                    initial={{ opacity: 0, scale: 0.92 }}
                    animate={{ opacity: busy ? 0.55 : 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.92 }}
                    className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-sunken"
                  >
                    <img src={p.url} alt="" className="size-full object-cover" />
                    {!busy && (
                      <button
                        type="button"
                        aria-label="Retirer cette page"
                        onClick={() => remove(p.id)}
                        className="absolute top-1.5 right-1.5 grid size-8 place-items-center rounded-full bg-bg/85 text-ink backdrop-blur"
                      >
                        <X size={16} strokeWidth={2} />
                      </button>
                    )}
                  </motion.div>
                ))}
                {!full && !busy && (
                  <motion.button
                    key="add"
                    layout
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => camera.current?.click()}
                    className="flex aspect-[3/4] flex-col items-center justify-center gap-2 rounded-2xl bg-sunken text-[14px] text-ink-2"
                  >
                    <Camera size={22} strokeWidth={1.6} />
                    Ajouter une page
                  </motion.button>
                )}
              </AnimatePresence>
            </div>
            {!full && !busy && (
              <Button
                variant="ghost"
                className="mt-3"
                icon={<Images size={18} strokeWidth={1.9} />}
                onClick={() => gallery.current?.click()}
              >
                Choisir dans la galerie
              </Button>
            )}
          </>
        )}
        {error && <p className="mt-4 px-2 text-[15px] leading-relaxed text-accent">{error}</p>}
        {busy && (
          <p className="mt-4 px-2 text-[15px] leading-relaxed text-ink-2">
            Lecture en cours. Cela prend en général une vingtaine de secondes.
          </p>
        )}
      </div>

      <AnimatePresence>
        {pages.length > 0 && (
          <motion.div
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 36 }}
            className="fixed inset-x-0 bottom-[var(--bottom)] z-30 px-3 pb-3 md:bottom-6 md:pb-0"
          >
            <div className="mx-auto flex max-w-xl items-center gap-2 rounded-full bg-surface p-1.5 shadow-[0_8px_30px_rgba(40,28,20,0.14)]">
              <span className="min-w-0 flex-1 truncate pl-3 text-[15px] text-ink-2">
                {pages.length} {pages.length > 1 ? 'pages' : 'page'}
              </span>
              <Button
                variant="primary"
                onClick={busy ? undefined : read}
                icon={busy ? <LoaderCircle size={17} strokeWidth={2} className="animate-spin" /> : undefined}
              >
                {busy ? 'Lecture…' : 'Lire la recette'}
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
