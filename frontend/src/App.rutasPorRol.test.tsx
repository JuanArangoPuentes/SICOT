import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BrowserRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { AuthResponse } from '@/services/api/types'
import { sesionAdministrador, sesionGestion } from '@/test/dobles'

/**
 * A dónde lleva cada rol al entrar, y qué pasa con una vista del
 * Administrador que ya no existe en un marcador viejo (MDL-152).
 */

let quienEntra: AuthResponse = sesionGestion()

vi.mock('@/screens/LoginScreen', () => ({
  default: ({ onLogin }: { onLogin: (s: AuthResponse) => void }) => (
    <button onClick={() => onLogin(quienEntra)}>Ingresar</button>
  ),
}))
vi.mock('@/screens/GestionPanel', () => ({
  default: ({ usuario }: { usuario: AuthResponse }) => <p>Panel de Gestión de {usuario.nombre}</p>,
}))
vi.mock('@/screens/AdminPanel', () => ({
  default: ({ vista, onCambiarVista }: { vista: string; onCambiarVista: (t: string) => void }) => (
    <div>
      <p>Administración: {vista}</p>
      <button onClick={() => onCambiarVista('firmas')}>Ir a firmas</button>
    </div>
  ),
}))
vi.mock('@/screens/SupervisorPanel', () => ({ default: () => null }))
vi.mock('@/components/AvatarLayer', () => ({ default: () => null }))
vi.mock('@/components/Settings', () => ({ default: () => null }))
vi.mock('@/services/contratoService', () => ({ getContratos: vi.fn(() => new Promise(() => {})) }))
vi.mock('@/services/registroService', () => ({ getRegistrosContrato: vi.fn(() => new Promise(() => {})) }))
vi.mock('@/services/novedadesService', () => ({ getNovedades: vi.fn(() => new Promise(() => {})) }))

async function entrarComo(sesion: AuthResponse, ruta = '/') {
  quienEntra = sesion
  window.history.replaceState(null, '', ruta)
  const usuario = userEvent.setup()
  render(
    <BrowserRouter>
      <App />
    </BrowserRouter>,
  )
  await usuario.click(await screen.findByRole('button', { name: 'Ingresar' }))
  return usuario
}

describe('las rutas de cada rol', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
  })

  it('Gestión entra a su panel', async () => {
    await entrarComo(sesionGestion())
    expect(await screen.findByText(`Panel de Gestión de ${sesionGestion().nombre}`)).toBeInTheDocument()
    expect(window.location.pathname).toBe('/gestion')
  })

  it('el Administrador entra al seguimiento y cambia de vista por la dirección', async () => {
    const usuario = await entrarComo(sesionAdministrador())
    expect(await screen.findByText('Administración: seguimiento')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/admin/seguimiento')

    await usuario.click(screen.getByRole('button', { name: 'Ir a firmas' }))
    expect(await screen.findByText('Administración: firmas')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/admin/firmas')
  })

  it('una vista del Administrador que ya no existe cae en el seguimiento', async () => {
    await entrarComo(sesionAdministrador())
    await screen.findByText('Administración: seguimiento')

    act(() => {
      window.history.pushState(null, '', '/admin/configuracion')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })

    expect(await screen.findByText('Administración: seguimiento')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/admin/seguimiento')
  })
})
