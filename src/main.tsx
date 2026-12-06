import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { createUaClient, getGatewayUrl } from './utils/ua_client'
import 'bootstrap/dist/css/bootstrap.min.css'
import './index.css'

declare global {
  interface Window {
    createUaClient?: typeof createUaClient
    getGatewayUrl?: typeof getGatewayUrl
  }
}

// Expose these methods globally in dev mode so that Playwright E2E tests
// can call them directly in the browser context via page.evaluate().
if (import.meta.env.DEV) {
  window.createUaClient = createUaClient
  window.getGatewayUrl = getGatewayUrl
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
