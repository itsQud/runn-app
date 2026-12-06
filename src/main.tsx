import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { applyStoredTheme } from './theme'
import { loadOverrides } from './i18n/overrides'

applyStoredTheme()

// Admin-edited texts first, so the first screen already shows them.
void loadOverrides().finally(() =>
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
))
