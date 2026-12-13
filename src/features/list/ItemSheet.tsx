import { ChevronDown, Merge, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Sheet } from '../../components/Sheet'
import { toast } from '../../components/toast'
import { Button, CheckCircle, IconButton, Input, Label, cx, inputClass, iconProps } from '../../components/ui'
import { deleteItems, forgetAlias, mergeItems, restoreAlias, restoreItems, saveItem } from '../../lib/actions'
import { useLiveQuery } from '../../lib/awake'
import { live } from '../../lib/db'
import { parseAmount } from '../../lib/ingredient'
import { formatAmount } from '../../lib/quantity'
import { capitalize, keyWords, productKey } from '../../lib/text'
import type { ListItem, ProductAlias, Store } from '../../lib/types'

/** Les mots qui font dire que deux lignes parlent du même produit (« crème », « champignon »). */
const words = (name: string) => keyWords(name).filter((w) => w.length > 2 && !/^\d+$/.test(w))

export function ItemSheet({
  item,
  items,
  store,
  onClose,
}: {
  item: ListItem | null
  items: ListItem[]
  store: Store
  onClose: () => void
}) {
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [aisle, setAisle] = useState('')
  const [note, setNote] = useState('')
  const [merging, setMerging] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const aliases = useLiveQuery(live.aliases, [], [])

  useEffect(() => {
    if (!item) return
    setName(capitalize(item.name))
    setAmount(formatAmount(item))
    setAisle(item.aisleId ?? '')
    setNote(item.note ?? '')
    setMerging(false)
    setPicked(new Set())
  }, [item])

  // Les autres lignes au même stade (à acheter, ou déjà dans le caddie), les proches en tête.
  const { near, others } = useMemo(() => {
    if (!item) return { near: [], others: [] }
    const mine = new Set(words(item.name))
    const pool = items
      .filter((i) => i.id !== item.id && i.checked === item.checked)
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
    const isNear = (i: ListItem) => words(i.name).some((w) => mine.has(w))
    return { near: pool.filter(isNear), others: pool.filter((i) => !isNear(i)) }
  }, [item, items])

  const here = item ? aliases.filter((a) => productKey(a.into) === productKey(item.name)) : []

  const changes = (): Partial<ListItem> | null => {
    if (!item) return null
    const a = amount.trim() ? parseAmount(amount.replace(/×/g, '')) : null
    return {
      name: name.trim() || item.name,
      qty: a?.qty,
      unit: a?.unit,
      note: [note.trim(), !a && amount.trim() ? amount.trim() : ''].filter(Boolean).join(', ') || undefined,
      aisleId: aisle || null,
    }
  }

  const save = () => {
    const c = changes()
    if (!item || !c) return
    if (picked.size) {
      const chosen = items.filter((i) => picked.has(i.id))
      const n = chosen.length + 1
      // La ligne ouverte garde son ancien nom dans la fusion : c'est lui qu'il faut retenir.
      void mergeItems({ ...item, ...c, name: item.name }, chosen, c.name).then((undo) =>
        toast(`${n} lignes fusionnées en ${capitalize(c.name!)}`, {
          label: 'Annuler',
          run: () => void undo().then(() => restoreItems([item])),
        }),
      )
    } else {
      void saveItem(item, c).then((undo) => {
        if (undo) toast(`Fusionné avec la ligne ${capitalize(c.name!)}`, { label: 'Annuler', run: () => void undo() })
      })
    }
    onClose()
  }

  const del = () => {
    if (!item) return
    void deleteItems(item.id)
    toast(`${capitalize(item.name)} supprimé`, { label: 'Annuler', run: () => void restoreItems([item]) })
    onClose()
  }

  const forget = (a: ProductAlias) => {
    void forgetAlias(a.id)
    toast(`${capitalize(a.name)} aura de nouveau sa propre ligne`, { label: 'Annuler', run: () => void restoreAlias(a) })
  }

  const toggle = (id: string) =>
    setPicked((s) => {
      const next = new Set(s)
      if (!next.delete(id)) next.add(id)
      return next
    })

  return (
    <Sheet
      open={!!item}
      onClose={onClose}
      title="Article"
      footer={
        <div className="flex items-center justify-between gap-2">
          <Button variant="danger" icon={<Trash2 {...iconProps} />} onClick={del}>
            Supprimer
          </Button>
          <Button variant="primary" onClick={save}>
            {picked.size ? `Fusionner ${picked.size + 1} lignes` : 'Enregistrer'}
          </Button>
        </div>
      }
    >
      <form
        className="flex flex-col gap-4 pt-1"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <div>
          <Label>Nom</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Quantité</Label>
            <Input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="ex. 500 g" />
          </div>
          <div>
            <Label>Rayon</Label>
            <select value={aisle} onChange={(e) => setAisle(e.target.value)} className={`${inputClass} appearance-none`}>
              {store.aisles.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
              <option value="">À classer</option>
            </select>
          </div>
        </div>
        <div>
          <Label>Précision</Label>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="ex. bio, en promo" />
        </div>
        <button type="submit" hidden />
      </form>

      {here.length > 0 && (
        <div className="mt-6">
          <Label>Va aussi sur cette ligne</Label>
          <div className="flex flex-wrap gap-2 px-1">
            {here.map((a) => (
              <span key={a.id} className="flex items-center gap-1 rounded-full bg-sunken py-1 pr-1 pl-3 text-[14px] text-ink-2">
                {capitalize(a.name)}
                <IconButton label={`Oublier ${a.name}`} className="size-7" onClick={() => forget(a)}>
                  <X size={15} strokeWidth={1.75} />
                </IconButton>
              </span>
            ))}
          </div>
        </div>
      )}

      {near.length + others.length > 0 && (
        <div className="mt-6">
          <button
            type="button"
            onClick={() => setMerging((m) => !m)}
            aria-expanded={merging}
            className="flex w-full items-center gap-3 rounded-xl px-1 py-2 text-left text-[15px] text-ink-2"
          >
            <Merge {...iconProps} className="shrink-0 text-ink-3" />
            <span className="flex-1">Fusionner avec d'autres lignes</span>
            <ChevronDown size={18} strokeWidth={1.75} className={cx('text-ink-3 transition-transform', merging && 'rotate-180')} />
          </button>
          {merging && (
            <div className="mt-1">
              {near.length > 0 && others.length > 0 && <Group>Proches</Group>}
              {near.map((i) => (
                <Pick key={i.id} item={i} on={picked.has(i.id)} onToggle={() => toggle(i.id)} />
              ))}
              {near.length > 0 && others.length > 0 && <Group>Autres lignes</Group>}
              {others.map((i) => (
                <Pick key={i.id} item={i} on={picked.has(i.id)} onToggle={() => toggle(i.id)} />
              ))}
              <p className="px-1 pt-3 text-[13px] leading-snug text-ink-3">
                La ligne garde le nom écrit plus haut. Les prochaines fois, ces produits iront d'eux-mêmes sur cette ligne.
              </p>
            </div>
          )}
        </div>
      )}
    </Sheet>
  )
}

function Group({ children }: { children: string }) {
  return <div className="px-1 pt-3 pb-1 text-[12px] font-medium uppercase tracking-[0.09em] text-ink-3">{children}</div>
}

function Pick({ item, on, onToggle }: { item: ListItem; on: boolean; onToggle: () => void }) {
  const amount = formatAmount(item)
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      onClick={onToggle}
      className="flex w-full items-center gap-3 rounded-xl px-1 py-2.5 text-left"
    >
      <CheckCircle checked={on} size={22} />
      <span className="min-w-0 flex-1 truncate text-[16px]">{capitalize(item.name)}</span>
      {amount && <span className="shrink-0 text-[14px] text-ink-3 tabular-nums">{amount}</span>}
    </button>
  )
}
