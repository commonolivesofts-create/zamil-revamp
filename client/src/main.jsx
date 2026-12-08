import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import AppProviders from '@/app/AppProviders.jsx'
import Toaster from '@/components/feedback/Toaster.jsx'
import './index.css'
import './styles/hr-print.css'

const rootElement = document.getElementById('root')

if (!rootElement) {
  throw new Error('Application root element #root was not found.')
}

createRoot(rootElement).render(
  <StrictMode>
    <AppProviders>
      <App />
      <Toaster />
    </AppProviders>
  </StrictMode>,
)
