import { Plus } from 'lucide-react'
import { motion } from 'motion/react'
import { useEffect, useState, type FormEvent } from 'react'
import { Sheet } from '../../components/Sheet'
import { Button, CheckCircle, IconButton, Input } from '../../components/ui'
import { createBook, toggleRecipeBook } from '../../lib/actions'
import { softTick } from '../../lib/feedback'
import type { Book, Recipe } from '../../lib/types'

/** « Desserts », « De Mamie et Noël », « A, B et C ». */
export function joinNames(names: string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} et ${names.at(-1)}`
}

/** Les carnets où une recette est rangée, dans l'ordre des carnets (les carnets supprimés sont ignorés). */
export function booksOf(recipe: Recipe, books: Book[]): Book[] {
  return books.filter((b) => recipe.bookIds?.includes(b.id))
}

/** Ranger une recette : une ligne à cocher par carnet, et de quoi en créer un. */
export function BookPicker({ recipe, books, open, onClose }: { recipe: Recipe; books: Book[]; open: boolean; onClose: () => void }) {
  const [name, setName] = useState('')

  const add = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    const b = await createBook(name)
    await toggleRecipeBook(recipe, b.id, true)
    setName('')
    softTick()
  }

  return (
    <Sheet open={open} onClose={onClose} title="Ranger dans un carnet">
      <p className="mb-2 text-[14px] text-ink-2">Une recette peut aller dans plusieurs carnets.</p>
      {books.map((b) => {
        const on = !!recipe.bookIds?.includes(b.id)
        return (
          <motion.button
            key={b.id}
            type="button"
            role="checkbox"
            aria-checked={on}
            whileTap={{ scale: 0.985 }}
            onClick={() => {
              void toggleRecipeBook(recipe, b.id, !on)
              softTick()
            }}
            className="flex w-full items-center gap-3.5 border-b border-line/70 py-3.5 text-left text-[16px]"
          >
            <CheckCircle checked={on} />
            <span className="min-w-0 flex-1 truncate">{b.name}</span>
          </motion.button>
        )
      })}
      <form onSubmit={add} className="mt-4 flex items-center gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nouveau carnet" enterKeyHint="done" />
        <IconButton label="Créer le carnet" tone="accent" type="submit" disabled={!name.trim()} className="size-11">
          <Plus size={20} strokeWidth={2} />
        </IconButton>
      </form>
    </Sheet>
  )
}

/** Donner un nom à un carnet, pour le créer ou le renommer. */
export function BookNameSheet({
  open,
  title,
  initial = '',
  confirm,
  onClose,
  onSubmit,
}: {
  open: boolean
  title: string
  initial?: string
  confirm: string
  onClose: () => void
  onSubmit: (name: string) => void
}) {
  const [name, setName] = useState(initial)
  useEffect(() => {
    if (open) setName(initial)
  }, [open, initial])

  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim()) onSubmit(name.trim())
        }}
        className="flex flex-col gap-4 pt-1"
      >
        <Input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="De Mamie, Desserts, Noël…"
          enterKeyHint="done"
        />
        <div className="flex justify-end">
          <Button variant="primary" type="submit" disabled={!name.trim()}>
            {confirm}
          </Button>
        </div>
      </form>
    </Sheet>
  )
}
