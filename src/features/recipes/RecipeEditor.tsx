import { arrayMove } from '@dnd-kit/sortable'
import { motion } from 'motion/react'
import { ImagePlus, LoaderCircle, Plus, Sparkles, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { SortableRows } from '../../components/SortableRows'
import { toast } from '../../components/toast'
import { Button, IconButton, Input, Label, SectionTitle, Stepper, TextArea, cx, iconProps } from '../../components/ui'
import { recipeFromParsed, saveRecipe, storePhoto, updateMeal } from '../../lib/actions'
import { db } from '../../lib/db'
import { usePhotoUrl } from '../../lib/hooks'
import { parseIngredient } from '../../lib/ingredient'
import { parseDraft, type ParsedRecipe } from '../../lib/recipeParser'
import { createRecipeImage, ImageError } from '../../lib/recipeImage'
import { recipeToText } from '../../lib/recipeText'
import { goBack, goUp, navigate } from '../../lib/router'
import { uid } from '../../lib/text'
import type { Ingredient, Recipe } from '../../lib/types'
import { DRAFT_KEY } from './ImportScreen'

const emptyIngredient = (): Ingredient => ({ id: uid(), raw: '', name: '' })

function blank(title = ''): Recipe {
  return {
    id: uid(),
    title,
    servings: 4,
    ingredientGroups: [{ id: uid(), items: [emptyIngredient()] }],
    steps: [{ id: uid(), text: '' }],
    createdAt: Date.now(),
    updatedAt: 0,
  }
}

/** La fiche garde toujours une ligne d'ingrédient et une étape à remplir. */
function withRows(d: Recipe): Recipe {
  if (!d.ingredientGroups.length) d.ingredientGroups = [{ id: uid(), items: [emptyIngredient()] }]
  if (!d.steps.length) d.steps = [{ id: uid(), text: '' }]
  return d
}

/** Nettoie le brouillon : lignes vides retirées, ingrédients relus. */
function finalize(d: Recipe): Recipe {
  const groups = d.ingredientGroups
    .map((g) => ({
      ...g,
      name: g.name?.trim() || undefined,
      items: g.items.filter((i) => i.raw.trim()).map((i) => ({ ...parseIngredient(i.raw), id: i.id })),
    }))
    .filter((g) => g.items.length)
  return {
    ...d,
    title: d.title.trim(),
    description: d.description?.trim() || undefined,
    servings: Math.max(1, d.servings || 1),
    ingredientGroups: groups,
    steps: d.steps
      .filter((s) => s.text.trim())
      .map((s) => ({ ...s, text: s.text.trim(), title: s.title?.trim() || undefined })),
    tips: d.tips?.map((t) => t.trim()).filter(Boolean),
    notes: d.notes?.trim() || undefined,
    source: d.source?.trim() || undefined,
  }
}

export function RecipeEditor({ id, query }: { id?: string; query: URLSearchParams }) {
  const [draft, setDraft] = useState<Recipe | null>(null)
  const [mode, setMode] = useState<'form' | 'text'>('form')
  const [text, setText] = useState('')
  const [textBase, setTextBase] = useState('')
  const [saving, setSaving] = useState(false)
  const mealId = query.get('repas')
  const focusNext = useRef<string | null>(null)
  const inputs = useRef(new Map<string, HTMLInputElement | HTMLTextAreaElement>())
  const fileInput = useRef<HTMLInputElement>(null)
  const photo = usePhotoUrl(draft?.photoId)
  const [drawing, setDrawing] = useState(false)

  useEffect(() => {
    void (async () => {
      if (id) {
        const r = await db.recipes.get(id)
        setDraft(r ? structuredClone(r) : blank())
        return
      }
      const raw = query.get('import') ? sessionStorage.getItem(DRAFT_KEY) : null
      if (raw) setDraft(recipeFromParsed(JSON.parse(raw) as ParsedRecipe))
      else setDraft(blank(query.get('titre') ?? ''))
    })()
    // Chargé une seule fois : la suite vit dans le brouillon.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  useLayoutEffect(() => {
    if (focusNext.current) {
      inputs.current.get(focusNext.current)?.focus()
      focusNext.current = null
    }
  })

  if (!draft) return null

  const update = (fn: (d: Recipe) => void) =>
    setDraft((d) => {
      const c = structuredClone(d!)
      fn(c)
      return c
    })

  /** Fait dessiner le plat. Une photo déjà là reste récupérable : « Annuler » la remet. */
  async function draw() {
    if (!draft || drawing) return
    setDrawing(true)
    const before = draft.photoId
    try {
      const pid = await storePhoto(await createRecipeImage(draft))
      update((d) => {
        d.photoId = pid
      })
      if (before) {
        toast('Nouvelle image', {
          label: 'Annuler',
          run: () =>
            update((d) => {
              d.photoId = before
            }),
        })
      }
    } catch (e) {
      toast(e instanceof ImageError ? e.message : "L'image n'a pas pu être créée. Réessaie dans un instant.")
    } finally {
      setDrawing(false)
    }
  }

  const bind = (key: string) => (el: HTMLInputElement | HTMLTextAreaElement | null) => {
    if (el) inputs.current.set(key, el)
    else inputs.current.delete(key)
  }

  /** Le brouillon tel que le texte le décrit ; texte inchangé, la fiche reste telle quelle. */
  const fromText = () => (text === textBase ? draft : withRows(recipeFromParsed(parseDraft(text), draft)))

  const switchMode = (m: 'form' | 'text') => {
    if (m === mode) return
    if (m === 'text') {
      const t = recipeToText(finalize(draft))
      setText(t)
      setTextBase(t)
    } else {
      setDraft(fromText())
    }
    setMode(m)
  }

  const save = async () => {
    const final = finalize(mode === 'text' ? fromText() : draft)
    if (!final.title) {
      toast('Donne un nom à la recette')
      inputs.current.get('title')?.focus()
      return
    }
    setSaving(true)
    await saveRecipe(final)
    if (mealId) {
      const m = await db.meals.get(mealId)
      if (m) await updateMeal(m, { recipeId: final.id, title: final.title, servings: m.servings ?? final.servings })
    }
    sessionStorage.removeItem(DRAFT_KEY)
    toast('Recette enregistrée')
    if (id) goUp(`recettes/${final.id}`)
    else navigate(`recettes/${final.id}`, { replace: true })
  }

  const cancel = () => (id ? goUp(`recettes/${id}`) : goBack('recettes'))

  const minutesField = (label: string, key: 'prepMinutes' | 'cookMinutes' | 'restMinutes') => (
    <div>
      <Label>{label}</Label>
      <div className="relative">
        <Input
          inputMode="numeric"
          value={draft[key] ?? ''}
          onChange={(e) => {
            const v = parseInt(e.target.value.replace(/\D/g, ''), 10)
            update((d) => {
              d[key] = Number.isFinite(v) ? v : undefined
            })
          }}
          className="pr-12"
        />
        <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-[14px] text-ink-3">min</span>
      </div>
    </div>
  )

  return (
    <div className="pb-[calc(var(--bottom)+48px)]">
      <div className="pt-safe sticky top-0 z-20 bg-bg/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-2 py-2 md:px-6 md:pt-6">
          <IconButton label="Annuler" onClick={cancel}>
            <X {...iconProps} />
          </IconButton>
          <div className="flex flex-1 justify-center">
            <div className="flex rounded-full bg-sunken p-1 text-[14px] font-medium">
              {(['form', 'text'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => switchMode(m)}
                  className={cx('relative rounded-full px-4 py-1.5', mode === m ? 'text-ink' : 'text-ink-3')}
                >
                  {mode === m && (
                    <motion.span
                      layoutId="editor-mode"
                      className="absolute inset-0 rounded-full bg-surface shadow-sm"
                      transition={{ type: 'spring', stiffness: 500, damping: 36 }}
                    />
                  )}
                  <span className="relative">{m === 'form' ? 'Fiche' : 'Texte'}</span>
                </button>
              ))}
            </div>
          </div>
          <Button variant="primary" onClick={save} disabled={saving} className="mr-1">
            Enregistrer
          </Button>
        </div>
      </div>

      <div className="mx-auto max-w-3xl px-4 pt-4 md:px-8">
        {mode === 'text' ? (
          <TextArea
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="min-h-[70vh] rounded-3xl px-5 py-4 font-mono text-[14px] leading-relaxed"
          />
        ) : (
          <div className="flex flex-col gap-8">
            <div>
              <input type="file" accept="image/*" hidden ref={fileInput} onChange={async (e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (!f) return
                try {
                  const pid = await storePhoto(f)
                  update((d) => {
                    d.photoId = pid
                  })
                } catch {
                  toast("Cette image n'a pas pu être lue")
                }
              }} />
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
                    <Button
                      className="bg-surface/90 backdrop-blur"
                      onClick={() =>
                        update((d) => {
                          d.photoId = undefined
                        })
                      }
                    >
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

            <div className="flex flex-col gap-3">
              <input
                ref={bind('title')}
                value={draft.title}
                onChange={(e) =>
                  update((d) => {
                    d.title = e.target.value
                  })
                }
                placeholder="Nom de la recette"
                className="w-full bg-transparent font-display text-[32px] leading-tight font-medium tracking-tight outline-none placeholder:text-ink-3"
              />
              <TextArea
                value={draft.description ?? ''}
                onChange={(e) =>
                  update((d) => {
                    d.description = e.target.value
                  })
                }
                placeholder="Une phrase de description (facultatif)"
              />
            </div>

            <div className="flex flex-col gap-4">
              <div>
                <Label>Pour combien de personnes</Label>
                <Stepper
                  value={draft.servings}
                  onChange={(v) =>
                    update((d) => {
                      d.servings = v
                    })
                  }
                  suffix={(v) => (v > 1 ? 'personnes' : 'personne')}
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                {minutesField('Préparation', 'prepMinutes')}
                {minutesField('Cuisson', 'cookMinutes')}
                {minutesField('Repos', 'restMinutes')}
              </div>
            </div>

            <section>
              <SectionTitle>Ingrédients</SectionTitle>
              <p className="mt-1 mb-3 text-[14px] text-ink-3">Une ligne par ingrédient, par exemple « 200 g de farine ».</p>
              {draft.ingredientGroups.map((g, gi) => (
                <div key={g.id} className="mb-5">
                  {(draft.ingredientGroups.length > 1 || g.name) && (
                    <div className="mb-1 flex items-center gap-1">
                      <input
                        value={g.name ?? ''}
                        onChange={(e) =>
                          update((d) => {
                            d.ingredientGroups[gi].name = e.target.value
                          })
                        }
                        placeholder="Nom du groupe, ex. Pour la sauce"
                        className="h-10 min-w-0 flex-1 bg-transparent px-2 text-[13px] font-medium tracking-[0.06em] text-ink-2 uppercase outline-none placeholder:normal-case placeholder:tracking-normal placeholder:text-ink-3"
                      />
                      {draft.ingredientGroups.length > 1 && (
                        <IconButton
                          label="Supprimer le groupe"
                          onClick={() =>
                            update((d) => {
                              d.ingredientGroups.splice(gi, 1)
                            })
                          }
                        >
                          <X size={17} strokeWidth={1.75} />
                        </IconButton>
                      )}
                    </div>
                  )}
                  <SortableRows
                    items={g.items}
                    onMove={(a, b) =>
                      update((d) => {
                        d.ingredientGroups[gi].items = arrayMove(d.ingredientGroups[gi].items, a, b)
                      })
                    }
                  >
                    {(item, ii) => (
                      <div className="flex items-center gap-1">
                        <input
                          ref={bind(item.id)}
                          value={item.raw}
                          onChange={(e) =>
                            update((d) => {
                              d.ingredientGroups[gi].items[ii].raw = e.target.value
                            })
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              const n = emptyIngredient()
                              focusNext.current = n.id
                              update((d) => {
                                d.ingredientGroups[gi].items.splice(ii + 1, 0, n)
                              })
                            } else if (e.key === 'Backspace' && !item.raw && g.items.length > 1) {
                              e.preventDefault()
                              focusNext.current = g.items[Math.max(0, ii - 1)].id
                              update((d) => {
                                d.ingredientGroups[gi].items.splice(ii, 1)
                              })
                            }
                          }}
                          placeholder="ex. 2 gousses d'ail"
                          enterKeyHint="next"
                          className="h-12 min-w-0 flex-1 border-b border-line bg-transparent text-[16px] outline-none placeholder:text-ink-3 focus:border-accent"
                        />
                        <IconButton
                          label="Retirer"
                          className="text-ink-3"
                          onClick={() =>
                            update((d) => {
                              const items = d.ingredientGroups[gi].items
                              items.splice(ii, 1)
                              if (!items.length) items.push(emptyIngredient())
                            })
                          }
                        >
                          <X size={16} strokeWidth={1.75} />
                        </IconButton>
                      </div>
                    )}
                  </SortableRows>
                  <Button
                    variant="ghost"
                    className="mt-1"
                    icon={<Plus size={17} strokeWidth={1.75} />}
                    onClick={() => {
                      const n = emptyIngredient()
                      focusNext.current = n.id
                      update((d) => {
                        d.ingredientGroups[gi].items.push(n)
                      })
                    }}
                  >
                    Ingrédient
                  </Button>
                </div>
              ))}
              <Button
                variant="ghost"
                icon={<Plus size={17} strokeWidth={1.75} />}
                onClick={() =>
                  update((d) => {
                    d.ingredientGroups.push({ id: uid(), name: '', items: [emptyIngredient()] })
                  })
                }
              >
                Groupe d'ingrédients
              </Button>
            </section>

            <section>
              <SectionTitle>Étapes</SectionTitle>
              <div className="mt-3 flex flex-col gap-3">
                <SortableRows
                  items={draft.steps}
                  onMove={(a, b) =>
                    update((d) => {
                      d.steps = arrayMove(d.steps, a, b)
                    })
                  }
                >
                  {(s, si) => (
                    <div className="mb-3 flex items-start gap-2">
                      <span className="w-5 shrink-0 pt-[11px] text-right font-display text-[18px] text-ink-3">{si + 1}</span>
                      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                        {s.section !== undefined && (
                          <input
                            value={s.section}
                            onChange={(e) =>
                              update((d) => {
                                d.steps[si].section = e.target.value
                              })
                            }
                            placeholder="Partie"
                            className="h-9 bg-transparent px-1 text-[13px] font-medium tracking-[0.06em] text-ink-2 uppercase outline-none"
                          />
                        )}
                        <input
                          value={s.title ?? ''}
                          onChange={(e) =>
                            update((d) => {
                              d.steps[si].title = e.target.value
                            })
                          }
                          placeholder="Titre court (facultatif)"
                          className="h-10 bg-transparent px-1 text-[16px] font-semibold outline-none placeholder:font-normal placeholder:text-ink-3"
                        />
                        <TextArea
                          value={s.text}
                          onChange={(e) =>
                            update((d) => {
                              d.steps[si].text = e.target.value
                            })
                          }
                          placeholder="Ce qu'il faut faire, avec les durées en chiffres (10 min)"
                        />
                      </div>
                      <IconButton
                        label="Retirer l'étape"
                        className="mt-1 text-ink-3"
                        onClick={() =>
                          update((d) => {
                            d.steps.splice(si, 1)
                            if (!d.steps.length) d.steps.push({ id: uid(), text: '' })
                          })
                        }
                      >
                        <X size={16} strokeWidth={1.75} />
                      </IconButton>
                    </div>
                  )}
                </SortableRows>
              </div>
              <Button
                variant="ghost"
                icon={<Plus size={17} strokeWidth={1.75} />}
                onClick={() =>
                  update((d) => {
                    d.steps.push({ id: uid(), text: '' })
                  })
                }
              >
                Étape
              </Button>
            </section>

            <section className="flex flex-col gap-4">
              <div>
                <Label>Astuces, une par ligne</Label>
                <TextArea
                  value={(draft.tips ?? []).join('\n')}
                  onChange={(e) =>
                    update((d) => {
                      d.tips = e.target.value.split('\n')
                    })
                  }
                />
              </div>
              <div>
                <Label>Notes</Label>
                <TextArea
                  value={draft.notes ?? ''}
                  onChange={(e) =>
                    update((d) => {
                      d.notes = e.target.value
                    })
                  }
                />
              </div>
              <div>
                <Label>Source</Label>
                <Input
                  value={draft.source ?? ''}
                  onChange={(e) =>
                    update((d) => {
                      d.source = e.target.value
                    })
                  }
                  placeholder="ex. Claude, un lien, un livre"
                />
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  )
}
