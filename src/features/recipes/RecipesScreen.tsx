import { useLiveQuery } from '../../lib/awake'
import { motion } from 'motion/react'
import { Camera, ClipboardPaste, PenLine, Plus, Search } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Sheet, SheetAction } from '../../components/Sheet'
import { Empty, Header } from '../../components/Shell'
import { Button, iconProps } from '../../components/ui'
import { recipeFromParsed, saveRecipe } from '../../lib/actions'
import { live } from '../../lib/db'
import { usePhotoUrl } from '../../lib/hooks'
import { pendingPhotos } from '../../lib/photoRecipe'
import { parseRecipe } from '../../lib/recipeParser'
import { navigate } from '../../lib/router'
import { SAMPLE_RECIPE } from '../../lib/sample'
import { formatMinutes, stripAccents } from '../../lib/text'
import type { Recipe } from '../../lib/types'
import { PhotoInputs } from './PhotoImport'
import { totalMinutes } from './parts'

const norm = (s: string) => stripAccents(s.toLowerCase())

export function RecipesScreen() {
  const recipes = useLiveQuery(live.recipes)
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const camera = useRef<HTMLInputElement>(null)

  // L'appareil photo s'ouvre tout de suite ; les pages suivantes s'ajoutent sur l'écran dédié.
  const snap = () => {
    setAdding(false)
    camera.current?.click()
  }
  const onPhotos = (files: File[]) => {
    pendingPhotos.splice(0, pendingPhotos.length, ...files)
    navigate('recettes/photo')
  }

  const shown = useMemo(() => {
    const list = [...(recipes ?? [])].sort((a, b) => b.updatedAt - a.updatedAt)
    const words = norm(q).split(/\s+/).filter(Boolean)
    if (!words.length) return list
    return list.filter((r) => {
      const hay = norm(
        [r.title, r.description ?? '', ...r.ingredientGroups.flatMap((g) => g.items.map((i) => i.name))].join(' '),
      )
      return words.every((w) => hay.includes(w))
    })
  }, [recipes, q])

  const addSample = async () => {
    const r = recipeFromParsed(parseRecipe(SAMPLE_RECIPE)!)
    await saveRecipe(r)
    navigate(`recettes/${r.id}`)
  }

  return (
    <div>
      <Header
        title="Recettes"
        actions={
          <>
            <Button
              variant="primary"
              className="ml-1 h-9 px-3.5 text-[14px]"
              icon={<Plus size={17} strokeWidth={2} />}
              onClick={() => setAdding(true)}
            >
              Ajouter
            </Button>
          </>
        }
        below={
          recipes && recipes.length > 0 ? (
            <div className="mx-auto max-w-3xl px-4 pb-3 md:px-8">
              <label className="flex items-center gap-2.5 rounded-full bg-sunken px-4">
                <Search size={18} strokeWidth={1.75} className="text-ink-3" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Chercher une recette ou un ingrédient"
                  type="search"
                  className="h-11 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-ink-3"
                />
              </label>
            </div>
          ) : undefined
        }
      />
      <main className="mx-auto max-w-5xl px-4 pt-2 pb-[calc(var(--bottom)+32px)] md:px-8">
        {recipes && recipes.length === 0 && (
          <Empty title="Aucune recette">
            <p>Prends une recette en photo, importe-la depuis Claude, ou écris la tienne.</p>
            <div className="mt-6 flex flex-col items-center gap-2">
              <Button variant="primary" size="lg" icon={<Camera size={18} strokeWidth={1.9} />} onClick={snap}>
                Prendre en photo
              </Button>
              <Button variant="ghost" onClick={() => navigate('recettes/importer')}>
                Importer depuis Claude
              </Button>
              <Button variant="ghost" onClick={() => navigate('recettes/nouvelle')}>
                Créer une recette
              </Button>
              <Button variant="ghost" onClick={addSample}>
                Voir un exemple
              </Button>
            </div>
          </Empty>
        )}
        {recipes && recipes.length > 0 && shown.length === 0 && <Empty title="Rien trouvé">Essaie un autre mot.</Empty>}
        <div className="columns-2 gap-3 md:columns-3 md:gap-5">
          {shown.map((r, i) => (
            <RecipeCard key={r.id} recipe={r} index={i} />
          ))}
        </div>
      </main>

      <PhotoInputs camera={camera} onFiles={onPhotos} />
      <Sheet open={adding} onClose={() => setAdding(false)} title="Ajouter une recette">
        <SheetAction icon={<Camera {...iconProps} />} onClick={snap}>
          Prendre en photo
          <span className="block text-[14px] text-ink-3">Une ou plusieurs pages, même écrites à la main</span>
        </SheetAction>
        <SheetAction
          icon={<ClipboardPaste {...iconProps} />}
          onClick={() => {
            setAdding(false)
            navigate('recettes/importer')
          }}
        >
          Coller un texte
          <span className="block text-[14px] text-ink-3">Depuis Claude, ChatGPT, Gemini ou un site</span>
        </SheetAction>
        <SheetAction
          icon={<PenLine {...iconProps} />}
          onClick={() => {
            setAdding(false)
            navigate('recettes/nouvelle')
          }}
        >
          Écrire la recette
        </SheetAction>
      </Sheet>
    </div>
  )
}

function RecipeCard({ recipe, index }: { recipe: Recipe; index: number }) {
  const photo = usePhotoUrl(recipe.photoId)
  const total = totalMinutes(recipe)
  const meta = [total ? formatMinutes(total) : '', `${recipe.servings} pers.`].filter(Boolean).join(' · ')
  return (
    <motion.button
      type="button"
      onClick={() => navigate(`recettes/${recipe.id}`)}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 12) * 0.03, type: 'spring', stiffness: 380, damping: 32 }}
      whileTap={{ scale: 0.98 }}
      className="mb-3 block w-full break-inside-avoid overflow-hidden rounded-3xl bg-surface text-left md:mb-5"
    >
      {photo && <img src={photo} alt="" className="aspect-[4/3] w-full object-cover" />}
      <div className="px-4 pt-3.5 pb-4">
        <div className="font-display text-[18px] leading-snug font-medium tracking-tight">{recipe.title}</div>
        <div className="mt-1 text-[13px] text-ink-3">{meta}</div>
      </div>
    </motion.button>
  )
}
