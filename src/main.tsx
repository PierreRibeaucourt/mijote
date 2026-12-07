import './lib/shareTarget'
import './index.css'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { watchKeyboard } from './lib/hooks'
import './lib/install'
import { initSession } from './lib/session'

watchKeyboard()
void initSession()

createRoot(document.getElementById('root')!).render(<App />)
