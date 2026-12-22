import { act, render, screen } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import App from './App'
import { getContratos } from '@/services/contratoService'
import { getRegistrosContrato } from '@/services/registroService'
import { contrato, sesionSupervisor } from '@/test/dobles'

/**
 * El supervisor que tiene SICOT abierto cuando Gestión le asigna su contrato.
 *
 * **Qué protege.** La pantalla «No tiene un contrato asignado» promete que
 * «cuando Gestión le asigne uno, la información aparecerá aquí», y al volver a
 * la ventana la lista de contratos se pide de nuevo (useAlVolverALaVentana).
 * Hasta el 21-12-2026 esa vuelta llenaba la lista pero no abría ningún
 * contrato: el supervisor seguía viendo la pantalla vacía, o la de error si la
 * primera consulta había fallado, hasta recargar a mano.
 */

vi.mock('@/screens/LoginScreen', () => ({
  default: ({ onLogin }: { onLogin: (s: ReturnType<typeof sesionSupervisor>) => void }) => (
    <button onClick={() => onLogin(sesionSupervisor())}>Ingresar</button>
  ),
}))

// Lo que de verdad decide qué pantalla ve el supervisor son estas tres props.
vi.mock('@/screens/SupervisorPanel', () => ({
  default: ({
    contrato: abierto,
    contratos,
    errorContrato,
  }: {
    contrato: { numeroContrato: string } | null
    contratos: unknown[]
    errorContrato: boolean
  }) => (
    <div>
      <p>Abierto: {abierto ? abierto.numeroContrato : 'ninguno'}</p>
      <p>En la lista: {contratos.length}</p>
      <p>Error: {errorContrato ? 'sí' : 'no'}</p>
    </div>
  ),
}))
vi.mock('@/screens/GestionPanel', () => ({ default: () => null }))
vi.mock('@/screens/AdminPanel', () => ({ default: () => null }))
vi.mock('@/components/AvatarLayer', () => ({ default: () => null }))
vi.mock('@/components/Settings', () => ({ default: () => null }))
vi.mock('@/services/contratoService', () => ({ getContratos: vi.fn() }))
vi.mock('@/services/registroService', () => ({ getRegistrosContrato: vi.fn() }))
vi.mock('@/services/novedadesService', () => ({ getNovedades: vi.fn(() => new Promise(() => {})) }))

async function entrar() {
  const usuario = userEvent.setup()
  render(
    <BrowserRouter>
      <App />
    </BrowserRouter>,
  )
  await usuario.click(await screen.findByRole('button', { name: 'Ingresar' }))
}

/** Lo que pasa cuando el supervisor vuelve a la ventana de SICOT. */
async function volverALaVentana() {
  await act(async () => {
    window.dispatchEvent(new Event('focus'))
  })
}

describe('el contrato que llega con SICOT abierto', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
    window.history.replaceState(null, '', '/')
    vi.mocked(getContratos).mockReset()
    vi.mocked(getRegistrosContrato).mockResolvedValue([])
  })

  it('sin contratos, al volver a la ventana abre el que Gestión acaba de asignarle', async () => {
    vi.mocked(getContratos)
      .mockResolvedValueOnce([])
      .mockResolvedValue([contrato({ numeroContrato: 'CO1.PCCNTR.10057820', estado: 'ACTIVO' })])

    await entrar()
    expect(await screen.findByText('Abierto: ninguno')).toBeInTheDocument()

    await volverALaVentana()

    expect(await screen.findByText('Abierto: CO1.PCCNTR.10057820')).toBeInTheDocument()
    expect(screen.getByText('En la lista: 1')).toBeInTheDocument()
  })

  it('si la primera consulta falló, al volver con red sale del error y abre su contrato', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(getContratos)
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue([contrato({ numeroContrato: 'CTMA-2026-0184' })])

    await entrar()
    expect(await screen.findByText('Error: sí')).toBeInTheDocument()

    await volverALaVentana()

    expect(await screen.findByText('Abierto: CTMA-2026-0184')).toBeInTheDocument()
    expect(screen.getByText('Error: no')).toBeInTheDocument()
  })

  it('con un contrato abierto, uno nuevo se suma a la lista sin cambiar el que está viendo', async () => {
    const actual = contrato({ id: 1, numeroContrato: 'CTMA-2026-0184', estado: 'ACTIVO' })
    const nuevo = contrato({ id: 2, numeroContrato: 'CTMA-2026-0200', estado: 'ACTIVO' })
    vi.mocked(getContratos).mockResolvedValueOnce([actual]).mockResolvedValue([nuevo, actual])

    await entrar()
    expect(await screen.findByText('Abierto: CTMA-2026-0184')).toBeInTheDocument()

    await volverALaVentana()

    expect(await screen.findByText('En la lista: 2')).toBeInTheDocument()
    expect(screen.getByText('Abierto: CTMA-2026-0184')).toBeInTheDocument()
  })

  it('un fallo al volver no toca lo que ya se ve', async () => {
    vi.spyOn(console, 'debug').mockImplementation(() => {})
    vi.mocked(getContratos)
      .mockResolvedValueOnce([contrato({ numeroContrato: 'CTMA-2026-0184' })])
      .mockRejectedValue(new TypeError('Failed to fetch'))

    await entrar()
    expect(await screen.findByText('Abierto: CTMA-2026-0184')).toBeInTheDocument()

    await volverALaVentana()

    expect(screen.getByText('Abierto: CTMA-2026-0184')).toBeInTheDocument()
    expect(screen.getByText('Error: no')).toBeInTheDocument()
  })
})
