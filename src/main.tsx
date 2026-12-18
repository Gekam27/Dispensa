import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import '@fontsource/noto-sans-jp/latin-300.css'
import '@fontsource/noto-sans-jp/latin-400.css'
import '@fontsource/noto-sans-jp/latin-500.css'
import '@fontsource/klee-one/latin-400.css'
import '@fontsource/klee-one/latin-600.css'
import './theme/tokens.css'
import './theme/base.css'
import App from './app/App'
import { getData } from './data'
import { startQueueSync } from './modules/receipts/queue'

registerSW({ immediate: true })
// Chiede al browser di non cancellare i dati locali (coda foto offline).
navigator.storage?.persist?.()
// Scontrini corretti offline: partono appena c'è rete.
startQueueSync(getData)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
