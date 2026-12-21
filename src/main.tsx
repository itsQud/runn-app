import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { loadOverrides } from './i18n/overrides'

// Admin-edited texts first, so the first screen already shows them.
void loadOverrides().finally(() =>
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
))
