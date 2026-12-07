/**
 * Partage depuis Android (Claude, ChatGPT…) : le texte arrive dans l'adresse (?title=&text=&url=).
 * On le met de côté pour l'écran d'import, puis on remplace l'adresse par celle de cet écran.
 *
 * Ce module doit être importé avant tout autre dans main.tsx : le routeur lit l'adresse
 * dès son chargement, et un replaceState ne le prévient pas après coup.
 */
const q = new URLSearchParams(location.search)
if (q.has('text') || q.has('title') || q.has('url')) {
  const text = q.get('text') ?? ''
  const title = q.get('title') ?? ''
  const shared = [title && !text.includes(title) ? title : '', text, q.get('url') ?? ''].filter(Boolean).join('\n\n')
  sessionStorage.setItem('mijote:partage', shared)
  history.replaceState(null, '', `${location.pathname}#/recettes/importer`)
}
