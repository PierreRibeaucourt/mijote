import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { db } from './db'
import { fetchPhoto } from './sync'

/** Adresse locale d'une photo ; la télécharge si elle n'est pas encore sur l'appareil. */
export function usePhotoUrl(id?: string): string | undefined {
  const row = useLiveQuery(async () => (id ? ((await db.photos.get(id)) ?? null) : undefined), [id])
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (row === null && id) void fetchPhoto(id)
    if (!row?.blob) {
      setUrl(undefined)
      return
    }
    const u = URL.createObjectURL(row.blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [row, id])
  return url
}

/** Réserve de la place en bas de l'écran pour une barre fixe (champ d'ajout de la liste). */
export function useDock(px: number) {
  useEffect(() => {
    document.documentElement.style.setProperty('--dock', `${px}px`)
    return () => document.documentElement.style.setProperty('--dock', '0px')
  }, [px])
}

/** Sur téléphone, masque les onglets quand le clavier est ouvert. */
export function watchKeyboard() {
  const isText = (el: EventTarget | null) =>
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'file', 'range'].includes(el.type))
  document.addEventListener('focusin', (e) => {
    if (isText(e.target) && matchMedia('(max-width: 767px)').matches) document.documentElement.dataset.kb = ''
  })
  document.addEventListener('focusout', () => {
    setTimeout(() => {
      if (!isText(document.activeElement)) delete document.documentElement.dataset.kb
    }, 50)
  })
}
