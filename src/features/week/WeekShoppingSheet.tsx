import { useLiveQuery } from '../../lib/awake'
import { useEffect, useMemo, useState } from 'react'
import { Sheet } from '../../components/Sheet'
import { flyTo } from '../../components/effects'
import { toast } from '../../components/toast'
import { Button, CheckAll, CheckCircle, Overline, cx } from '../../components/ui'
import { addToList, recipeEntries, redirectedText, type ListEntry } from '../../lib/actions'
import { dayName } from '../../lib/dates'
import { live } from '../../lib/db'
import { buzz, softTick } from '../../lib/feedback'
import { pantryMatcher } from '../../lib/pantry'
import { getPrefs, setPref } from '../../lib/prefs'
import { navigate } from '../../lib/router'
import { SLOT_LABEL, type Meal, type Recipe } from '../../lib/types'
import { IngredientText } from '../recipes/parts'

/** Ingrédients de toutes les recettes de la semaine, à cocher avant de les ajouter. */
export function WeekShoppingSheet({
  open,
  onClose,
  meals,
  recipes,
}: {
  open: boolean
  onClose: () => void
  meals: Meal[]
  recipes: Map<string, Recipe>
}) {
  const planned = useMemo(
    () =>
      meals
        .filter((m) => m.recipeId && recipes.has(m.recipeId))
        .sort((a, b) => (a.date ?? '9').localeCompare(b.date ?? '9') || (a.slot ?? '').localeCompare(b.slot ?? '')),
    [meals, recipes],
  )
  const key = (m: Meal, ingId: string) => `${m.id}:${ingId}`
  const allKeys = useMemo(
    () => planned.flatMap((m) => recipes.get(m.recipeId!)!.ingredientGroups.flatMap((g) => g.items.map((i) => key(m, i.id)))),
    [planned, recipes],
  )
  // Ce qu'on a toujours à la maison n'est pas coché d'office.
  const pantry = useLiveQuery(live.pantry)
  const defaultKey = useMemo(() => {
    if (!pantry) return undefined
    const atHome = pantryMatcher(pantry)
    return planned
      .flatMap((m) =>
        recipes
          .get(m.recipeId!)!
          .ingredientGroups.flatMap((g) => g.items.filter((i) => !atHome(i.name)).map((i) => key(m, i.id))),
      )
      .join('|')
  }, [planned, recipes, pantry])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  // Comparée par sa valeur : une relecture de la base ne doit pas défaire ce qu'on a coché.
  useEffect(() => {
    if (open && defaultKey !== undefined) setSelected(new Set(defaultKey ? defaultKey.split('|') : []))
  }, [open, defaultKey])

  const stores = useLiveQuery(live.stores, [], [])
  const [storeId, setStoreId] = useState(getPrefs().lastStoreId)
  const store = stores.find((s) => s.id === storeId) ?? stores[0]

  const add = async () => {
    if (!store) return
    const entries: ListEntry[] = []
    for (const m of planned) {
      const r = recipes.get(m.recipeId!)!
      const only = new Set(r.ingredientGroups.flatMap((g) => g.items).filter((i) => selected.has(key(m, i.id))).map((i) => i.id))
      if (only.size) entries.push(...recipeEntries(r, m.servings ?? r.servings, only))
    }
    const sources = [...document.querySelectorAll<HTMLElement>('[data-week-ing]')].filter((el) => selected.has(el.dataset.weekIng!))
    const { ids, redirected } = await addToList(store.id, entries)
    onClose()
    setTimeout(() => flyTo(sources, '[data-tab="liste"]'), 50)
    buzz([10, 40, 10])
    const more = redirectedText(redirected)
    toast(
      `${ids.length} article${ids.length > 1 ? 's' : ''} dans la liste ${store.name}${more ? ` · ${more}` : ''}`,
      { label: 'Voir', run: () => navigate('liste') },
      more ? 6500 : undefined,
    )
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Courses de la semaine"
      footer={
        <div className="flex items-center gap-3">
          {stores.length > 1 ? (
            <select
              value={store?.id}
              aria-label="Magasin"
              onChange={(e) => {
                setStoreId(e.target.value)
                setPref('lastStoreId', e.target.value)
              }}
              className="h-10 min-w-0 flex-1 bg-transparent text-[15px] text-ink-2 outline-none"
            >
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="min-w-0 flex-1 text-[15px] text-ink-2">{store?.name}</span>
          )}
          <Button variant="primary" disabled={!selected.size} onClick={add}>
            Ajouter {selected.size}
          </Button>
        </div>
      }
    >
      <div className="-mt-2 mb-3 flex justify-end">
        <CheckAll
          count={selected.size}
          total={allKeys.length}
          onChange={(on) => {
            setSelected(new Set(on ? allKeys : []))
            softTick()
          }}
        />
      </div>
      {planned.map((m) => {
        const r = recipes.get(m.recipeId!)!
        const servings = m.servings ?? r.servings
        const factor = servings / r.servings
        return (
          <div key={m.id} className="mb-5">
            <div className="mb-1 flex items-baseline justify-between gap-3">
              <div className="font-display text-[18px] font-medium tracking-tight">{r.title}</div>
              <Overline>{m.date ? `${dayName(m.date)} ${SLOT_LABEL[m.slot!].toLowerCase()}` : 'à caser'}</Overline>
            </div>
            {r.ingredientGroups.flatMap((g) => g.items).map((i) => {
              const k = key(m, i.id)
              const on = selected.has(k)
              return (
                <button
                  key={k}
                  type="button"
                  data-week-ing={k}
                  data-fly-label={i.name}
                  onClick={() => {
                    setSelected((s) => {
                      const n = new Set(s)
                      if (on) n.delete(k)
                      else n.add(k)
                      return n
                    })
                    softTick()
                  }}
                  className={cx('flex w-full items-start gap-3 py-1.5 text-left text-[16px] leading-snug', !on && 'text-ink-3')}
                >
                  <CheckCircle checked={on} size={22} />
                  <IngredientText ing={i} factor={factor} />
                </button>
              )
            })}
            <div className="mt-1 text-[13px] text-ink-3">Pour {servings} personnes</div>
          </div>
        )
      })}
    </Sheet>
  )
}
