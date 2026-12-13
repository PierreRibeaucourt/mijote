import { useLiveQuery } from '../../lib/awake'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, BookOpen, CalendarPlus, ChefHat, Copy, CopyPlus, Ellipsis, Pencil, Share2, ShoppingBasket, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Empty } from '../../components/Shell'
import { Sheet, SheetAction } from '../../components/Sheet'
import { flyTo } from '../../components/effects'
import { toast } from '../../components/toast'
import { Button, CheckAll, CheckCircle, IconButton, Overline, SectionTitle, Stepper, cx, iconProps } from '../../components/ui'
import { addMeal, addToList, deleteRecipe, duplicateRecipe, recipeEntries, redirectedText } from '../../lib/actions'
import { dayName, today, weekStartOf } from '../../lib/dates'
import { db, live } from '../../lib/db'
import { buzz, softTick } from '../../lib/feedback'
import { usePhotoUrl } from '../../lib/hooks'
import { pantryMatcher } from '../../lib/pantry'
import { getPrefs, setPref } from '../../lib/prefs'
import { recipeToText } from '../../lib/recipeText'
import { goUp, navigate } from '../../lib/router'
import { SLOT_LABEL, type Recipe } from '../../lib/types'
import { WeekPicker } from '../week/WeekPicker'
import { BookPicker, booksOf, joinNames } from './Books'
import { CaloriesLine } from './Calories'
import { IngredientText, StepText, recipeMeta } from './parts'

export function RecipePage({ id, query }: { id: string; query: URLSearchParams }) {
  const recipe = useLiveQuery(async () => {
    const r = await db.recipes.get(id)
    return r && !r.deleted ? r : null
  }, [id])
  if (recipe === undefined) return null
  if (recipe === null)
    return (
      <Empty title="Recette introuvable">
        <Button className="mt-4" onClick={() => navigate('recettes', { replace: true })}>
          Voir les recettes
        </Button>
      </Empty>
    )
  return <RecipeView recipe={recipe} query={query} />
}

function RecipeView({ recipe, query }: { recipe: Recipe; query: URLSearchParams }) {
  const [servings, setServings] = useState(() => Number(query.get('p')) || recipe.servings)
  const factor = servings / recipe.servings
  const photo = usePhotoUrl(recipe.photoId)
  const [shopping, setShopping] = useState(query.get('courses') === '1')
  const allIds = useMemo(() => recipe.ingredientGroups.flatMap((g) => g.items.map((i) => i.id)), [recipe])
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  // Ce qu'on a toujours à la maison n'est pas coché d'office.
  const pantry = useLiveQuery(live.pantry)
  const defaultIds = useMemo(() => {
    if (!pantry) return undefined
    const atHome = pantryMatcher(pantry)
    return recipe.ingredientGroups.flatMap((g) => g.items.filter((i) => !atHome(i.name)).map((i) => i.id))
  }, [recipe, pantry])
  const defaultKey = defaultIds?.join(',')
  const [weekOpen, setWeekOpen] = useState(false)
  const [menu, setMenu] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [shelving, setShelving] = useState(false)
  const books = useLiveQuery(live.books, [], [])
  const shelved = booksOf(recipe, books)
  const ingredientsRef = useRef<HTMLDivElement>(null)

  const thisWeek = weekStartOf(today())
  const planned = useLiveQuery(
    () =>
      db.meals
        .where('recipeId')
        .equals(recipe.id)
        .filter((m) => !m.deleted && m.weekStart >= thisWeek && (m.date === null || m.date >= today()))
        .toArray(),
    [recipe.id, thisWeek],
    [],
  )
  const next = [...planned].sort((a, b) => (a.date ?? '9').localeCompare(b.date ?? '9'))[0]

  // Comparée par sa valeur : une relecture de la base ne doit pas défaire ce qu'on a coché.
  useEffect(() => {
    if (shopping && defaultKey !== undefined) setSelected(new Set(defaultKey ? defaultKey.split(',') : []))
  }, [shopping, defaultKey])

  useEffect(() => {
    if (query.get('courses') === '1') ingredientsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [query])

  const toggle = (ids: string[], on: boolean) => {
    setSelected((s) => {
      const n = new Set(s)
      ids.forEach((i) => (on ? n.add(i) : n.delete(i)))
      return n
    })
    softTick()
  }

  const label = (n: number) => `Étape ${n} · ${recipe.title}`

  const addMealTo = async (ws: string, date: string | null, slot: 'midi' | 'gouter' | 'soir' | null) => {
    await addMeal({ weekStart: ws, date, slot, title: recipe.title, recipeId: recipe.id, servings })
    setWeekOpen(false)
    buzz(10)
    const where = date ? `${dayName(date)} ${SLOT_LABEL[slot!].toLowerCase()}` : 'cette semaine, à caser'
    toast(`Prévu ${where}`, { label: 'Voir', run: () => navigate(`semaine/${ws}`) })
  }

  const share = async () => {
    setMenu(false)
    const text = recipeToText(recipe)
    if (navigator.share) {
      try {
        await navigator.share({ title: recipe.title, text })
      } catch {
        // partage annulé
      }
    } else {
      await navigator.clipboard.writeText(text)
      toast('Recette copiée')
    }
  }

  return (
    <div className="pb-[calc(var(--bottom)+var(--dock)+40px)]">
      <div className="pt-safe sticky top-0 z-20 bg-bg/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-2 py-2 md:px-6 md:pt-6">
          <IconButton label="Toutes les recettes" onClick={() => goUp('recettes')}>
            <ArrowLeft {...iconProps} />
          </IconButton>
          <IconButton label="Options" onClick={() => setMenu(true)}>
            <Ellipsis {...iconProps} />
          </IconButton>
        </div>
      </div>

      <article className="mx-auto max-w-3xl px-5 md:px-8">
        {photo && (
          <motion.img
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            src={photo}
            alt=""
            className="mb-6 aspect-[16/10] w-full rounded-3xl object-cover"
          />
        )}
        <h1 className="font-display text-[34px] leading-[1.1] font-medium tracking-tight md:text-[42px]">{recipe.title}</h1>
        {recipe.description && <p className="mt-3 text-[17px] leading-relaxed text-ink-2">{recipe.description}</p>}

        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
          <Stepper value={servings} onChange={setServings} suffix={(v) => (v > 1 ? 'personnes' : 'personne')} />
          {recipeMeta(recipe).length > 0 && (
            <div className="text-[15px] text-ink-2">{recipeMeta(recipe).join(' · ')}</div>
          )}
        </div>

        {next && (
          <button
            type="button"
            onClick={() => navigate(`semaine/${next.weekStart}`)}
            className="mt-4 text-[15px] text-ink-2 underline decoration-line underline-offset-4 hover:text-ink"
          >
            Prévu {next.date ? `${dayName(next.date)} ${SLOT_LABEL[next.slot!].toLowerCase()}` : 'cette semaine, à caser'}
          </button>
        )}

        <button
          type="button"
          onClick={() => setShelving(true)}
          className="mt-3 -ml-0.5 flex items-center gap-2 py-1 text-left text-[15px] text-ink-2 transition-colors hover:text-ink"
        >
          <BookOpen size={17} strokeWidth={1.75} className="shrink-0" />
          {shelved.length ? `Dans ${joinNames(shelved.map((b) => b.name))}` : 'Ranger dans un carnet'}
        </button>
        <div className="mt-1">
          <CaloriesLine recipe={recipe} />
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          <Button
            variant="primary"
            size="lg"
            icon={<ChefHat size={19} strokeWidth={1.9} />}
            onClick={() => navigate(`recettes/${recipe.id}/cuisiner?p=${servings}`)}
          >
            Cuisiner
          </Button>
          <Button
            size="lg"
            icon={<ShoppingBasket size={19} strokeWidth={1.75} />}
            onClick={() => {
              setShopping(true)
              setTimeout(() => ingredientsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
            }}
          >
            Courses
          </Button>
          <Button size="lg" icon={<CalendarPlus size={19} strokeWidth={1.75} />} onClick={() => setWeekOpen(true)}>
            Semaine
          </Button>
        </div>

        <section ref={ingredientsRef} className="mt-10 scroll-mt-20">
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            <SectionTitle>Ingrédients</SectionTitle>
            {shopping && <CheckAll count={selected.size} total={allIds.length} onChange={(on) => toggle(allIds, on)} />}
          </div>
          {recipe.ingredientGroups.map((g) => {
            const ids = g.items.map((i) => i.id)
            const allOn = ids.every((i) => selected.has(i))
            return (
              <div key={g.id} className="mt-4">
                {g.name && (
                  <button
                    type="button"
                    disabled={!shopping}
                    onClick={() => toggle(ids, !allOn)}
                    className="mb-1 flex items-center gap-3 text-left"
                  >
                    <AnimatePresence initial={false}>
                      {shopping && (
                        <motion.span initial={{ width: 0, opacity: 0 }} animate={{ width: 22, opacity: 1 }} exit={{ width: 0, opacity: 0 }}>
                          <CheckCircle checked={allOn} size={22} />
                        </motion.span>
                      )}
                    </AnimatePresence>
                    <Overline>{g.name}</Overline>
                  </button>
                )}
                <ul>
                  {g.items.map((i) => {
                    const on = selected.has(i.id)
                    return (
                      <li key={i.id}>
                        <button
                          type="button"
                          disabled={!shopping}
                          data-ing={i.id}
                          data-fly-label={i.name}
                          onClick={() => toggle([i.id], !on)}
                          className={cx(
                            'flex w-full items-start gap-3 py-[7px] text-left text-[17px] leading-snug',
                            shopping && !on && 'text-ink-3',
                          )}
                        >
                          <AnimatePresence initial={false}>
                            {shopping ? (
                              <motion.span
                                className="mt-[1px] shrink-0"
                                initial={{ width: 0, opacity: 0 }}
                                animate={{ width: 22, opacity: 1 }}
                                exit={{ width: 0, opacity: 0 }}
                              >
                                <CheckCircle checked={on} size={22} />
                              </motion.span>
                            ) : (
                              <span className="mt-[10px] size-[5px] shrink-0 rounded-full bg-ink-3" />
                            )}
                          </AnimatePresence>
                          <IngredientText ing={i} factor={factor} />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
        </section>

        <section className="mt-10">
          <SectionTitle>Étapes</SectionTitle>
          <ol className="mt-4 flex flex-col gap-6">
            {recipe.steps.map((s, n) => (
              <li key={s.id}>
                {s.section && <Overline className="mb-3">{s.section}</Overline>}
                <div className="flex gap-4">
                  <span className="w-6 shrink-0 pt-[1px] text-right font-display text-[20px] leading-tight text-ink-3">{n + 1}</span>
                  <div className="min-w-0 text-[17px] leading-relaxed">
                    {s.title && <p className="font-semibold">{s.title}</p>}
                    <p>
                      <StepText text={s.text} label={label(n + 1)} />
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {recipe.tips && recipe.tips.length > 0 && (
          <section className="mt-10">
            <SectionTitle>Astuces</SectionTitle>
            <ul className="mt-3 flex flex-col gap-2.5">
              {recipe.tips.map((t, i) => (
                <li key={i} className="flex gap-3 text-[16px] leading-relaxed text-ink-2">
                  <span className="mt-[10px] size-[5px] shrink-0 rounded-full bg-ink-3" />
                  {t}
                </li>
              ))}
            </ul>
          </section>
        )}
        {(recipe.notes || recipe.source) && (
          <section className="mt-10 text-[15px] leading-relaxed text-ink-3">
            {recipe.notes && <p className="whitespace-pre-line">{recipe.notes}</p>}
            {recipe.source && <p className="mt-2 truncate">Source : {recipe.source}</p>}
          </section>
        )}
      </article>

      <AnimatePresence>
        {shopping && (
          <ShoppingBar
            count={selected.size}
            onCancel={() => setShopping(false)}
            onAdd={async (storeId, storeName) => {
              const entries = recipeEntries(recipe, servings, selected)
              const sources = [...document.querySelectorAll<HTMLElement>('[data-ing]')].filter((el) =>
                selected.has(el.dataset.ing!),
              )
              const { redirected } = await addToList(storeId, entries)
              flyTo(sources, '[data-tab="liste"]')
              buzz([10, 40, 10])
              setShopping(false)
              const more = redirectedText(redirected)
              toast(
                `${entries.length} ingrédient${entries.length > 1 ? 's' : ''} ajouté${entries.length > 1 ? 's' : ''} à ${storeName}${more ? ` · ${more}` : ''}`,
                { label: 'Voir', run: () => navigate('liste') },
                more ? 6500 : undefined,
              )
            }}
          />
        )}
      </AnimatePresence>

      <BookPicker recipe={recipe} books={books} open={shelving} onClose={() => setShelving(false)} />

      <Sheet open={weekOpen} onClose={() => setWeekOpen(false)} title="Prévoir dans la semaine">
        <WeekPicker onPick={addMealTo} />
      </Sheet>

      <Sheet
        open={menu}
        onClose={() => {
          setMenu(false)
          setConfirmDelete(false)
        }}
        title={recipe.title}
      >
        {confirmDelete ? (
          <div className="flex flex-col gap-4 py-2">
            <p className="text-[16px] text-ink-2">Supprimer cette recette ? Les repas prévus garderont leur nom.</p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                Annuler
              </Button>
              <Button
                variant="primary"
                onClick={async () => {
                  await deleteRecipe(recipe)
                  navigate('recettes', { replace: true })
                  toast('Recette supprimée')
                }}
              >
                Supprimer
              </Button>
            </div>
          </div>
        ) : (
          <>
            <SheetAction icon={<Pencil {...iconProps} />} onClick={() => navigate(`recettes/${recipe.id}/modifier`)}>
              Modifier
            </SheetAction>
            <SheetAction icon={<Share2 {...iconProps} />} onClick={share}>
              Partager
            </SheetAction>
            <SheetAction
              icon={<Copy {...iconProps} />}
              onClick={async () => {
                await navigator.clipboard.writeText(recipeToText(recipe))
                setMenu(false)
                toast('Texte de la recette copié')
              }}
            >
              Copier le texte
            </SheetAction>
            <SheetAction
              icon={<CopyPlus {...iconProps} />}
              onClick={async () => {
                const c = await duplicateRecipe(recipe)
                setMenu(false)
                navigate(`recettes/${c.id}/modifier`)
              }}
            >
              Dupliquer
            </SheetAction>
            <SheetAction icon={<Trash2 {...iconProps} />} tone="danger" onClick={() => setConfirmDelete(true)}>
              Supprimer
            </SheetAction>
          </>
        )}
      </Sheet>
    </div>
  )
}

/** Barre du bas en mode « ajouter aux courses » : magasin et bouton d'ajout. */
function ShoppingBar({
  count,
  onCancel,
  onAdd,
}: {
  count: number
  onCancel: () => void
  onAdd: (storeId: string, storeName: string) => void
}) {
  const stores = useLiveQuery(live.stores, [], [])
  const [storeId, setStoreId] = useState(getPrefs().lastStoreId)
  const store = stores.find((s) => s.id === storeId) ?? stores[0]
  return (
    <motion.div
      initial={{ y: 40, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 40, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 420, damping: 36 }}
      className="fixed inset-x-0 bottom-[var(--bottom)] z-30 px-3 pb-3 md:bottom-6 md:pb-0"
    >
      <div className="mx-auto flex max-w-xl items-center gap-2 rounded-full bg-surface py-1.5 pr-1.5 pl-2 shadow-[0_8px_30px_rgba(40,28,20,0.14)]">
        <IconButton label="Annuler" onClick={onCancel}>
          <X {...iconProps} />
        </IconButton>
        {stores.length > 1 ? (
          <select
            value={store?.id}
            onChange={(e) => {
              setStoreId(e.target.value)
              setPref('lastStoreId', e.target.value)
            }}
            className="h-10 min-w-0 flex-1 truncate bg-transparent text-[15px] text-ink-2 outline-none"
            aria-label="Magasin"
          >
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        ) : (
          <span className="min-w-0 flex-1 truncate text-[15px] text-ink-2">{store?.name}</span>
        )}
        <Button variant="primary" disabled={!count || !store} onClick={() => store && onAdd(store.id, store.name)}>
          Ajouter {count}
        </Button>
      </div>
    </motion.div>
  )
}
