import { useLiveQuery } from "../../lib/awake";
import { motion } from "motion/react";
import {
  ArrowLeft,
  Camera,
  ClipboardPaste,
  Ellipsis,
  ImageIcon,
  ListChecks,
  PenLine,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Sheet, SheetAction } from "../../components/Sheet";
import { Empty, Header } from "../../components/Shell";
import { toast } from "../../components/toast";
import {
  Button,
  CheckCircle,
  IconButton,
  Input,
  cx,
  iconProps,
} from "../../components/ui";
import {
  createBook,
  deleteBook,
  recipeFromParsed,
  renameBook,
  reorderBooks,
  saveRecipe,
  setBookRecipes,
  setPendingBook,
} from "../../lib/actions";
import { live } from "../../lib/db";
import { softTick } from "../../lib/feedback";
import { usePhotoUrl } from "../../lib/hooks";
import { pendingPhotos } from "../../lib/photoRecipe";
import { parseRecipe } from "../../lib/recipeParser";
import { goUp, navigate } from "../../lib/router";
import { SAMPLE_RECIPE } from "../../lib/sample";
import { formatMinutes, stripAccents } from "../../lib/text";
import type { Book, Recipe } from "../../lib/types";
import { CoverSheet, coverPhotos, TileFace } from "./BookCover";
import { BookNameSheet } from "./Books";
import { PhotoInputs } from "./PhotoImport";
import { totalMinutes } from "./parts";

const norm = (s: string) => stripAccents(s.toLowerCase());

/** Carnets qui n'en sont pas : toutes les recettes, et celles rangées nulle part. */
const ALL = "tout";
const LOOSE = "a-ranger";

const plural = (n: number) => `${n} recette${n > 1 ? "s" : ""}`;

function useSearch(list: Recipe[], q: string) {
  return useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean);
    if (!words.length) return list;
    return list.filter((r) => {
      const hay = norm(
        [
          r.title,
          r.description ?? "",
          ...r.ingredientGroups.flatMap((g) => g.items.map((i) => i.name)),
        ].join(" "),
      );
      return words.every((w) => hay.includes(w));
    });
  }, [list, q]);
}

/** Page Recettes : les carnets, ou l'intérieur de l'un d'eux. */
export function RecipesScreen({
  bookId,
  query,
}: {
  bookId?: string;
  query?: URLSearchParams;
}) {
  const recipes = useLiveQuery(live.recipes);
  const books = useLiveQuery(live.books);
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  // Un carnet tout juste créé s'ouvre sur le choix de ses recettes.
  const [choosing, setChoosing] = useState(query?.get("choisir") === "1");
  const camera = useRef<HTMLInputElement>(null);

  // Les dernières recettes arrivées d'abord ; ranger une recette ne la fait pas remonter.
  const sorted = useMemo(
    () => [...(recipes ?? [])].sort((a, b) => b.createdAt - a.createdAt),
    [recipes],
  );
  const known = useMemo(() => new Set((books ?? []).map((b) => b.id)), [books]);
  const isLoose = (r: Recipe) => !r.bookIds?.some((b) => known.has(b));

  const book = books?.find((b) => b.id === bookId);
  const inBook = useMemo(() => {
    if (!bookId || bookId === ALL) return sorted;
    if (bookId === LOOSE) return sorted.filter(isLoose);
    return sorted.filter((r) => r.bookIds?.includes(bookId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sorted, bookId, known]);
  const shown = useSearch(inBook, q);

  const openAdd = () => {
    // Une recette créée depuis un vrai carnet y sera rangée.
    setPendingBook(book ? book.id : null);
    setAdding(true);
  };
  const snap = () => {
    setAdding(false);
    camera.current?.click();
  };
  const onPhotos = (files: File[]) => {
    pendingPhotos.splice(0, pendingPhotos.length, ...files);
    navigate("recettes/photo");
  };
  const addSample = async () => {
    const r = recipeFromParsed(parseRecipe(SAMPLE_RECIPE)!);
    await saveRecipe(r);
    navigate(`recettes/${r.id}`);
  };

  if (!recipes || !books) return <Header title="Recettes" />;

  const title =
    bookId === ALL
      ? "Toutes les recettes"
      : bookId === LOOSE
        ? "Pas encore rangées"
        : book?.name;
  const missing = !!bookId && !title;

  const addButton = (
    <Button
      variant="primary"
      className="ml-1 h-9 px-3.5 text-[14px]"
      icon={<Plus size={17} strokeWidth={2} />}
      onClick={openAdd}
    >
      Ajouter
    </Button>
  );

  const search =
    recipes.length > 0 && !missing && (bookId ? inBook.length > 0 : true) ? (
      <div className="mx-auto max-w-3xl px-4 pb-3 md:px-8">
        <label className="flex items-center gap-2.5 rounded-full bg-sunken px-4">
          <Search size={18} strokeWidth={1.75} className="text-ink-3" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={
              bookId
                ? "Chercher dans ce carnet"
                : "Chercher une recette ou un ingrédient"
            }
            type="search"
            className="h-11 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-ink-3"
          />
        </label>
      </div>
    ) : undefined;

  return (
    <div>
      {bookId ? (
        <Header
          leading={
            <IconButton
              label="Tous les carnets"
              className="-ml-2"
              onClick={() => goUp("recettes")}
            >
              <ArrowLeft {...iconProps} />
            </IconButton>
          }
          title={title ?? "Carnet"}
          settings={false}
          actions={
            !missing && (
              <>
                {addButton}
                {book && (
                  <BookMenu
                    book={book}
                    recipes={sorted}
                    choosing={choosing}
                    setChoosing={setChoosing}
                  />
                )}
              </>
            )
          }
          below={search}
        />
      ) : (
        <Header title="Recettes" actions={addButton} below={search} />
      )}

      <main className="mx-auto max-w-5xl px-4 pt-2 pb-[calc(var(--bottom)+32px)] md:px-8">
        {missing ? (
          <Empty title="Carnet introuvable">
            <p>Il a peut-être été supprimé sur un autre appareil.</p>
            <Button
              className="mt-4"
              onClick={() => navigate("recettes", { replace: true })}
            >
              Voir les carnets
            </Button>
          </Empty>
        ) : recipes.length === 0 ? (
          <Empty title="Aucune recette">
            <p>
              Prends une recette en photo, importe-la depuis Claude, ou écris la
              tienne.
            </p>
            <div className="mt-6 flex flex-col items-center gap-2">
              <Button
                variant="primary"
                size="lg"
                icon={<Camera size={18} strokeWidth={1.9} />}
                onClick={snap}
              >
                Prendre en photo
              </Button>
              <Button
                variant="ghost"
                onClick={() => navigate("recettes/importer")}
              >
                Importer depuis Claude
              </Button>
              <Button
                variant="ghost"
                onClick={() => navigate("recettes/nouvelle")}
              >
                Créer une recette
              </Button>
              <Button variant="ghost" onClick={addSample}>
                Voir un exemple
              </Button>
            </div>
          </Empty>
        ) : !bookId && !q ? (
          <Shelf
            recipes={sorted}
            books={books}
            looseCount={books.length ? sorted.filter(isLoose).length : 0}
            isLoose={isLoose}
          />
        ) : (
          <>
            {bookId && inBook.length === 0 && (
              <Empty title="Carnet vide">
                {book ? (
                  <>
                    <p>
                      Choisis des recettes déjà enregistrées, ou ajoute-en une
                      nouvelle : elle sera rangée ici.
                    </p>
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
            {inBook.length > 0 && shown.length === 0 && (
              <Empty title="Rien trouvé">Essaie un autre mot.</Empty>
            )}
            {bookId && shown.length > 0 && !q && (
              <p className="mb-3 px-1 text-[14px] text-ink-2">
                {plural(shown.length)}
              </p>
            )}
            <div className="columns-2 gap-3 md:columns-3 md:gap-5">
              {shown.map((r, i) => (
                <RecipeCard key={r.id} recipe={r} index={i} />
              ))}
            </div>
          </>
        )}
      </main>

      <PhotoInputs camera={camera} onFiles={onPhotos} />
      <Sheet
        open={adding}
        onClose={() => setAdding(false)}
        title={book ? `Ajouter à « ${book.name} »` : "Ajouter une recette"}
      >
        <SheetAction icon={<Camera {...iconProps} />} onClick={snap}>
          Prendre en photo
          <span className="block text-[14px] text-ink-3">
            Une ou plusieurs pages, même écrites à la main
          </span>
        </SheetAction>
        <SheetAction
          icon={<ClipboardPaste {...iconProps} />}
          onClick={() => {
            setAdding(false);
            navigate("recettes/importer");
          }}
        >
          Coller un texte
          <span className="block text-[14px] text-ink-3">
            Depuis Claude, ChatGPT, Gemini ou un site
          </span>
        </SheetAction>
        <SheetAction
          icon={<PenLine {...iconProps} />}
          onClick={() => {
            setAdding(false);
            navigate("recettes/nouvelle");
          }}
        >
          Écrire la recette
        </SheetAction>
      </Sheet>
    </div>
  );
}

/** L'étagère : un carnet par case, et de quoi en créer un. Un appui long sur un carnet le déplace. */
function Shelf({
  recipes,
  books,
  looseCount,
  isLoose,
}: {
  recipes: Recipe[];
  books: Book[];
  looseCount: number;
  isLoose: (r: Recipe) => boolean;
}) {
  const [naming, setNaming] = useState(false);
  const { ids, held, grid, press, skipClick } = useShelfDrag(books);
  // L'arrivée en cascade, à l'ouverture seulement : après un déplacement, tout se pose sans attendre.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSettled(true), 700);
    return () => clearTimeout(t);
  }, []);

  const byId = new Map(books.map((b) => [b.id, b]));
  const inBook = (id: string) => recipes.filter((r) => r.bookIds?.includes(id));
  const tiles = [
    { id: ALL, name: "Toutes les recettes", list: recipes },
    ...ids.flatMap((id) => {
      const b = byId.get(id);
      return b ? [{ id, name: b.name, list: inBook(id), book: b }] : [];
    }),
    ...(looseCount
      ? [
          {
            id: LOOSE,
            name: "Pas encore rangées",
            list: recipes.filter(isLoose),
          },
        ]
      : []),
  ];
  const spring = { type: "spring", stiffness: 380, damping: 32 } as const;

  return (
    <>
      <div
        ref={grid}
        className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-5"
      >
        {tiles.map((t, i) => {
          const book = "book" in t ? t.book : undefined;
          const lifted = held?.id === t.id;
          return (
            <motion.div
              key={t.id}
              data-book={book ? t.id : undefined}
              layout={!lifted}
              initial={{ opacity: 0, y: 10 }}
              animate={
                lifted
                  ? { opacity: 1, x: held.x, y: held.y, scale: 1.04 }
                  : { opacity: 1, x: 0, y: 0, scale: 1 }
              }
              transition={
                lifted
                  ? { duration: 0 }
                  : { ...spring, delay: settled ? 0 : Math.min(i, 12) * 0.03 }
              }
              className={cx("relative flex", lifted && "z-10")}
            >
              <motion.button
                type="button"
                onClick={() => {
                  if (skipClick.current) return;
                  navigate(`recettes/carnet/${t.id}`);
                }}
                onPointerDown={book ? (e) => press(t.id, e) : undefined}
                onContextMenu={book ? (e) => e.preventDefault() : undefined}
                whileTap={{ scale: 0.98 }}
                className={cx(
                  "flex min-h-[156px] w-full flex-col overflow-hidden rounded-3xl bg-surface text-left transition-shadow duration-200 select-none [-webkit-touch-callout:none]",
                  lifted && "shadow-[0_18px_40px_rgba(43,36,30,0.22)]",
                )}
              >
                <TileFace
                  name={t.name}
                  count={t.list.length}
                  titles={t.list.map((r) => r.title)}
                  photos={coverPhotos(book, t.list)}
                />
              </motion.button>
            </motion.div>
          );
        })}
        <motion.button
          type="button"
          layout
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
          Range tes recettes dans des carnets : De Mamie, Desserts, Noël… Une
          recette peut aller dans plusieurs.
        </p>
      )}
      {books.length > 1 && !localStorage.getItem(MOVED) && (
        <p className="mx-auto mt-6 max-w-sm px-4 text-center text-[13px] leading-relaxed text-ink-3">
          Pour changer l'ordre, garde le doigt sur un carnet puis fais-le
          glisser.
        </p>
      )}
      <BookNameSheet
        open={naming}
        title="Nouveau carnet"
        confirm="Créer"
        onClose={() => setNaming(false)}
        onSubmit={async (name) => {
          const b = await createBook(name);
          setNaming(false);
          // On le remplit tout de suite avec les recettes déjà là.
          navigate(
            `recettes/carnet/${b.id}${recipes.length ? "?choisir=1" : ""}`,
          );
        }}
      />
    </>
  );
}

type Slot = { x: number; y: number; w: number; h: number }

/** Une fois un carnet déplacé, l'aide sous l'étagère n'est plus utile. */
const MOVED = 'mijote:carnet-deplace';

/**
 * Déplacer les carnets sur l'étagère. Au doigt : appui long, puis glisser (un geste rapide fait défiler la page) ;
 * à la souris : tout de suite. Les autres cases se poussent ; l'ordre est enregistré au lâcher.
 */
function useShelfDrag(books: Book[]) {
  const [order, setOrder] = useState<string[] | null>(null);
  const [held, setHeld] = useState<{ id: string; x: number; y: number } | null>(
    null,
  );
  const grid = useRef<HTMLDivElement>(null);
  const skipClick = useRef(false);
  const live = useRef({ books, ids: [] as string[] });
  const p = useRef<{
    id: string;
    pointer: number;
    x0: number;
    y0: number;
    gx: number;
    gy: number;
    slots: Slot[];
    start: string[];
    active: boolean;
    timer: number;
    stop: () => void;
  } | null>(null);

  const saved = books.map((b) => b.id);
  const ids = order ?? saved;
  live.current = { books, ids };

  // L'ordre déplacé reste affiché jusqu'à ce que la base l'ait pris (ou qu'un carnet arrive ou parte).
  useEffect(() => {
    if (!order || p.current) return;
    if (
      saved.join() === order.join() ||
      saved.length !== order.length ||
      saved.some((id) => !order.includes(id))
    )
      setOrder(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [books, order]);

  useEffect(() => () => p.current?.stop(), []);

  const press = (id: string, e: React.PointerEvent) => {
    if (e.button > 0 || p.current || !grid.current) return;
    const slots = [
      ...grid.current.querySelectorAll<HTMLElement>("[data-book]"),
    ].map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top + scrollY, w: r.width, h: r.height };
    });
    const i = live.current.ids.indexOf(id);
    if (!slots[i]) return;
    const mouse = e.pointerType === "mouse";

    const lift = () => {
      const s = p.current;
      if (!s || s.active) return;
      s.active = true;
      softTick();
      setHeld({ id, x: 0, y: 0 });
    };
    const move = (ev: PointerEvent) => {
      const s = p.current;
      if (!s || ev.pointerId !== s.pointer) return;
      if (!s.active) {
        if (Math.hypot(ev.clientX - s.x0, ev.clientY - s.y0) < 6) return;
        if (mouse) lift();
        else return end(false);
      }
      const left = ev.clientX - s.gx;
      const top = ev.clientY + scrollY - s.gy;
      let ids = live.current.ids;
      const at = ids.indexOf(id);
      const me = s.slots[at];
      // La case la plus proche du centre de celle qu'on tient.
      const cx = left + me.w / 2;
      const cy = top + me.h / 2;
      let to = at;
      let best = Infinity;
      s.slots.forEach((r, j) => {
        const d = Math.hypot(r.x + r.w / 2 - cx, r.y + r.h / 2 - cy);
        if (d < best) [best, to] = [d, j];
      });
      if (to !== at) {
        ids = ids.filter((x) => x !== id);
        ids.splice(to, 0, id);
        live.current.ids = ids;
        setOrder(ids);
      }
      const slot = s.slots[to];
      setHeld({ id, x: left - slot.x, y: top - slot.y });
    };
    const end = (keep: boolean) => {
      const s = p.current;
      if (!s) return;
      s.stop();
      p.current = null;
      if (!s.active) return;
      skipClick.current = true;
      setTimeout(() => (skipClick.current = false), 80);
      setHeld(null);
      const ids = live.current.ids;
      if (keep && ids.join() !== s.start.join()) {
        const byId = new Map(live.current.books.map((b) => [b.id, b]));
        void reorderBooks(ids.flatMap((x) => byId.get(x) ?? []))
        localStorage.setItem(MOVED, '1');
      } else setOrder(null);
    };
    const up = (ev: PointerEvent) =>
      ev.pointerId === p.current?.pointer && end(true);
    const cancel = (ev: PointerEvent) =>
      ev.pointerId === p.current?.pointer && end(true);
    // Une fois le carnet soulevé, le doigt ne fait plus défiler la page.
    const block = (ev: TouchEvent) =>
      p.current?.active && ev.cancelable && ev.preventDefault();

    p.current = {
      id,
      pointer: e.pointerId,
      x0: e.clientX,
      y0: e.clientY,
      gx: e.clientX - slots[i].x,
      gy: e.clientY + scrollY - slots[i].y,
      slots,
      start: live.current.ids,
      active: false,
      timer: mouse ? 0 : window.setTimeout(lift, 380),
      stop: () => {
        clearTimeout(p.current?.timer);
        removeEventListener("pointermove", move);
        removeEventListener("pointerup", up);
        removeEventListener("pointercancel", cancel);
        document.removeEventListener("touchmove", block);
      },
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", cancel);
    document.addEventListener("touchmove", block, { passive: false });
  };

  return { ids, held, grid, press, skipClick };
}

/** Options d'un carnet : le remplir, le renommer, le supprimer. */
function BookMenu({
  book,
  recipes,
  choosing,
  setChoosing,
}: {
  book: Book;
  recipes: Recipe[];
  choosing: boolean;
  setChoosing: (on: boolean) => void;
}) {
  const [menu, setMenu] = useState(false);
  const [naming, setNaming] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [covering, setCovering] = useState(false);

  const closeChooser = () => {
    setChoosing(false);
    if (location.hash.includes("choisir=1"))
      navigate(`recettes/carnet/${book.id}`, { replace: true });
  };

  return (
    <>
      <IconButton label="Options du carnet" onClick={() => setMenu(true)}>
        <Ellipsis {...iconProps} />
      </IconButton>
      <Sheet
        open={menu}
        onClose={() => {
          setMenu(false);
          setConfirmDelete(false);
        }}
        title={book.name}
      >
        {confirmDelete ? (
          <div className="flex flex-col gap-4 py-2">
            <p className="text-[16px] text-ink-2">
              Supprimer le carnet « {book.name} » ? Ses recettes restent dans
              Toutes les recettes.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                Annuler
              </Button>
              <Button
                variant="primary"
                onClick={async () => {
                  await deleteBook(book);
                  navigate("recettes", { replace: true });
                  toast("Carnet supprimé");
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
                setMenu(false);
                setChoosing(true);
              }}
            >
              Choisir les recettes
            </SheetAction>
            <SheetAction
              icon={<ImageIcon {...iconProps} />}
              onClick={() => {
                setMenu(false);
                setCovering(true);
              }}
            >
              Couverture
            </SheetAction>
            <SheetAction
              icon={<Pencil {...iconProps} />}
              onClick={() => {
                setMenu(false);
                setNaming(true);
              }}
            >
              Renommer
            </SheetAction>
            <SheetAction
              icon={<Trash2 {...iconProps} />}
              tone="danger"
              onClick={() => setConfirmDelete(true)}
            >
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
          await renameBook(book, name);
          setNaming(false);
        }}
      />
      <RecipeChooser
        book={book}
        recipes={recipes}
        open={choosing}
        onClose={closeChooser}
      />
      <CoverSheet
        book={book}
        recipes={recipes.filter((r) => r.bookIds?.includes(book.id))}
        open={covering}
        onClose={() => setCovering(false)}
      />
    </>
  );
}

/** Remplir un carnet d'un coup : toutes les recettes, à cocher. */
function RecipeChooser({
  book,
  recipes,
  open,
  onClose,
}: {
  book: Book;
  recipes: Recipe[];
  open: boolean;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [wasOpen, setWasOpen] = useState(false);
  // À chaque ouverture, on repart de ce que le carnet contient vraiment.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setPicked(
        new Set(
          recipes.filter((r) => r.bookIds?.includes(book.id)).map((r) => r.id),
        ),
      );
      setQ("");
    }
  }
  const byTitle = useMemo(
    () => [...recipes].sort((a, b) => a.title.localeCompare(b.title, "fr")),
    [recipes],
  );
  const shown = useSearch(byTitle, q);

  const save = async () => {
    await setBookRecipes(book.id, picked);
    onClose();
    toast(`${plural(picked.size)} dans « ${book.name} »`);
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Recettes de « ${book.name} »`}
      footer={
        <div className="flex items-center justify-between gap-3">
          <span className="text-[14px] text-ink-2">
            {picked.size ? plural(picked.size) : "Aucune recette"}
          </span>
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
        const on = picked.has(r.id);
        return (
          <motion.button
            key={r.id}
            type="button"
            role="checkbox"
            aria-checked={on}
            whileTap={{ scale: 0.985 }}
            onClick={() => {
              setPicked((s) => {
                const n = new Set(s);
                if (on) n.delete(r.id);
                else n.add(r.id);
                return n;
              });
              softTick();
            }}
            className="flex w-full items-center gap-3.5 border-b border-line/70 py-3.5 text-left text-[16px]"
          >
            <CheckCircle checked={on} />
            <span className="min-w-0 flex-1 truncate">{r.title}</span>
          </motion.button>
        );
      })}
      {shown.length === 0 && (
        <p className="py-6 text-center text-[15px] text-ink-2">Rien trouvé.</p>
      )}
    </Sheet>
  );
}

function RecipeCard({ recipe, index }: { recipe: Recipe; index: number }) {
  const photo = usePhotoUrl(recipe.photoId);
  const total = totalMinutes(recipe);
  const meta = [total ? formatMinutes(total) : "", `${recipe.servings} pers.`]
    .filter(Boolean)
    .join(" · ");
  return (
    <motion.button
      type="button"
      onClick={() => navigate(`recettes/${recipe.id}`)}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        delay: Math.min(index, 12) * 0.03,
        type: "spring",
        stiffness: 380,
        damping: 32,
      }}
      whileTap={{ scale: 0.98 }}
      className="mb-3 block w-full break-inside-avoid overflow-hidden rounded-3xl bg-surface text-left md:mb-5"
    >
      {photo && (
        <img src={photo} alt="" className="aspect-[4/3] w-full object-cover" />
      )}
      <div className="px-4 pt-3.5 pb-4">
        <div className="font-display text-[18px] leading-snug font-medium tracking-tight">
          {recipe.title}
        </div>
        <div className="mt-1 text-[13px] text-ink-3">{meta}</div>
      </div>
    </motion.button>
  );
}
