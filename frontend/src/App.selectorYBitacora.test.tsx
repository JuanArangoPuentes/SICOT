import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BrowserRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { getContratos } from '@/services/contratoService'
import { getRegistrosContrato } from '@/services/registroService'
import type { ContratoResponse } from '@/services/api/types'
import { contrato, sesionSupervisor } from '@/test/dobles'

/**
 * El supervisor con más de un contrato: cuál se abre al entrar, que el que
 * eligió en el selector se recuerde en este equipo, y la bitácora del
 * contrato abierto, que se puede volver a pedir si falló (MDL-152).
 */

vi.mock('@/screens/LoginScreen', () => ({
  default: ({ onLogin }: { onLogin: (s: ReturnType<typeof sesionSupervisor>) => void }) => (
    <button onClick={() => onLogin(sesionSupervisor())}>Ingresar</button>
  ),
}))

// El panel real es enorme; aquí solo importa lo que App le pasa y lo que le
// deja hacer: elegir contrato, reintentar la bitácora y avisar de un cambio.
vi.mock('@/screens/SupervisorPanel', () => ({
  default: (p: {
    contrato: ContratoResponse | null
    onSeleccionarContrato: (id: number) => void
    estadoRegistros: string
    onReintentarRegistros: () => void
    onContratoActualizado: (c: ContratoResponse) => void
  }) => (
    <div>
      <p>Abierto: {p.contrato ? p.contrato.numeroContrato : 'ninguno'}</p>
      <p>Objeto: {p.contrato?.objeto ?? '—'}</p>
      <p>Bitácora: {p.estadoRegistros}</p>
      <button onClick={() => p.onSeleccionarContrato(1)}>Elegir el 1</button>
      <button onClick={() => p.onSeleccionarContrato(99)}>Elegir uno que no es suyo</button>
      <button onClick={() => p.onReintentarRegistros()}>Reintentar la bitácora</button>
      <button onClick={() => p.contrato && p.onContratoActualizado({ ...p.contrato, objeto: 'Objeto corregido' })}>
        Avisar de un cambio
      </button>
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

const BORRADOR = contrato({ id: 1, numeroContrato: 'CO1.PCCNTR.111', estado: 'BORRADOR' })
const ACTIVO = contrato({ id: 2, numeroContrato: 'CO1.PCCNTR.222', estado: 'ACTIVO' })
const CLAVE = `sicot.contratoElegido.${sesionSupervisor().usuarioId}`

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

describe('el supervisor con más de un contrato', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
    window.history.replaceState(null, '', '/')
    vi.mocked(getContratos).mockReset().mockResolvedValue([BORRADOR, ACTIVO])
    vi.mocked(getRegistrosContrato).mockReset().mockResolvedValue([])
  })

  it('sin elección previa abre el contrato ACTIVO, aunque no sea el primero', async () => {
    await entrar()
    expect(await screen.findByText('Abierto: CO1.PCCNTR.222')).toBeInTheDocument()
  })

  it('abre el que eligió la última vez en este equipo', async () => {
    localStorage.setItem(CLAVE, '1')
    await entrar()
    expect(await screen.findByText('Abierto: CO1.PCCNTR.111')).toBeInTheDocument()
  })

  it('si el que eligió ya no es suyo, vuelve al ACTIVO', async () => {
    localStorage.setItem(CLAVE, '42')
    await entrar()
    expect(await screen.findByText('Abierto: CO1.PCCNTR.222')).toBeInTheDocument()
  })

  it('elegir otro en el selector lo abre y lo recuerda; uno que no está en su lista no cambia nada', async () => {
    const usuario = await entrar()
    await screen.findByText('Abierto: CO1.PCCNTR.222')

    await usuario.click(screen.getByRole('button', { name: 'Elegir el 1' }))
    expect(await screen.findByText('Abierto: CO1.PCCNTR.111')).toBeInTheDocument()
    expect(localStorage.getItem(CLAVE)).toBe('1')

    await usuario.click(screen.getByRole('button', { name: 'Elegir uno que no es suyo' }))
    expect(screen.getByText('Abierto: CO1.PCCNTR.111')).toBeInTheDocument()
    expect(localStorage.getItem(CLAVE)).toBe('1')
  })

  it('un cambio que avisa el panel se ve en el contrato abierto', async () => {
    const usuario = await entrar()
    await screen.findByText('Abierto: CO1.PCCNTR.222')

    await usuario.click(screen.getByRole('button', { name: 'Avisar de un cambio' }))
    expect(await screen.findByText('Objeto: Objeto corregido')).toBeInTheDocument()
  })

  it('si la bitácora no se pudo leer, lo dice y se puede volver a pedir', async () => {
    vi.mocked(getRegistrosContrato).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue([])
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const usuario = await entrar()
    expect(await screen.findByText('Bitácora: error')).toBeInTheDocument()

    await usuario.click(screen.getByRole('button', { name: 'Reintentar la bitácora' }))
    expect(await screen.findByText('Bitácora: listo')).toBeInTheDocument()
    expect(getRegistrosContrato).toHaveBeenCalledTimes(2)
  })

  it('si el reintento también falla, la bitácora vuelve a decir que no se pudo leer', async () => {
    vi.mocked(getRegistrosContrato).mockRejectedValue(new TypeError('Failed to fetch'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const usuario = await entrar()
    expect(await screen.findByText('Bitácora: error')).toBeInTheDocument()

    await usuario.click(screen.getByRole('button', { name: 'Reintentar la bitácora' }))
    expect(await screen.findByText('Bitácora: error')).toBeInTheDocument()
    expect(getRegistrosContrato).toHaveBeenCalledTimes(2)
  })
})
