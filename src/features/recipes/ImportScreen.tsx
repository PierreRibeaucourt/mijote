import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, ClipboardPaste, Copy, ScanText } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { celebrate } from '../../components/effects'
import { toast } from '../../components/toast'
import { Button, IconButton, Overline, TextArea, iconProps } from '../../components/ui'
import { attachPhoto, recipeFromParsed, saveRecipe } from '../../lib/actions'
import { chord } from '../../lib/feedback'
import { formatIngredientParts } from '../../lib/quantity'
import { isOnlyUrl, parseRecipe, type ParsedRecipe } from '../../lib/recipeParser'
import { CLAUDE_INSTRUCTION } from '../../lib/recipeText'
import { goUp, navigate } from '../../lib/router'
import { DishImageField } from './DishImageField'
import { recipeMeta } from './parts'

export const DRAFT_KEY = 'mijote:brouillon'

/** La recette lue, avec l'image choisie, passée à la fiche pour être corrigée. */
export type ImportDraft = ParsedRecipe & { photoId?: string }

export function ImportScreen() {
  const [text, setText] = useState(() => sessionStorage.getItem('mijote:partage') ?? '')
  useEffect(() => sessionStorage.removeItem('mijote:partage'), [])
  const parsed = useMemo(() => parseRecipe(text), [text])
  const canPaste = typeof navigator.clipboard?.readText === 'function'
  const [photoId, setPhotoId] = useState<string>()
  const [drawing, setDrawing] = useState(false)
  const saved = useRef<string | null>(null)

  const onImage = (pid?: string) => {
    // Enregistrée pendant la création : l'image rejoint la recette dès qu'elle arrive.
    if (!saved.current) setPhotoId(pid)
    else if (pid) void attachPhoto(saved.current, pid)
  }

  const paste = async () => {
    try {
      setText(await navigator.clipboard.readText())
    } catch {
      toast('Colle le texte dans la zone avec un appui long')
    }
  }

  const save = async () => {
    if (!parsed) return
    const r = recipeFromParsed(parsed, { photoId })
    saved.current = r.id
    await saveRecipe(r)
    if (drawing) toast("L'image arrive dans un instant")
    celebrate()
    chord()
    navigate(`recettes/${r.id}`, { replace: true })
  }

  const correct = () => {
    if (!parsed) return
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ ...parsed, photoId } satisfies ImportDraft))
    navigate('recettes/nouvelle?import=1', { replace: true })
  }

  const ingredientCount = parsed?.ingredientGroups.reduce((n, g) => n + g.items.length, 0) ?? 0

  return (
    <div className={parsed ? 'pb-[calc(var(--bottom)+104px)]' : 'pb-[calc(var(--bottom)+40px)]'}>
      <div className="pt-safe sticky top-0 z-20 bg-bg/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center gap-1 px-2 py-2 md:px-6 md:pt-6">
          <IconButton label="Toutes les recettes" onClick={() => goUp('recettes')}>
            <ArrowLeft {...iconProps} />
          </IconButton>
          <h1 className="flex-1 font-display text-[24px] font-medium tracking-tight">Importer une recette</h1>
          <IconButton label="Lire une recette en photo" onClick={() => navigate('recettes/photo', { replace: true })}>
            <ScanText {...iconProps} />
          </IconButton>
          {canPaste && (
            <Button icon={<ClipboardPaste size={17} strokeWidth={1.9} />} onClick={paste} className="mr-2">
              Coller
            </Button>
          )}
        </div>
      </div>

      <div className="mx-auto grid max-w-5xl gap-6 px-4 pt-2 md:grid-cols-2 md:px-8">
        <div>
          <TextArea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Colle ici la recette copiée depuis Claude, ChatGPT ou Gemini."
            className="min-h-[38vh] rounded-3xl px-5 py-4 text-[15px] leading-relaxed md:min-h-[60vh]"
          />
          {text.trim() && !parsed && (
            <p className="mt-3 px-2 text-[15px] text-ink-2">
              {isOnlyUrl(text)
                ? "Ce lien ne peut pas être lu. Dans Claude, fais un appui long sur la réponse, choisis « Copier », puis colle le texte ici."
                : 'Je ne trouve pas de recette dans ce texte : il me faut au moins des ingrédients ou des étapes.'}
            </p>
          )}
        </div>

        <div>
          <AnimatePresence mode="wait">
            {parsed ? (
              <motion.div
                key="preview"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="rounded-3xl bg-surface p-5 md:p-6"
              >
                <DishImageField
                  className="mb-5"
                  photoId={photoId}
                  onChange={onImage}
                  onDrawing={setDrawing}
                  recipe={() => recipeFromParsed(parsed)}
                />
                <div className="font-display text-[26px] leading-tight font-medium tracking-tight">{parsed.title}</div>
                {parsed.description && <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{parsed.description}</p>}
                <p className="mt-3 text-[14px] text-ink-3">
                  {[
                    `Pour ${parsed.servings ?? 4} personnes`,
                    `${ingredientCount} ingrédients`,
                    `${parsed.steps.length} étapes`,
                    ...recipeMeta(parsed),
                  ].join(' · ')}
                </p>
                <div className="mt-5 flex flex-col gap-4">
                  {parsed.ingredientGroups.map((g) => (
                    <div key={g.id}>
                      {g.name && <Overline className="mb-1">{g.name}</Overline>}
                      <ul className="text-[15px] leading-relaxed">
                        {g.items.map((i) => {
                          const p = formatIngredientParts(i)
                          return (
                            <li key={i.id}>
                              {p.amount && <span className="font-semibold">{p.amount} </span>}
                              {p.rest}
                            </li>
                          )
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
                {parsed.steps.length > 0 && (
                  <div className="mt-6">
                    <Overline className="mb-2">Étapes</Overline>
                    <ol className="flex flex-col gap-2 text-[15px] leading-relaxed">
                      {parsed.steps.map((s, n) => (
                        <li key={s.id} className="flex gap-3">
                          <span className="w-5 shrink-0 text-right text-ink-3 tabular-nums">{n + 1}</span>
                          <span className="min-w-0">
                            {s.title && <span className="font-semibold">{s.title} : </span>}
                            {s.text}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
                {parsed.tips.length > 0 && (
                  <div className="mt-6">
                    <Overline className="mb-2">Astuces</Overline>
                    <ul className="flex flex-col gap-2 text-[15px] leading-relaxed text-ink-2">
                      {parsed.tips.map((t, n) => (
                        <li key={n}>{t}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </motion.div>
            ) : (
              <motion.div key="help" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <Instruction />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Toujours à portée de pouce, même au bas d'un long aperçu. */}
      <AnimatePresence>
        {parsed && (
          <motion.div
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 36 }}
            className="fixed inset-x-0 bottom-[var(--bottom)] z-30 px-3 pb-3 md:bottom-6 md:pb-0"
          >
            <div className="mx-auto flex max-w-xl items-center gap-2 rounded-full bg-surface p-1.5 shadow-[0_8px_30px_rgba(40,28,20,0.14)]">
              <span className="min-w-0 flex-1 truncate pl-3 text-[15px] text-ink-2">{parsed.title}</span>
              <Button onClick={correct} disabled={drawing}>
                Corriger
              </Button>
              <Button variant="primary" onClick={save}>
                Enregistrer
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** La consigne à coller dans Claude, avec un bouton pour la copier. */
export function Instruction() {
  return (
    <div className="rounded-3xl bg-surface p-5 md:p-6">
      <div className="font-display text-[19px] font-medium tracking-tight">Pour des imports sans retouche</div>
      <p className="mt-2 text-[15px] leading-relaxed text-ink-2">
        Colle cette consigne dans Claude, dans Paramètres, Profil, Préférences personnelles. Ses recettes arriveront
        toujours dans un format que Mijote lit parfaitement.
      </p>
      <pre className="mt-4 max-h-56 overflow-auto rounded-2xl bg-sunken p-4 font-sans text-[13px] leading-relaxed whitespace-pre-wrap text-ink-2">
        {CLAUDE_INSTRUCTION}
      </pre>
      <Button
        className="mt-4"
        icon={<Copy size={17} strokeWidth={1.9} />}
        onClick={async () => {
          await navigator.clipboard.writeText(CLAUDE_INSTRUCTION)
          toast('Consigne copiée')
        }}
      >
        Copier la consigne
      </Button>
    </div>
  )
}
