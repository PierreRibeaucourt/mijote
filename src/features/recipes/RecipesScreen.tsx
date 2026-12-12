import { useLiveQuery } from '../../lib/awake'
import { motion } from 'motion/react'
import { ArrowLeft, Camera, ClipboardPaste, Ellipsis, ListChecks, PenLine, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Sheet, SheetAction } from '../../components/Sheet'
import { Empty, Header } from '../../components/Shell'
import { toast } from '../../components/toast'
import { Button, CheckCircle, IconButton, Input, iconProps } from '../../components/ui'
import { createBook, deleteBook, recipeFromParsed, renameBook, saveRecipe, setBookRecipes, setPendingBook } from '../../lib/actions'
import { live } from '../../lib/db'
import { softTick } from '../../lib/feedback'
import { usePhotoUrl } from '../../lib/hooks'
import { pendingPhotos } from '../../lib/photoRecipe'
import { parseRecipe } from '../../lib/recipeParser'
import { goUp, navigate } from '../../lib/router'
import { SAMPLE_RECIPE } from '../../lib/sample'
import { formatMinutes, stripAccents } from '../../lib/text'
import type { Book, Recipe } from '../../lib/types'
import { BookNameSheet } from './Books'
import { PhotoInputs } from './PhotoImport'
import { totalMinutes } from './parts'

const norm = (s: string) => stripAccents(s.toLowerCase())

/** Carnets qui n'en sont pas : toutes les recettes, et celles rangées nulle part. */
const ALL = 'tout'
const LOOSE = 'a-ranger'

const plural = (n: number) => `${n} recette${n > 1 ? 's' : ''}`

function useSearch(list: Recipe[], q: string) {
  return useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean)
    if (!words.length) return list
    return list.filter((r) => {
      const hay = norm(
        [r.title, r.description ?? '', ...r.ingredientGroups.flatMap((g) => g.items.map((i) => i.name))].join(' '),
      )
      return words.every((w) => hay.includes(w))
    })
  }, [list, q])
}

/** Page Recettes : les carnets, ou l'intérieur de l'un d'eux. */
export function RecipesScreen({ bookId, query }: { bookId?: string; query?: URLSearchParams }) {
  const recipes = useLiveQuery(live.recipes)
  const books = useLiveQuery(live.books)
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  // Un carnet tout juste créé s'ouvre sur le choix de ses recettes.
  const [choosing, setChoosing] = useState(query?.get('choisir') === '1')
  const camera = useRef<HTMLInputElement>(null)

  // Les dernières recettes arrivées d'abord ; ranger une recette ne la fait pas remonter.
  const sorted = useMemo(() => [...(recipes ?? [])].sort((a, b) => b.createdAt - a.createdAt), [recipes])
  const known = useMemo(() => new Set((books ?? []).map((b) => b.id)), [books])
  const isLoose = (r: Recipe) => !r.bookIds?.some((b) => known.has(b))

  const book = books?.find((b) => b.id === bookId)
  const inBook = useMemo(() => {
    if (!bookId || bookId === ALL) return sorted
    if (bookId === LOOSE) return sorted.filter(isLoose)
    return sorted.filter((r) => r.bookIds?.includes(bookId))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sorted, bookId, known])
  const shown = useSearch(inBook, q)

  const openAdd = () => {
    // Une recette créée depuis un vrai carnet y sera rangée.
    setPendingBook(book ? book.id : null)
    setAdding(true)
  }
  const snap = () => {
    setAdding(false)
    camera.current?.click()
  }
  const onPhotos = (files: File[]) => {
    pendingPhotos.splice(0, pendingPhotos.length, ...files)
    navigate('recettes/photo')
  }
  const addSample = async () => {
    const r = recipeFromParsed(parseRecipe(SAMPLE_RECIPE)!)
    await saveRecipe(r)
    navigate(`recettes/${r.id}`)
  }

  if (!recipes || !books) return <Header title="Recettes" />

  const title = bookId === ALL ? 'Toutes les recettes' : bookId === LOOSE ? 'Pas encore rangées' : book?.name
  const missing = !!bookId && !title

  const addButton = (
    <Button
      variant="primary"
      className="ml-1 h-9 px-3.5 text-[14px]"
      icon={<Plus size={17} strokeWidth={2} />}
      onClick={openAdd}
    >
      Ajouter
    </Button>
  )

  const search =
    recipes.length > 0 && !missing && (bookId ? inBook.length > 0 : true) ? (
      <div className="mx-auto max-w-3xl px-4 pb-3 md:px-8">
        <label className="flex items-center gap-2.5 rounded-full bg-sunken px-4">
          <Search size={18} strokeWidth={1.75} className="text-ink-3" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={bookId ? 'Chercher dans ce carnet' : 'Chercher une recette ou un ingrédient'}
            type="search"
            className="h-11 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-ink-3"
          />
        </label>
      </div>
    ) : undefined

  return (
    <div>
      {bookId ? (
        <Header
          leading={
            <IconButton label="Tous les carnets" className="-ml-2" onClick={() => goUp('recettes')}>
              <ArrowLeft {...iconProps} />
            </IconButton>
          }
          title={title ?? 'Carnet'}
          settings={false}
          actions={!missing && <>{addButton}{book && <BookMenu book={book} recipes={sorted} choosing={choosing} setChoosing={setChoosing} />}</>}
          below={search}
        />
      ) : (
        <Header title="Recettes" actions={addButton} below={search} />
      )}

      <main className="mx-auto max-w-5xl px-4 pt-2 pb-[calc(var(--bottom)+32px)] md:px-8">
        {missing ? (
          <Empty title="Carnet introuvable">
            <p>Il a peut-être été supprimé sur un autre appareil.</p>
            <Button className="mt-4" onClick={() => navigate('recettes', { replace: true })}>
              Voir les carnets
            </Button>
          </Empty>
        ) : recipes.length === 0 ? (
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
        ) : !bookId && !q ? (
          <Shelf recipes={sorted} books={books} looseCount={books.length ? sorted.filter(isLoose).length : 0} isLoose={isLoose} />
        ) : (
          <>
            {bookId && inBook.length === 0 && (
              <Empty title="Carnet vide">
                {book ? (
                  <>
                    <p>Choisis des recettes déjà enregistrées, ou ajoute-en une nouvelle : elle sera rangée ici.</p>
                    <Button
                      className="mt-5"
                      icon={<ListChecks size={18} strokeWidth={1.75} />}
                      onClick={() => setChoosing(true)}
                    >
                      Choisir les recettes
                    </Button>
                  </>
                ) : (
                  <p>Toutes les recettes sont rangées.</p>
                )}
              </Empty>
            )}
            {inBook.length > 0 && shown.length === 0 && <Empty title="Rien trouvé">Essaie un autre mot.</Empty>}
            {bookId && shown.length > 0 && !q && <p className="mb-3 px-1 text-[14px] text-ink-2">{plural(shown.length)}</p>}
            <div className="columns-2 gap-3 md:columns-3 md:gap-5">
              {shown.map((r, i) => (
                <RecipeCard key={r.id} recipe={r} index={i} />
              ))}
            </div>
          </>
        )}
      </main>

      <PhotoInputs camera={camera} onFiles={onPhotos} />
      <Sheet open={adding} onClose={() => setAdding(false)} title={book ? `Ajouter à « ${book.name} »` : 'Ajouter une recette'}>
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

/** L'étagère : un carnet par case, et de quoi en créer un. */
function Shelf({
  recipes,
  books,
  looseCount,
  isLoose,
}: {
  recipes: Recipe[]
  books: Book[]
  looseCount: number
  isLoose: (r: Recipe) => boolean
}) {
  const [naming, setNaming] = useState(false)
  const tiles = [
    { id: ALL, name: 'Toutes les recettes', list: recipes },
    ...books.map((b) => ({ id: b.id, name: b.name, list: recipes.filter((r) => r.bookIds?.includes(b.id)) })),
    ...(looseCount ? [{ id: LOOSE, name: 'Pas encore rangées', list: recipes.filter(isLoose) }] : []),
  ]
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-5">
        {tiles.map((t, i) => (
          <motion.button
            key={t.id}
            type="button"
            onClick={() => navigate(`recettes/carnet/${t.id}`)}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(i, 12) * 0.03, type: 'spring', stiffness: 380, damping: 32 }}
            whileTap={{ scale: 0.98 }}
            className="flex min-h-[156px] flex-col rounded-3xl bg-surface p-4 text-left"
          >
            <span className="font-display text-[20px] leading-tight font-medium tracking-tight">{t.name}</span>
            <span className="mt-1 text-[13px] text-ink-3">{plural(t.list.length)}</span>
            <span className="mt-auto flex flex-col pt-3 text-[13px] leading-normal text-ink-2">
              {t.list.slice(0, 3).map((r) => (
                <span key={r.id} className="truncate">
                  {r.title}
                </span>
              ))}
            </span>
          </motion.button>
        ))}
        <motion.button
          type="button"
          onClick={() => setNaming(true)}
          whileTap={{ scale: 0.98 }}
          className="flex min-h-[156px] flex-col items-center justify-center gap-2 rounded-3xl border-[1.5px] border-dashed border-line text-[15px] text-ink-2 transition-colors hover:text-ink"
        >
          <Plus size={22} strokeWidth={1.75} />
          Nouveau carnet
        </motion.button>
      </div>
      {books.length === 0 && (
        <p className="mx-auto mt-6 max-w-sm px-4 text-center text-[14px] leading-relaxed text-ink-2">
          Range tes recettes dans des carnets : De Mamie, Desserts, Noël… Une recette peut aller dans plusieurs.
        </p>
      )}
      <BookNameSheet
        open={naming}
        title="Nouveau carnet"
        confirm="Créer"
        onClose={() => setNaming(false)}
        onSubmit={async (name) => {
          const b = await createBook(name)
          setNaming(false)
          // On le remplit tout de suite avec les recettes déjà là.
          navigate(`recettes/carnet/${b.id}${recipes.length ? '?choisir=1' : ''}`)
        }}
      />
    </>
  )
}

/** Options d'un carnet : le remplir, le renommer, le supprimer. */
function BookMenu({
  book,
  recipes,
  choosing,
  setChoosing,
}: {
  book: Book
  recipes: Recipe[]
  choosing: boolean
  setChoosing: (on: boolean) => void
}) {
  const [menu, setMenu] = useState(false)
  const [naming, setNaming] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const closeChooser = () => {
    setChoosing(false)
    if (location.hash.includes('choisir=1')) navigate(`recettes/carnet/${book.id}`, { replace: true })
  }

  return (
    <>
      <IconButton label="Options du carnet" onClick={() => setMenu(true)}>
        <Ellipsis {...iconProps} />
      </IconButton>
      <Sheet
        open={menu}
        onClose={() => {
          setMenu(false)
          setConfirmDelete(false)
        }}
        title={book.name}
      >
        {confirmDelete ? (
          <div className="flex flex-col gap-4 py-2">
            <p className="text-[16px] text-ink-2">
              Supprimer le carnet « {book.name} » ? Ses recettes restent dans Toutes les recettes.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                Annuler
              </Button>
              <Button
                variant="primary"
                onClick={async () => {
                  await deleteBook(book)
                  navigate('recettes', { replace: true })
                  toast('Carnet supprimé')
                }}
              >
                Supprimer
              </Button>
            </div>
          </div>
        ) : (
          <>
            <SheetAction
              icon={<ListChecks {...iconProps} />}
              onClick={() => {
                setMenu(false)
                setChoosing(true)
              }}
            >
              Choisir les recettes
            </SheetAction>
            <SheetAction
              icon={<Pencil {...iconProps} />}
              onClick={() => {
                setMenu(false)
                setNaming(true)
              }}
            >
              Renommer
            </SheetAction>
            <SheetAction icon={<Trash2 {...iconProps} />} tone="danger" onClick={() => setConfirmDelete(true)}>
              Supprimer le carnet
            </SheetAction>
          </>
        )}
      </Sheet>
      <BookNameSheet
        open={naming}
        title="Renommer le carnet"
        initial={book.name}
        confirm="Renommer"
        onClose={() => setNaming(false)}
        onSubmit={async (name) => {
          await renameBook(book, name)
          setNaming(false)
        }}
      />
      <RecipeChooser book={book} recipes={recipes} open={choosing} onClose={closeChooser} />
    </>
  )
}

/** Remplir un carnet d'un coup : toutes les recettes, à cocher. */
function RecipeChooser({ book, recipes, open, onClose }: { book: Book; recipes: Recipe[]; open: boolean; onClose: () => void }) {
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [q, setQ] = useState('')
  const [wasOpen, setWasOpen] = useState(false)
  // À chaque ouverture, on repart de ce que le carnet contient vraiment.
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setPicked(new Set(recipes.filter((r) => r.bookIds?.includes(book.id)).map((r) => r.id)))
      setQ('')
    }
  }
  const byTitle = useMemo(() => [...recipes].sort((a, b) => a.title.localeCompare(b.title, 'fr')), [recipes])
  const shown = useSearch(byTitle, q)

  const save = async () => {
    await setBookRecipes(book.id, picked)
    onClose()
    toast(`${plural(picked.size)} dans « ${book.name} »`)
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Recettes de « ${book.name} »`}
      footer={
        <div className="flex items-center justify-between gap-3">
          <span className="text-[14px] text-ink-2">{picked.size ? plural(picked.size) : 'Aucune recette'}</span>
          <Button variant="primary" onClick={save}>
            Enregistrer
          </Button>
        </div>
      }
    >
      {recipes.length > 8 && (
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Chercher une recette"
          type="search"
          className="mb-2"
        />
      )}
      {shown.map((r) => {
        const on = picked.has(r.id)
        return (
          <motion.button
            key={r.id}
            type="button"
            role="checkbox"
            aria-checked={on}
            whileTap={{ scale: 0.985 }}
            onClick={() => {
              setPicked((s) => {
                const n = new Set(s)
                if (on) n.delete(r.id)
                else n.add(r.id)
                return n
              })
              softTick()
            }}
            className="flex w-full items-center gap-3.5 border-b border-line/70 py-3.5 text-left text-[16px]"
          >
            <CheckCircle checked={on} />
            <span className="min-w-0 flex-1 truncate">{r.title}</span>
          </motion.button>
        )
      })}
      {shown.length === 0 && <p className="py-6 text-center text-[15px] text-ink-2">Rien trouvé.</p>}
    </Sheet>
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
