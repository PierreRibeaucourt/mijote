import { LoaderCircle, Sparkles } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { Sheet } from "../../components/Sheet";
import { toast } from "../../components/toast";
import { Button, CheckCircle, cx } from "../../components/ui";
import { setBookCover, storePhoto } from "../../lib/actions";
import { softTick } from "../../lib/feedback";
import { usePhotoUrl } from "../../lib/hooks";
import {
  createBookCover,
  fillMissingImages,
  ImageError,
} from "../../lib/recipeImage";
import type { Book, Recipe } from "../../lib/types";

type Choice = "auto" | "recette" | "creee";

const plural = (n: number) => `${n} recette${n > 1 ? "s" : ""}`;
const failed = (e: unknown) =>
  toast(
    e instanceof ImageError
      ? e.message
      : "L'image n'a pas pu être créée. Réessaie dans un instant.",
  );

/**
 * Les photos de la case d'un carnet, ses recettes les plus récentes d'abord :
 * la couverture choisie, sinon 4, 2 ou 1 photo de ses recettes. Aucune : la case reste en texte.
 */
export function coverPhotos(book: Book | undefined, list: Recipe[]): string[] {
  if (book?.cover === "creee" && book.coverPhotoId) return [book.coverPhotoId];
  if (book?.cover === "recette") {
    const r = list.find((x) => x.id === book.coverRecipeId && x.photoId);
    if (r) return [r.photoId!];
  }
  const ids = list.flatMap((r) => (r.photoId ? [r.photoId] : []));
  return ids.slice(0, ids.length >= 4 ? 4 : ids.length >= 2 ? 2 : 1);
}

/** Le contenu d'une case de l'étagère : l'image et le nom dessous, ou le texte s'il n'y a pas de photo. */
export function TileFace({
  name,
  count,
  titles,
  photos,
  placeholder,
}: {
  name: string;
  count: number;
  titles: string[];
  photos: string[];
  placeholder?: ReactNode;
}) {
  if (!photos.length && !placeholder) {
    return (
      <span className="flex flex-1 flex-col p-4">
        <span className="font-display text-[20px] leading-tight font-medium tracking-tight">
          {name}
        </span>
        <span className="mt-1 text-[13px] text-ink-3">{plural(count)}</span>
        <span className="mt-auto flex flex-col pt-3 text-[13px] leading-normal text-ink-2">
          {titles.slice(0, 3).map((t, i) => (
            <span key={i} className="truncate">
              {t}
            </span>
          ))}
        </span>
      </span>
    );
  }
  return (
    <>
      {photos.length ? (
        <span
          className={cx(
            "grid aspect-[4/3] w-full gap-0.5 overflow-hidden",
            photos.length === 4
              ? "grid-cols-2 grid-rows-2"
              : photos.length === 2
                ? "grid-cols-2 grid-rows-1"
                : "grid-rows-1",
          )}
        >
          {photos.map((id, i) => (
            <CoverCell key={i} id={id} />
          ))}
        </span>
      ) : (
        <span className="grid aspect-[4/3] w-full place-items-center bg-bg text-[13px] text-ink-2">
          {placeholder}
        </span>
      )}
      <span className="flex min-w-0 flex-col px-4 pt-3 pb-3.5">
        <span className="line-clamp-2 font-display text-[18px] leading-tight font-medium tracking-tight">
          {name}
        </span>
        <span className="mt-1 text-[13px] text-ink-3">{plural(count)}</span>
      </span>
    </>
  );
}

function CoverCell({ id }: { id: string }) {
  const url = usePhotoUrl(id);
  return url ? (
    <img
      src={url}
      alt=""
      draggable={false}
      className="size-full min-h-0 object-cover"
    />
  ) : (
    <span className="size-full bg-sunken" />
  );
}

/** Choisir la couverture d'un carnet : automatique, la photo d'une de ses recettes, ou une image créée. */
export function CoverSheet({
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
  const [choice, setChoice] = useState<Choice>(book.cover ?? "auto");
  const [creating, setCreating] = useState(false);
  const [filling, setFilling] = useState<{
    done: number;
    total: number;
  } | null>(null);
  useEffect(() => {
    if (open) setChoice(book.cover ?? "auto");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const withPhoto = recipes.filter((r) => r.photoId);
  const missing = recipes.filter((r) => !r.photoId && r.title.trim());
  const shown = { ...book, cover: choice === "auto" ? undefined : choice };
  const waiting = choice === "creee" && !book.coverPhotoId;

  const pick = (c: Choice) => {
    setChoice(c);
    softTick();
    if (c === "auto") void setBookCover(book.id, { cover: undefined });
    if (c === "recette") {
      const id = withPhoto.some((r) => r.id === book.coverRecipeId)
        ? book.coverRecipeId
        : withPhoto[0]?.id;
      if (id)
        void setBookCover(book.id, { cover: "recette", coverRecipeId: id });
    }
    // Une image créée n'est retenue qu'une fois là ; celle d'avant revient si elle existe.
    if (c === "creee" && book.coverPhotoId)
      void setBookCover(book.id, { cover: "creee" });
  };

  const create = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const pid = await storePhoto(await createBookCover(book, recipes));
      await setBookCover(book.id, { cover: "creee", coverPhotoId: pid });
      softTick();
    } catch (e) {
      failed(e);
    } finally {
      setCreating(false);
    }
  };

  const fill = async () => {
    if (filling) return;
    const list = missing;
    setFilling({ done: 0, total: list.length });
    try {
      const n = await fillMissingImages(list, (done) =>
        setFilling({ done, total: list.length }),
      );
      toast(n > 1 ? `${n} images créées` : "Image créée");
    } catch (e) {
      failed(e);
    } finally {
      setFilling(null);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Couverture">
      <div className="mb-2 grid place-items-center rounded-2xl bg-sunken py-4">
        <div className="flex min-h-[156px] w-[176px] flex-col overflow-hidden rounded-3xl bg-surface">
          <TileFace
            name={book.name}
            count={recipes.length}
            titles={recipes.map((r) => r.title)}
            photos={waiting ? [] : coverPhotos(shown, recipes)}
            placeholder={
              waiting ? (
                creating ? (
                  <LoaderCircle
                    size={22}
                    strokeWidth={2}
                    className="animate-spin text-accent"
                  />
                ) : (
                  "Pas encore créée"
                )
              ) : undefined
            }
          />
        </div>
      </div>

      <div role="radiogroup" aria-label="Couverture" className="flex flex-col">
        <Option
          on={choice === "auto"}
          onPick={() => pick("auto")}
          title="Automatique"
          extra={
            missing.length > 0 && (
              <div className="flex items-center gap-2 pb-3 pl-9 text-[14px] text-ink-2">
                {filling ? (
                  <>
                    <LoaderCircle
                      size={16}
                      strokeWidth={2}
                      className="shrink-0 animate-spin text-accent"
                    />
                    Création des images : {filling.done + 1} sur {filling.total}
                    …
                  </>
                ) : (
                  <span>
                    {missing.length > 1
                      ? `${missing.length} recettes n'ont`
                      : "1 recette n'a"}{" "}
                    pas encore de photo.{" "}
                    <button
                      type="button"
                      onClick={fill}
                      className="font-medium text-accent"
                    >
                      Créer {missing.length > 1 ? "leurs images" : "son image"}
                    </button>
                  </span>
                )}
              </div>
            )
          }
        >
          Les photos des dernières recettes. Elle suit le carnet.
        </Option>

        <Option
          on={choice === "recette"}
          onPick={() => pick("recette")}
          title="Une recette du carnet"
          extra={
            withPhoto.length ? (
              <div className="-mr-5 flex gap-2.5 overflow-x-auto pt-1 pr-5 pb-3 pl-9">
                {withPhoto.map((r) => (
                  <Thumb
                    key={r.id}
                    recipe={r}
                    on={book.cover === "recette" && book.coverRecipeId === r.id}
                    onPick={() => {
                      softTick();
                      void setBookCover(book.id, {
                        cover: "recette",
                        coverRecipeId: r.id,
                      });
                    }}
                  />
                ))}
              </div>
            ) : (
              <p className="pb-3 pl-9 text-[14px] text-ink-2">
                Aucune recette de ce carnet n'a encore de photo.
              </p>
            )
          }
        >
          La photo que tu choisis.
        </Option>

        <Option
          on={choice === "creee"}
          onPick={() => pick("creee")}
          title="Une image créée"
          last
          extra={
            <div className="pt-1 pb-2 pl-9">
              <Button
                icon={
                  creating ? (
                    <LoaderCircle
                      size={18}
                      strokeWidth={2}
                      className="animate-spin"
                    />
                  ) : (
                    <Sparkles size={18} strokeWidth={1.75} />
                  )
                }
                onClick={create}
                disabled={creating}
              >
                {creating
                  ? "Création…"
                  : book.coverPhotoId
                    ? "Créer une autre"
                    : "Créer la couverture"}
              </Button>
            </div>
          }
        >
          Imaginée à partir des recettes du carnet.
        </Option>
      </div>
    </Sheet>
  );
}

function Option({
  on,
  onPick,
  title,
  last,
  extra,
  children,
}: {
  on: boolean;
  onPick: () => void;
  title: string;
  last?: boolean;
  extra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={cx(!last && "border-b border-line/70")}>
      <motion.button
        type="button"
        role="radio"
        aria-checked={on}
        whileTap={{ scale: 0.985 }}
        onClick={onPick}
        className="flex w-full items-start gap-3.5 py-3 text-left"
      >
        <span className="pt-0.5">
          <CheckCircle checked={on} size={22} />
        </span>
        <span className="flex flex-col gap-0.5">
          <span className="text-[16px] font-medium">{title}</span>
          <span className="text-[14px] text-ink-2">{children}</span>
        </span>
      </motion.button>
      {on && extra}
    </div>
  );
}

function Thumb({
  recipe,
  on,
  onPick,
}: {
  recipe: Recipe;
  on: boolean;
  onPick: () => void;
}) {
  const url = usePhotoUrl(recipe.photoId);
  return (
    <button
      type="button"
      aria-label={recipe.title}
      aria-pressed={on}
      onClick={onPick}
      className={cx(
        "size-16 shrink-0 overflow-hidden rounded-2xl bg-sunken",
        on && "ring-2 ring-accent ring-offset-2 ring-offset-surface",
      )}
    >
      {url && <img src={url} alt="" className="size-full object-cover" />}
    </button>
  );
}
