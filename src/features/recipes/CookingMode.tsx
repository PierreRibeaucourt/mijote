import { useLiveQuery } from 'dexie-react-hooks'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, ArrowRight, List, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Sheet } from '../../components/Sheet'
import { celebrate } from '../../components/effects'
import { Button, IconButton, Overline, iconProps } from '../../components/ui'
import { db } from '../../lib/db'
import { buzz, chord, softTick } from '../../lib/feedback'
import { goBack } from '../../lib/router'
import { IngredientText, StepText } from './parts'

/** Écran allumé, une étape à la fois, en grand. */
export function CookingMode({ id, query }: { id: string; query: URLSearchParams }) {
  const recipe = useLiveQuery(() => db.recipes.get(id), [id])
  const [i, setI] = useState(0)
  const [dir, setDir] = useState(1)
  const [showIngredients, setShowIngredients] = useState(false)
  const [finished, setFinished] = useState(false)

  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    const take = async () => {
      try {
        lock = (await navigator.wakeLock?.request('screen')) ?? null
      } catch {
        // refusé (batterie faible…) : tant pis
      }
    }
    const again = () => document.visibilityState === 'visible' && void take()
    void take()
    document.addEventListener('visibilitychange', again)
    return () => {
      document.removeEventListener('visibilitychange', again)
      void lock?.release()
    }
  }, [])

  if (!recipe) return null
  const steps = recipe.steps
  const servings = Number(query.get('p')) || recipe.servings
  const factor = servings / recipe.servings
  const step = steps[i]
  const last = i === steps.length - 1

  const go = (d: number) => {
    const n = i + d
    if (n < 0) return
    if (n >= steps.length) {
      setFinished(true)
      celebrate()
      chord()
      buzz([18, 60, 28])
      return
    }
    setDir(d)
    setI(n)
    softTick()
  }

  const close = () => goBack(`recettes/${id}`)

  return (
    <div className="pt-safe pb-safe fixed inset-0 z-40 flex flex-col bg-bg">
      <div className="flex items-center gap-2 px-3 py-2 md:px-8 md:py-5">
        <IconButton label="Quitter le mode cuisine" onClick={close}>
          <X {...iconProps} />
        </IconButton>
        <div className="flex-1 text-center text-[14px] text-ink-3 tabular-nums">
          {finished ? recipe.title : `Étape ${i + 1} sur ${steps.length}`}
        </div>
        <IconButton label="Ingrédients" onClick={() => setShowIngredients(true)}>
          <List {...iconProps} />
        </IconButton>
      </div>
      <div className="mx-4 h-[3px] overflow-hidden rounded-full bg-line md:mx-8">
        <motion.div
          className="h-full origin-left bg-accent"
          animate={{ scaleX: finished ? 1 : (i + 1) / steps.length }}
          transition={{ type: 'spring', stiffness: 240, damping: 30 }}
        />
      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden">
        <AnimatePresence mode="popLayout" custom={dir} initial={false}>
          {finished ? (
            <motion.div
              key="end"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              className="flex h-full flex-col items-center justify-center gap-6 px-8 text-center"
            >
              <div className="font-display text-[44px] font-medium tracking-tight">Bon appétit</div>
              <Button variant="primary" size="lg" onClick={close}>
                Retour à la recette
              </Button>
            </motion.div>
          ) : (
            <motion.div
              key={step?.id ?? i}
              custom={dir}
              variants={{
                enter: (d: number) => ({ x: d * 60, opacity: 0 }),
                center: { x: 0, opacity: 1 },
                exit: (d: number) => ({ x: d * -60, opacity: 0 }),
              }}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
              drag="x"
              dragDirectionLock
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.35}
              onDragEnd={(_, info) => {
                if (info.offset.x < -70 || info.velocity.x < -500) go(1)
                else if (info.offset.x > 70 || info.velocity.x > 500) go(-1)
              }}
              className="absolute inset-0 overflow-y-auto px-6 pt-10 pb-6 md:px-16 md:pt-16"
            >
              <div className="mx-auto max-w-2xl">
                {step?.section && <Overline className="mb-3">{step.section}</Overline>}
                {step?.title && (
                  <h2 className="mb-4 font-display text-[30px] leading-tight font-medium tracking-tight md:text-[38px]">
                    {step.title}
                  </h2>
                )}
                <p className="text-[22px] leading-relaxed md:text-[26px]">
                  {step && <StepText text={step.text} label={`Étape ${i + 1} · ${recipe.title}`} />}
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {!finished && (
        <div className="flex items-center gap-3 px-4 pt-2 pb-4 md:px-8 md:pb-8">
          <Button size="lg" variant="ghost" disabled={i === 0} icon={<ArrowLeft size={19} />} onClick={() => go(-1)}>
            Précédente
          </Button>
          <div className="flex-1" />
          <Button size="lg" variant="primary" onClick={() => go(1)}>
            {last ? 'Terminer' : 'Suivante'}
            {!last && <ArrowRight size={19} />}
          </Button>
        </div>
      )}

      <Sheet open={showIngredients} onClose={() => setShowIngredients(false)} title={`Ingrédients pour ${servings}`}>
        {recipe.ingredientGroups.map((g) => (
          <div key={g.id} className="mb-4">
            {g.name && <Overline className="mb-1">{g.name}</Overline>}
            <ul>
              {g.items.map((it) => (
                <li key={it.id} className="py-1.5 text-[17px] leading-snug">
                  <IngredientText ing={it} factor={factor} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Sheet>
    </div>
  )
}
