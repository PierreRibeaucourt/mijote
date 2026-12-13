import { useLiveQuery } from '../../lib/awake'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowUp } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { IconButton, cx } from '../../components/ui'
import { toast } from '../../components/toast'
import { addToList } from '../../lib/actions'
import { live } from '../../lib/db'
import { softTick } from '../../lib/feedback'
import { parseIngredient } from '../../lib/ingredient'
import { capitalize, productKey } from '../../lib/text'
import type { ListItem, Store } from '../../lib/types'

/** Champ d'ajout rapide, fixé en bas : comprend « 2 kg pommes ». */
export function AddBar({ store, items, onAdded }: { store: Store; items: ListItem[]; onAdded: (ids: string[]) => void }) {
  const [text, setText] = useState('')
  const [focused, setFocused] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const history = useLiveQuery(live.productAisles, [], [])

  const suggestions = useMemo(() => {
    const q = productKey(parseIngredient(text).name || text)
    if (!q) return []
    const open = new Set(items.filter((i) => !i.checked).map((i) => productKey(i.name)))
    const seen = new Set<string>()
    return [...history]
      .sort((a, b) => b.usedAt - a.usedAt)
      .filter((p) => {
        if (seen.has(p.key) || open.has(p.key) || p.key === q) return false
        seen.add(p.key)
        return p.key.startsWith(q) || p.key.includes(` ${q}`)
      })
      .slice(0, 4)
  }, [text, history, items])

  const add = async (value: string) => {
    const p = parseIngredient(value)
    if (!p.name.trim()) return
    const { ids, redirected } = await addToList(store.id, [{ name: p.name, qty: p.qty, unit: p.unit, note: p.note }])
    setText('')
    softTick()
    onAdded(ids)
    if (redirected.length) toast(`Ajouté à la ligne ${capitalize(redirected[0].into)}`)
    input.current?.focus()
  }

  const addSuggestion = (name: string) => {
    const p = parseIngredient(text)
    void add(p.qty !== undefined ? `${p.raw.replace(p.name, '').trim()} ${name}` : name)
  }

  return (
    <div className="fixed inset-x-0 bottom-[var(--bottom)] z-30 md:sticky md:bottom-0 md:pb-6">
      <div className="mx-auto max-w-3xl px-3 pb-3 md:px-8 md:pb-0">
        <AnimatePresence>
          {focused && suggestions.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.15 }}
              className="mb-2 overflow-hidden rounded-3xl bg-surface py-1 shadow-[0_8px_30px_rgba(40,28,20,0.1)]"
            >
              {suggestions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => addSuggestion(s.name)}
                  className="block w-full px-5 py-2.5 text-left text-[16px] hover:bg-sunken"
                >
                  {capitalize(s.name)}
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void add(text)
          }}
          className={cx(
            'flex items-center gap-2 rounded-full bg-surface py-1.5 pr-1.5 pl-5 shadow-[0_4px_24px_rgba(40,28,20,0.09)] transition-shadow',
            focused && 'shadow-[0_6px_30px_rgba(40,28,20,0.14)]',
          )}
        >
          <input
            ref={input}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder="Ajouter un article"
            enterKeyHint="done"
            autoComplete="off"
            className="h-10 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-ink-3"
          />
          <AnimatePresence>
            {text.trim() && (
              <motion.span
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.6, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 600, damping: 30 }}
              >
                <IconButton label="Ajouter" type="submit" tone="accent" onPointerDown={(e) => e.preventDefault()}>
                  <ArrowUp size={20} strokeWidth={2} />
                </IconButton>
              </motion.span>
            )}
          </AnimatePresence>
        </form>
      </div>
    </div>
  )
}
