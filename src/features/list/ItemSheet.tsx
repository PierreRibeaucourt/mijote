import { Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Sheet } from '../../components/Sheet'
import { toast } from '../../components/toast'
import { Button, Input, Label, inputClass, iconProps } from '../../components/ui'
import { deleteItems, restoreItems, updateItem } from '../../lib/actions'
import { parseAmount } from '../../lib/ingredient'
import { formatAmount } from '../../lib/quantity'
import { capitalize } from '../../lib/text'
import type { ListItem, Store } from '../../lib/types'

export function ItemSheet({ item, store, onClose }: { item: ListItem | null; store: Store; onClose: () => void }) {
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [aisle, setAisle] = useState('')
  const [note, setNote] = useState('')

  useEffect(() => {
    if (!item) return
    setName(capitalize(item.name))
    setAmount(formatAmount(item))
    setAisle(item.aisleId ?? '')
    setNote(item.note ?? '')
  }, [item])

  const save = () => {
    if (!item) return
    const a = amount.trim() ? parseAmount(amount.replace(/×/g, '')) : null
    void updateItem(item, {
      name: name.trim() || item.name,
      qty: a?.qty,
      unit: a?.unit,
      note: [note.trim(), !a && amount.trim() ? amount.trim() : ''].filter(Boolean).join(', ') || undefined,
      aisleId: aisle || null,
    })
    onClose()
  }

  const del = () => {
    if (!item) return
    void deleteItems(item.id)
    toast(`${capitalize(item.name)} supprimé`, { label: 'Annuler', run: () => void restoreItems([item]) })
    onClose()
  }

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
            Enregistrer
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
    </Sheet>
  )
}
