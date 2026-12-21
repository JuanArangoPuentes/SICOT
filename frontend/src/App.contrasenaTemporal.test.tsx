import { act, render, screen } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import App from './App'
import { getContratos } from '@/services/contratoService'
import { clearSession, renovarSesion } from '@/services/session'
import { sesionSupervisor } from '@/test/dobles'

/**
 * Con una contraseña temporal no se llega al panel: se pide una propia, y al
 * cambiarla se entra sin volver a iniciar sesión. El control de verdad es del
 * servidor (ContrasenaTemporalFilter); esto es lo que ve la persona.
 */

vi.mock('@/screens/LoginScreen', () => ({
  default: ({ onLogin }: { onLogin: (s: object) => void }) => (
    <button onClick={() => onLogin({ ...sesionSupervisor(), contrasenaTemporal: true })}>Ingresar</button>
  ),
}))
vi.mock('@/screens/SupervisorPanel', () => ({ default: () => <p>Panel del supervisor</p> }))
vi.mock('@/screens/GestionPanel', () => ({ default: () => null }))
vi.mock('@/screens/AdminPanel', () => ({ default: () => null }))
vi.mock('@/components/AvatarLayer', () => ({ default: () => null }))
vi.mock('@/components/Settings', () => ({ default: () => null }))
vi.mock('@/services/contratoService', () => ({ getContratos: vi.fn() }))

beforeEach(() => {
  clearSession()
  window.history.replaceState(null, '', '/')
  vi.mocked(getContratos).mockReset().mockResolvedValue([])
})
afterEach(() => clearSession())

async function entrar() {
  const usuario = userEvent.setup()
  render(
    <BrowserRouter>
      <App />
    </BrowserRouter>,
  )
  await usuario.click(await screen.findByRole('button', { name: 'Ingresar' }))
  return usuario
}

it('pide una contraseña propia antes del panel, y al cambiarla lo abre', async () => {
  const usuario = await entrar()

  expect(await screen.findByRole('dialog', { name: 'Elija su contraseña' })).toBeInTheDocument()
  // Escape cierra cualquier otro diálogo; este no, porque detrás no hay nada.
  await usuario.keyboard('{Escape}')
  expect(screen.getByRole('dialog', { name: 'Elija su contraseña' })).toBeInTheDocument()
  expect(screen.queryByText('Panel del supervisor')).not.toBeInTheDocument()
  // No se pide lo que el servidor va a negar.
  expect(getContratos).not.toHaveBeenCalled()

  // Lo que hace cambiarMiContrasena cuando el servidor acepta el cambio.
  act(() => renovarSesion({ ...sesionSupervisor(), contrasenaTemporal: false }))

  expect(await screen.findByText('Panel del supervisor')).toBeInTheDocument()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(getContratos).toHaveBeenCalled()
})

it('la otra salida es cerrar sesión', async () => {
  const usuario = await entrar()
  await usuario.click(await screen.findByRole('button', { name: 'Cerrar sesión' }))
  expect(await screen.findByRole('button', { name: 'Ingresar' })).toBeInTheDocument()
})
