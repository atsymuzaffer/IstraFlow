import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/geist-sans/400.css'
import '@fontsource/geist-sans/500.css'
import '@fontsource/geist-sans/600.css'
import '@xyflow/react/dist/style.css'
import './index.css'
import App from './App'
import { english } from './lib/i18n'
import { team } from './domain/client'
import { TeamGate } from './components/shell/TeamGate'

document.documentElement.lang = english ? 'en' : 'tr'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {team ? <TeamGate><App /></TeamGate> : <App />}
  </StrictMode>,
)
