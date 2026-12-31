import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SupervisorPanel from './SupervisorPanel'
import { PrefsProvider } from '@/prefs'
import { descargarDocumento, getDocumentosContrato, preguntarCopiloto } from '@/services/documentoService'
import type { AccionCopiloto } from '@/services/api/types'
import { contrato, documento, sesionSupervisor } from '@/test/dobles'
import type { Step } from '@/types/domain'

/**
 * Los botones que trae una respuesta del Copiloto, uno por tipo de acción.
 *
 * SupervisorPanel.copiloto.test.tsx ya prueba dos (abrir un sub-paso y ver las
 * alertas). Los demás no los ejecutaba ninguna prueba, y uno de ellos es el
 * único que hace algo más que navegar: «Descargar», que baja un archivo desde
 * el chat. Ahí es donde un fallo pasa sin síntoma —el toque no hace nada, o
 * abre dos «Guardar como» seguidos— y lo que se fija aquí es lo que el
 * supervisor ve en cada caso.
 */

vi.mock('@/services/etapaService', () => ({
  getEtapasContrato: vi.fn(),
  cambiarEstadoSubetapa: vi.fn(),
}))
vi.mock('@/services/alertaService', () => ({
  getAlertasContrato: vi.fn(),
  marcarAlertaLeida: vi.fn(),
}))
vi.mock('@/services/documentoService', () => {
  const preguntarCopiloto = vi.fn()
  return {
    getDocumentosContrato: vi.fn(),
    generarDocumento: vi.fn(),
    firmarDocumento: vi.fn(),
    precalentarCopiloto: vi.fn(),
    preguntarCopiloto,
    preguntarCopilotoEnVivo: (contratoId: number, pregunta: string, historial?: unknown, opciones?: unknown) =>
      preguntarCopiloto(contratoId, pregunta, historial, opciones),
    verificarIntegridad: vi.fn(),
    descargarDocumento: vi.fn(),
  }
})
vi.mock('@/services/firmaService', () => ({
  getMiFirma: vi.fn(),
}))
vi.mock('@/services/cronogramaService', () => ({
  getCronograma: vi.fn(() => new Promise(() => {})),
}))
vi.mock('@/services/novedadesService', () => ({
  getNovedades: vi.fn(() => new Promise(() => {})),
}))

/** Dos pasos: el 1 activo con su sub-paso, el 2 todavía pendiente. */
function pasos(): Step[] {
  return [
    {
      id: 1,
      title: 'INICIO — Estudios y Suscripción',
      status: 'active',
      subSteps: [
        {
          id: '1.1',
          label: 'Revisar estudios previos',
          responsible: 'Supervisor',
          document: 'Ficha',
          completed: false,
        },
      ],
    },
    {
      id: 2,
      title: 'EJECUCIÓN — Arranque',
      status: 'pending',
      subSteps: [
        { id: '2.1', label: 'Reunión de inicio', responsible: 'Supervisor', document: 'Acta', completed: false },
      ],
    },
  ]
}

async function montar() {
  const onCambiarVista = vi.fn()
  const onOpenSettings = vi.fn()
  render(
    <PrefsProvider>
      <SupervisorPanel
        vista="contrato"
        onCambiarVista={onCambiarVista}
        steps={pasos()}
        setSteps={vi.fn()}
        usuario={sesionSupervisor()}
        contrato={contrato()}
        cargandoContrato={false}
        errorContrato={false}
        onLogout={vi.fn()}
        onOpenSettings={onOpenSettings}
        onStartTour={vi.fn()}
        registros={[]}
        onRefreshRegistros={vi.fn().mockResolvedValue(undefined)}
      />
    </PrefsProvider>,
  )
  await act(async () => {})
  return { onCambiarVista, onOpenSettings }
}

/** El Copiloto responde ofreciendo una acción con la etiqueta dada. */
function responderCon(accion: Partial<AccionCopiloto> & Pick<AccionCopiloto, 'tipo' | 'etiqueta'>) {
  vi.mocked(preguntarCopiloto).mockResolvedValueOnce({
    respuesta: 'Aquí lo tiene.',
    fuente: 'SISTEMA',
    accion: { paso: null, subpaso: null, documentoTipo: null, documentoId: null, ...accion },
  })
}

async function preguntarYPulsar(etiqueta: RegExp) {
  fireEvent.change(screen.getByRole('textbox', { name: /mensaje para el copiloto/i }), {
    target: { value: 'ayúdeme' },
  })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /enviar al copiloto/i }))
  })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: etiqueta }))
  })
}

beforeEach(async () => {
  vi.mocked(preguntarCopiloto).mockReset()
  vi.mocked(descargarDocumento).mockReset()
  vi.mocked((await import('@/services/etapaService')).getEtapasContrato).mockResolvedValue([])
  vi.mocked((await import('@/services/alertaService')).getAlertasContrato).mockResolvedValue([])
  vi.mocked(getDocumentosContrato).mockResolvedValue([])
  vi.mocked((await import('@/services/firmaService')).getMiFirma).mockResolvedValue({
    tieneFirmaActiva: true,
    firmaId: 'FIRMA-TEST',
  })
})

describe('SupervisorPanel — los botones que ofrece el Copiloto', () => {
  it('«descargar» baja el documento del contrato y avisa en el chat que quedó guardado', async () => {
    vi.mocked(getDocumentosContrato).mockResolvedValue([documento({ id: 7, nombre: 'Acta de Inicio' })])
    vi.mocked(descargarDocumento).mockResolvedValue('guardado')
    responderCon({ tipo: 'DESCARGAR_DOCUMENTO', documentoId: 7, etiqueta: 'Descargar el acta' })
    await montar()

    await preguntarYPulsar(/descargar el acta/i)

    expect(descargarDocumento).toHaveBeenCalledExactlyOnceWith(1, 7, 'Acta de Inicio')
    expect(screen.getByText('«Acta de Inicio» quedó guardado donde usted eligió.')).toBeInTheDocument()
  })

  it('un segundo toque mientras baja no abre otro «Guardar como»', async () => {
    vi.mocked(getDocumentosContrato).mockResolvedValue([documento({ id: 7, nombre: 'Acta de Inicio' })])
    let terminar!: (r: 'guardado') => void
    vi.mocked(descargarDocumento).mockReturnValue(new Promise((r) => (terminar = r)))
    responderCon({ tipo: 'DESCARGAR_DOCUMENTO', documentoId: 7, etiqueta: 'Descargar el acta' })
    await montar()

    await preguntarYPulsar(/descargar el acta/i)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /descargar el acta/i }))
    })
    expect(descargarDocumento).toHaveBeenCalledTimes(1)

    // Terminada la primera, el botón vuelve a servir.
    await act(async () => terminar('guardado'))
    vi.mocked(descargarDocumento).mockResolvedValue('cancelado' as never)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /descargar el acta/i }))
    })
    expect(descargarDocumento).toHaveBeenCalledTimes(2)
  })

  it('si la descarga falla, el chat dice el motivo en vez de quedarse callado', async () => {
    vi.mocked(getDocumentosContrato).mockResolvedValue([documento({ id: 7, nombre: 'Acta de Inicio' })])
    vi.mocked(descargarDocumento).mockRejectedValue(new TypeError('Failed to fetch'))
    responderCon({ tipo: 'DESCARGAR_DOCUMENTO', documentoId: 7, etiqueta: 'Descargar el acta' })
    await montar()

    await preguntarYPulsar(/descargar el acta/i)

    expect(
      screen.getByText(/no se pudo descargar «acta de inicio»: no hubo respuesta del servidor/i),
    ).toBeInTheDocument()
  })

  it('si este equipo todavía no tiene el documento en su lista, abre Documentos en vez de bajar a ciegas', async () => {
    responderCon({ tipo: 'DESCARGAR_DOCUMENTO', documentoId: 99, etiqueta: 'Descargar el informe' })
    const { onCambiarVista } = await montar()

    await preguntarYPulsar(/descargar el informe/i)

    expect(descargarDocumento).not.toHaveBeenCalled()
    expect(onCambiarVista).toHaveBeenCalledExactlyOnceWith('documentos')
  })

  it('«ver documentos» lleva a la pestaña de documentos', async () => {
    responderCon({ tipo: 'MOSTRAR_DOCUMENTOS', etiqueta: 'Ver los documentos' })
    const { onCambiarVista } = await montar()

    await preguntarYPulsar(/ver los documentos/i)

    expect(onCambiarVista).toHaveBeenCalledExactlyOnceWith('documentos')
  })

  it('«ir al paso» abre ese paso del contrato', async () => {
    responderCon({ tipo: 'IR_A_PASO', paso: 2, etiqueta: 'Ir al paso 2' })
    const { onCambiarVista } = await montar()
    expect(screen.queryByText('Reunión de inicio')).not.toBeInTheDocument()

    await preguntarYPulsar(/ir al paso 2/i)

    expect(onCambiarVista).toHaveBeenCalledExactlyOnceWith('contrato')
    expect(screen.getByText('Reunión de inicio')).toBeInTheDocument()
  })

  it('un sub-paso que este contrato no tiene lleva a su paso, deducido del número', async () => {
    // El servidor no manda el paso: sale de «2.9». Y como el 2.9 no existe
    // aquí, se abre el paso 2 en vez de quedarse sin hacer nada.
    responderCon({ tipo: 'IR_A_SUBPASO', subpaso: '2.9', etiqueta: 'Abrir el sub-paso 2.9' })
    const { onCambiarVista } = await montar()
    expect(screen.queryByText('Reunión de inicio')).not.toBeInTheDocument()

    await preguntarYPulsar(/abrir el sub-paso 2\.9/i)

    expect(onCambiarVista).toHaveBeenCalledExactlyOnceWith('contrato')
    expect(screen.getByText('Reunión de inicio')).toBeInTheDocument()
  })

  it('«configuración» abre los ajustes', async () => {
    responderCon({ tipo: 'IR_A_CONFIGURACION', etiqueta: 'Abrir la configuración' })
    const { onOpenSettings } = await montar()

    await preguntarYPulsar(/abrir la configuración/i)

    expect(onOpenSettings).toHaveBeenCalledOnce()
  })
})
