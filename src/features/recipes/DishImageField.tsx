import { ImagePlus, LoaderCircle, Sparkles } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from '../../components/toast'
import { Button, IconButton } from '../../components/ui'
import { storePhoto } from '../../lib/actions'
import { usePhotoUrl } from '../../lib/hooks'
import { createRecipeImage, ImageError } from '../../lib/recipeImage'
import type { Recipe } from '../../lib/types'

/**
 * L'image du plat : une photo prise ou choisie dans la galerie, ou une image créée d'après la recette.
 * Une image remplacée par une image créée reste récupérable : « Annuler » la remet.
 */
export function DishImageField({
  photoId,
  onChange,
  recipe,
  onDrawing,
  className,
}: {
  photoId?: string
  onChange: (photoId: string | undefined) => void
  /** La recette telle qu'elle est au moment de créer l'image. */
  recipe: () => Recipe
  onDrawing?: (drawing: boolean) => void
  className?: string
}) {
  const fileInput = useRef<HTMLInputElement>(null)
  const photo = usePhotoUrl(photoId)
  const [drawing, setDrawing] = useState(false)

  const busy = (b: boolean) => {
    setDrawing(b)
    onDrawing?.(b)
  }

  async function draw() {
    if (drawing) return
    busy(true)
    const before = photoId
    try {
      onChange(await storePhoto(await createRecipeImage(recipe())))
      if (before) toast('Nouvelle image', { label: 'Annuler', run: () => onChange(before) })
    } catch (e) {
      toast(e instanceof ImageError ? e.message : "L'image n'a pas pu être créée. Réessaie dans un instant.")
    } finally {
      busy(false)
    }
  }

  return (
    <div className={className}>
      <input
        type="file"
        accept="image/*"
        hidden
        ref={fileInput}
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          try {
            onChange(await storePhoto(f))
          } catch {
            toast("Cette image n'a pas pu être lue")
          }
        }}
      />
      {photo ? (
        <div className="relative">
          <img src={photo} alt="" className="aspect-[16/10] w-full rounded-3xl object-cover" />
          {drawing && (
            <div className="absolute inset-0 grid place-items-center rounded-3xl bg-surface/60 backdrop-blur-sm">
              <LoaderCircle size={24} strokeWidth={1.75} className="animate-spin text-ink-2" />
            </div>
          )}
          <div className="absolute right-3 bottom-3 flex gap-2">
            <IconButton
              label="Créer une autre image"
              className="bg-surface/90 text-ink backdrop-blur"
              onClick={draw}
              disabled={drawing}
            >
              <Sparkles size={18} strokeWidth={1.75} />
            </IconButton>
            <Button className="bg-surface/90 backdrop-blur" onClick={() => fileInput.current?.click()}>
              Changer
            </Button>
            <Button className="bg-surface/90 backdrop-blur" onClick={() => onChange(undefined)}>
              Retirer
            </Button>
          </div>
        </div>
      ) : drawing ? (
        <div className="grid aspect-[16/10] w-full place-items-center rounded-3xl bg-sunken">
          <div className="flex items-center gap-2 text-[15px] text-ink-2">
            <LoaderCircle size={18} strokeWidth={1.75} className="animate-spin" />
            Création de l'image…
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button icon={<ImagePlus size={18} strokeWidth={1.75} />} onClick={() => fileInput.current?.click()}>
            Ajouter une photo
          </Button>
          <Button icon={<Sparkles size={18} strokeWidth={1.75} />} onClick={draw}>
            Créer une image
          </Button>
        </div>
      )}
    </div>
  )
}
