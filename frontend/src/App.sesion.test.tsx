import { act, render, screen, waitFor } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import App, { AVISO_SESION_VENCIDA } from './App'
import { profundidadDeNavegacion } from '@/services/pilaDeNavegacion'
import { getContratos } from '@/services/contratoService'
import { getRegistrosContrato } from '@/services/registroService'
import { onUnauthorized } from '@/services/api/client'
import { contrato, sesionSupervisor } from '@/test/dobles'

/**
 * El historial del navegador a lo largo de un ciclo de sesión.
 *
 * **Qué protege.** El botón «atrás» del teléfono se quedaba muerto después de
 * cerrar sesión: cada pulsación iba a una vista del panel, el guardia de sesión
 * la devolvía a `/login` y la pantalla no cambiaba, tantas veces como vistas se
 * hubieran visitado. En un arranque limpio, sin nada apilado, sí salía de la
 * aplicación. Es el punto 13 de `docs/operacion/PRUEBA_MANUAL_APK.md`, observado
 * el 08-10-2026 en el emulador.
 *
 * **Por qué se mira `history.state.idx`.** Lo que decide si «atrás» cierra la
 * aplicación es cuántas entradas hay DETRÁS de la actual, y eso no se puede leer
 * del DOM: `history.length` cuenta también las de delante y `location` solo dice
 * dónde se está. El índice de la entrada actual es el dato exacto —es el que
 * lleva react-router en el estado del historial— y la afirmación que importa es
 * que al cerrar sesión vuelve a ser el que era al entrar.
 */

vi.mock('@/screens/LoginScreen', () => ({
  default: ({
    onLogin,
    aviso,
  }: {
    onLogin: (s: ReturnType<typeof sesionSupervisor>) => void
    aviso?: string | null
  }) => (
    <div>
      {aviso && <p role="status">{aviso}</p>}
      <button onClick={() => onLogin(sesionSupervisor())}>Ingresar</button>
    </div>
  ),
}))

// El cliente real, salvo el registro del aviso de 401: se guarda para poder
// dispararlo como lo haría una petición rechazada.
vi.mock('@/services/api/client', async (original) => ({
  ...(await original<typeof import('@/services/api/client')>()),
  onUnauthorized: vi.fn(),
}))

// El panel real no aporta nada a esta prueba y arrastra el contrato, las
// etapas, las alertas y el Copiloto. Lo que hace falta de él son las dos cosas
// que mueven el historial: cambiar de vista y cerrar sesión.
vi.mock('@/screens/SupervisorPanel', () => ({
  default: ({
    vista,
    onCambiarVista,
    onLogout,
    estadoRegistros,
    onReintentarRegistros,
  }: {
    vista: string
    onCambiarVista: (v: string) => void
    onLogout: () => void
    estadoRegistros?: string
    onReintentarRegistros?: () => void
  }) => (
    <div>
      <p>Vista: {vista}</p>
      <p>Bitácora: {estadoRegistros}</p>
      <button onClick={onReintentarRegistros}>Reintentar bitácora</button>
      <button onClick={() => onCambiarVista('alertas')}>Ir a alertas</button>
      <button onClick={() => onCambiarVista('documentos')}>Ir a documentos</button>
      <button onClick={() => onCambiarVista('registros')}>Ir a registros</button>
      <button onClick={onLogout}>Cerrar sesión</button>
    </div>
  ),
}))
vi.mock('@/screens/GestionPanel', () => ({ default: () => <div>Gestión</div> }))
vi.mock('@/screens/AdminPanel', () => ({ default: () => <div>Administración</div> }))
vi.mock('@/components/AvatarLayer', () => ({ default: () => null }))
vi.mock('@/components/Settings', () => ({ default: () => null }))
vi.mock('@/services/contratoService', () => ({ getContratos: vi.fn() }))
vi.mock('@/services/registroService', () => ({ getRegistrosContrato: vi.fn() }))
// El sondeo de novedades (ADR-016) pregunta al abrir el contrato y cada pocos
// segundos. Sin simularlo, la petición sale a un backend que aquí no existe y
// ensucia la salida; se deja colgada porque estas pruebas no miden la
// propagación entre equipos.
vi.mock('@/services/novedadesService', () => ({
  getNovedades: vi.fn(() => new Promise(() => {})),
}))

/** Índice de la entrada de historial actual, tal como lo lleva react-router. */
const indiceDeHistorial = () => (window.history.state as { idx?: number } | null)?.idx ?? 0

describe('historial a lo largo de la sesión', () => {
  beforeEach(() => {
    sessionStorage.clear()
    window.history.replaceState(null, '', '/')
    vi.mocked(getContratos).mockResolvedValue([])
    vi.mocked(getRegistrosContrato).mockResolvedValue([])
  })

  it('cerrar sesión deja el historial como estaba al entrar', async () => {
    const usuario = userEvent.setup()
    render(
      <BrowserRouter>
        <App />
      </BrowserRouter>,
    )

    await usuario.click(await screen.findByRole('button', { name: 'Ingresar' }))
    await screen.findByText('Vista: bandeja')

    // La entrada a la sesión se hace con `replace`, así que esta es la base.
    const base = indiceDeHistorial()
    expect(profundidadDeNavegacion()).toBe(0)

    await usuario.click(screen.getByRole('button', { name: 'Ir a alertas' }))
    await screen.findByText('Vista: alertas')
    await usuario.click(screen.getByRole('button', { name: 'Ir a documentos' }))
    await screen.findByText('Vista: documentos')
    await usuario.click(screen.getByRole('button', { name: 'Ir a registros' }))
    await screen.findByText('Vista: registros')

    // Tres vistas, tres entradas apiladas: es lo que antes se quedaba debajo de
    // `/login` y se comía tres pulsaciones del botón «atrás».
    await waitFor(() => expect(profundidadDeNavegacion()).toBe(3))
    expect(indiceDeHistorial()).toBe(base + 3)

    await usuario.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    await waitFor(() => expect(window.location.pathname).toBe('/login'))
    // Lo que de verdad se afirma: no queda ninguna entrada del panel detrás, así
    // que la siguiente pulsación de «atrás» cierra la aplicación en vez de
    // rebotar contra el guardia de sesión.
    await waitFor(() => expect(indiceDeHistorial()).toBe(base))
    expect(profundidadDeNavegacion()).toBe(0)
    expect(await screen.findByRole('button', { name: 'Ingresar' })).toBeInTheDocument()
  })

  // El caso que sí funcionaba antes del arreglo, para que siga funcionando:
  // entrar y cerrar sesión sin moverse de la primera vista.
  it('cerrar sesión sin haber cambiado de vista no mueve el historial', async () => {
    const usuario = userEvent.setup()
    render(
      <BrowserRouter>
        <App />
      </BrowserRouter>,
    )

    await usuario.click(await screen.findByRole('button', { name: 'Ingresar' }))
    await screen.findByText('Vista: bandeja')
    const base = indiceDeHistorial()

    await usuario.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    await waitFor(() => expect(window.location.pathname).toBe('/login'))
    expect(indiceDeHistorial()).toBe(base)
  })
})

/** El último manejador de 401 que App registró en el cliente HTTP. */
function dispararUn401() {
  const llamadas = vi.mocked(onUnauthorized).mock.calls
  const manejador = llamadas[llamadas.length - 1]?.[0]
  if (!manejador) throw new Error('App no registró el manejador de 401')
  act(() => manejador())
}

function montar() {
  render(
    <BrowserRouter>
      <App />
    </BrowserRouter>,
  )
}

/**
 * Vencer no es cerrar sesión. El primer 401 llamaba al mismo cierre que el
 * botón: se llevaba la copia local y el acceso sin red, y dejaba a la persona
 * en el login sin una palabra.
 */
describe('sesión vencida', () => {
  beforeEach(() => {
    sessionStorage.clear()
    window.history.replaceState(null, '', '/')
    vi.mocked(getContratos).mockResolvedValue([])
    vi.mocked(getRegistrosContrato).mockResolvedValue([])
  })

  it('un 401 lleva al acceso con el aviso y conserva el acceso sin red', async () => {
    const usuario = userEvent.setup()
    montar()
    await usuario.click(await screen.findByRole('button', { name: 'Ingresar' }))
    await screen.findByText('Vista: bandeja')
    // La huella del acceso sin red (accesoSinRed.ts), que el cierre borraría.
    localStorage.setItem('sicot.acceso-sin-red', '{"usuarioId":3}')

    dispararUn401()

    await waitFor(() => expect(window.location.pathname).toBe('/login'))
    expect(await screen.findByRole('status')).toHaveTextContent(AVISO_SESION_VENCIDA)
    expect(localStorage.getItem('sicot.session')).toBeNull()
    expect(localStorage.getItem('sicot.acceso-sin-red')).not.toBeNull()
  })

  it('«Cerrar sesión» no muestra el aviso de sesión vencida', async () => {
    const usuario = userEvent.setup()
    montar()
    await usuario.click(await screen.findByRole('button', { name: 'Ingresar' }))
    await screen.findByText('Vista: bandeja')

    await usuario.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    await screen.findByRole('button', { name: 'Ingresar' })
    expect(screen.queryByText(AVISO_SESION_VENCIDA)).not.toBeInTheDocument()
  })

  it('el aviso desaparece al volver a entrar', async () => {
    const usuario = userEvent.setup()
    montar()
    await usuario.click(await screen.findByRole('button', { name: 'Ingresar' }))
    await screen.findByText('Vista: bandeja')
    dispararUn401()
    await screen.findByText(AVISO_SESION_VENCIDA)

    await usuario.click(screen.getByRole('button', { name: 'Ingresar' }))

    await screen.findByText('Vista: bandeja')
    expect(screen.queryByText(AVISO_SESION_VENCIDA)).not.toBeInTheDocument()
  })
})

/** La bitácora distingue «cargando», «no se pudo» y «vacía de verdad». */
describe('bitácora del contrato', () => {
  beforeEach(() => {
    sessionStorage.clear()
    window.history.replaceState(null, '', '/')
    vi.mocked(getContratos).mockResolvedValue([contrato()])
  })

  it('un fallo al consultarla queda como error, y «reintentar» la vuelve a pedir', async () => {
    vi.mocked(getRegistrosContrato).mockRejectedValueOnce(new Error('servidor caído')).mockResolvedValue([])
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const usuario = userEvent.setup()
    montar()
    await usuario.click(await screen.findByRole('button', { name: 'Ingresar' }))

    expect(await screen.findByText('Bitácora: error')).toBeInTheDocument()

    await usuario.click(screen.getByRole('button', { name: 'Reintentar bitácora' }))

    expect(await screen.findByText('Bitácora: listo')).toBeInTheDocument()
    expect(getRegistrosContrato).toHaveBeenCalledTimes(2)
  })
})
