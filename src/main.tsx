import './index.css'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { watchKeyboard } from './lib/hooks'
import './lib/install'
import { initSession } from './lib/session'

// Partage depuis Android (Claude, ChatGPT…) : le texte arrive dans l'adresse (?title=&text=&url=).
const q = new URLSearchParams(location.search)
if (q.has('text') || q.has('title') || q.has('url')) {
  const text = q.get('text') ?? ''
  const title = q.get('title') ?? ''
  const shared = [title && !text.includes(title) ? title : '', text, q.get('url') ?? ''].filter(Boolean).join('\n\n')
  sessionStorage.setItem('mijote:partage', shared)
  history.replaceState(null, '', `${location.pathname}#/recettes/importer`)
}

watchKeyboard()
void initSession()

createRoot(document.getElementById('root')!).render(<App />)
