import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { vigilarTrozosPerdidos } from './services/trozosPerdidos'
import './index.css'

// Antes de pintar nada: un panel que falta tras un redespliegue se pide en el
// primer render del rol, y el aviso de Vite tiene que encontrar ya a quien lo
// escuche (ver services/trozosPerdidos.ts).
vigilarTrozosPerdidos()

// BrowserRouter y no HashRouter: las URLs quedan limpias (/supervisor/alertas
// en vez de /#/supervisor/alertas) y nginx ya sirve index.html para cualquier
// ruta profunda (`try_files` en frontend/nginx.conf.template), así que entrar
// directo a una URL funciona. Ver docs/decisiones/ADR-007.
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
)
