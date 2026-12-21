import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SupervisorPanel from './SupervisorPanel'
import { PrefsProvider } from '@/prefs'
import { getAlertasContrato, marcarAlertaLeida } from '@/services/alertaService'
import { ApiError } from '@/services/api/client'
import { getContrato } from '@/services/contratoService'
import { getCronograma } from '@/services/cronogramaService'
import { getDocumentosContrato, subirDocumento } from '@/services/documentoService'
import { cambiarEstadoSubetapa, getEtapasContrato } from '@/services/etapaService'
import { useNovedadesDelContrato } from '@/hooks/useNovedadesDelContrato'
import { alerta, contrato, sesionSupervisor } from '@/test/dobles'
import type { Step, Tab } from '@/types/domain'

/**
 * Lo que el panel del supervisor hace con el servidor fuera de los documentos:
 * cerrar un sub-paso (con red, sin red y cuando el servidor dice que no),
 * marcar una alerta como leída desde la bandeja, y ponerse al día cuando otro
 * equipo movió el mismo contrato. Son los caminos que ninguna otra prueba del
 * panel recorría, y en los tres un fallo se nota tarde: un avance que parece
 * guardado y no lo está, una alerta que vuelve, o una pantalla congelada.
 */

vi.mock('@/services/etapaService', () => ({
  getEtapasContrato: vi.fn(),
  cambiarEstadoSubetapa: vi.fn(),
}))
vi.mock('@/services/alertaService', () => ({
  getAlertasContrato: vi.fn(),
  marcarAlertaLeida: vi.fn(),
}))
vi.mock('@/services/documentoService', () => ({
  getDocumentosContrato: vi.fn(),
  subirDocumento: vi.fn(),
  generarDocumento: vi.fn(),
  firmarDocumento: vi.fn(),
  precalentarCopiloto: vi.fn(),
  preguntarCopiloto: vi.fn(),
  preguntarCopilotoEnVivo: vi.fn(),
  verificarIntegridad: vi.fn(),
  descargarDocumento: vi.fn(),
}))
vi.mock('@/services/firmaService', () => ({
  getMiFirma: vi.fn(),
}))
vi.mock('@/services/cronogramaService', () => ({
  getCronograma: vi.fn(),
}))
vi.mock('@/services/contratoService', async (original) => ({
  ...(await original<typeof import('@/services/contratoService')>()),
  getContrato: vi.fn(),
}))
// El sondeo real pregunta al servidor cada pocos segundos; aquí basta con
// quedarse con el aviso que el panel le entrega, para dispararlo a mano.
vi.mock('@/hooks/useNovedadesDelContrato', () => ({
  useNovedadesDelContrato: vi.fn(),
}))

/** El paso 1 activo con dos sub-pasos sin documento formal, los dos ya en el servidor. */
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
          apiId: 11,
        },
        {
          id: '1.2',
          label: 'Verificar la póliza',
          responsible: 'Supervisor',
          document: 'Póliza',
          completed: false,
          apiId: 12,
        },
      ],
    },
  ]
}

async function montar(
  vista: Tab = 'contrato',
  pasosIniciales: Step[] = pasos(),
  refrescarRegistros?: () => Promise<void>,
) {
  const setSteps = vi.fn()
  const onRefreshRegistros = vi.fn().mockResolvedValue(undefined)
  const onContratoActualizado = vi.fn()
  render(
    <PrefsProvider>
      <SupervisorPanel
        vista={vista}
        onCambiarVista={vi.fn()}
        steps={pasosIniciales}
        setSteps={setSteps}
        usuario={sesionSupervisor()}
        contrato={contrato()}
        cargandoContrato={false}
        errorContrato={false}
        onLogout={vi.fn()}
        onOpenSettings={vi.fn()}
        onStartTour={vi.fn()}
        registros={[]}
        onRefreshRegistros={refrescarRegistros ?? onRefreshRegistros}
        onContratoActualizado={onContratoActualizado}
      />
    </PrefsProvider>,
  )
  await act(async () => {})
  return { setSteps, onRefreshRegistros, onContratoActualizado }
}

/** Abre el paso 1 en el recorrido guiado y pulsa «Marcar completado» en el 1.1, que no es el último. */
async function cerrarElPrimerSubPaso() {
  await act(async () => fireEvent.click(screen.getByRole('button', { name: /iniciar paso 1/i })))
  await act(async () => fireEvent.click(screen.getByRole('button', { name: /marcar completado/i })))
}

/** El aviso que el panel le dio al sondeo de novedades en su último render. */
function avisoDeNovedades(): () => void {
  const llamadas = vi.mocked(useNovedadesDelContrato).mock.calls
  return llamadas[llamadas.length - 1][1]
}

beforeEach(async () => {
  vi.mocked(getEtapasContrato).mockReset().mockResolvedValue([])
  vi.mocked(cambiarEstadoSubetapa).mockReset()
  vi.mocked(getAlertasContrato).mockReset().mockResolvedValue([])
  vi.mocked(marcarAlertaLeida).mockReset().mockResolvedValue(undefined)
  vi.mocked(getDocumentosContrato).mockReset().mockResolvedValue([])
  vi.mocked(getCronograma)
    .mockReset()
    .mockResolvedValue(null as never)
  vi.mocked(getContrato).mockReset()
  vi.mocked(useNovedadesDelContrato).mockClear()
  vi.mocked((await import('@/services/firmaService')).getMiFirma).mockResolvedValue({
    tieneFirmaActiva: true,
    firmaId: 'FIRMA-TEST',
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

/**
 * El paso 1 con un solo sub-paso (el último) y el paso 2 detrás. `segundoCerrado`
 * dice si el 2.1 ya está cerrado: se llega a él desde Documentos o desde el
 * Copiloto, así que puede cerrarse antes que el paso 1.
 */
function pasosConElSiguiente(segundoCerrado: boolean): Step[] {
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
          apiId: 11,
        },
      ],
    },
    {
      id: 2,
      title: 'ACTA DE INICIO',
      status: segundoCerrado ? 'active' : 'pending',
      subSteps: [
        {
          id: '2.1',
          label: 'Recibir el acta',
          responsible: 'Supervisor',
          document: 'Acta',
          completed: segundoCerrado,
          apiId: 21,
        },
        {
          id: '2.2',
          label: 'Contactos SST',
          responsible: 'Supervisor',
          document: 'Correo',
          completed: false,
          apiId: 22,
        },
      ],
    },
  ]
}

/** Cierra el 1.1, que es el último del paso 1, confirmando sin la revisión del Copiloto. */
async function cerrarElPasoUno() {
  await act(async () => fireEvent.click(screen.getByRole('button', { name: /iniciar paso 1/i })))
  await act(async () => fireEvent.click(screen.getByRole('button', { name: /marcar completado/i })))
  await act(async () => fireEvent.click(screen.getByRole('button', { name: /confirmar paso 1 .*sin revisión/i })))
}

describe('SupervisorPanel — cerrar el último sub-paso de un paso', () => {
  it('pone en curso el primer sub-paso del paso siguiente', async () => {
    vi.mocked(cambiarEstadoSubetapa).mockResolvedValue({ id: 11, estado: 'COMPLETADA' } as never)
    await montar('contrato', pasosConElSiguiente(false))

    await cerrarElPasoUno()

    expect(cambiarEstadoSubetapa).toHaveBeenCalledWith(1, { id: 11, codigo: '1.1' }, 'COMPLETADA')
    expect(cambiarEstadoSubetapa).toHaveBeenCalledWith(1, { id: 21, codigo: '2.1' }, 'EN_CURSO')
  })

  it('no reabre el primer sub-paso del paso siguiente si ya estaba cerrado', async () => {
    // Hasta el 21-12-2026 se mandaba EN_CURSO igual, y el servidor lo tomaba
    // como un retroceso: el 2.1 cerrado volvía a quedar abierto.
    vi.mocked(cambiarEstadoSubetapa).mockResolvedValue({ id: 11, estado: 'COMPLETADA' } as never)
    await montar('contrato', pasosConElSiguiente(true))

    await cerrarElPasoUno()

    expect(cambiarEstadoSubetapa).toHaveBeenCalledWith(1, { id: 11, codigo: '1.1' }, 'COMPLETADA')
    expect(cambiarEstadoSubetapa).toHaveBeenCalledTimes(1)
  })
})

describe('SupervisorPanel — después de cargar el acta firmada', () => {
  /**
   * El acta ya quedó cargada; refrescar la bitácora es secundario. Hasta el
   * 21-12-2026 ese refresco iba sin `catch`, y si fallaba quedaba como un
   * rechazo de promesa sin atender (vitest lo da por error de la prueba).
   */
  it('si la bitácora no se puede refrescar, la carga sigue bien y no queda ningún rechazo suelto', async () => {
    vi.mocked(subirDocumento).mockResolvedValue({ id: 90 } as never)
    const conActa = pasos()
    conActa[0].subSteps[0] = { ...conActa[0].subSteps[0], documentosRequeridos: 'ACTA_FIRMADA_Y_ENVIO' }
    // Una función normal y no un vi.fn() para el rechazo: el espía de vitest
    // se engancha a la promesa que devuelve y la da por atendida, y la prueba
    // pasaría con el fallo puesto.
    let refrescos = 0
    const refrescarQueFalla = () => {
      refrescos++
      return Promise.reject(new TypeError('Failed to fetch'))
    }
    const sueltos: unknown[] = []
    const anotar = (motivo: unknown) => sueltos.push(motivo)
    process.on('unhandledRejection', anotar)
    try {
      await montar('contrato', conActa, refrescarQueFalla)

      await act(async () => fireEvent.click(screen.getByRole('button', { name: /iniciar paso 1/i })))
      const campo = document.querySelector('input[type="file"][accept="application/pdf"]') as HTMLInputElement
      await act(async () => {
        fireEvent.change(campo, {
          target: { files: [new File(['%PDF'], 'acta.pdf', { type: 'application/pdf' })] },
        })
      })
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20))
      })
    } finally {
      process.off('unhandledRejection', anotar)
    }

    expect(subirDocumento).toHaveBeenCalledOnce()
    expect(refrescos).toBe(1)
    expect(sueltos).toEqual([])
  })
})

describe('SupervisorPanel — cerrar un sub-paso', () => {
  it('con red lo registra en el servidor y vuelve a pedir las etapas, sin avisar de nada más', async () => {
    vi.mocked(cambiarEstadoSubetapa).mockResolvedValue({ id: 11, estado: 'COMPLETADA' } as never)
    const { setSteps } = await montar()
    setSteps.mockClear()
    vi.mocked(getEtapasContrato).mockClear()

    await cerrarElPrimerSubPaso()

    expect(cambiarEstadoSubetapa).toHaveBeenCalledWith(1, { id: 11, codigo: '1.1' }, 'COMPLETADA')
    // No era el último del paso: no se abre el paso siguiente.
    expect(cambiarEstadoSubetapa).toHaveBeenCalledTimes(1)
    expect(getEtapasContrato).toHaveBeenCalledWith(1)
    // El avance optimista se pinta en el acto, con el 1.1 cerrado.
    const optimista = setSteps.mock.calls[0][0] as Step[]
    expect(optimista[0].subSteps.map((s) => s.completed)).toEqual([true, false])
    expect(screen.queryByText(/sin conexión con el servidor/i)).not.toBeInTheDocument()
  })

  it('sin red lo dice: quedó guardado en este equipo y se enviará al volver', async () => {
    vi.mocked(cambiarEstadoSubetapa).mockResolvedValue(null)
    await montar()

    await cerrarElPrimerSubPaso()

    expect(
      screen.getByText(
        /sin conexión con el servidor: el cierre de «Revisar estudios previos» quedó guardado en este equipo/i,
      ),
    ).toBeInTheDocument()
  })

  it('si el servidor no lo acepta, deshace el avance y dice el motivo', async () => {
    vi.mocked(cambiarEstadoSubetapa).mockRejectedValue(new ApiError(409, 'El paso anterior no está cerrado'))
    const { setSteps } = await montar()
    setSteps.mockClear()
    vi.mocked(getEtapasContrato).mockClear()

    await cerrarElPrimerSubPaso()

    // Primero el avance optimista, luego el estado de antes, tal cual.
    expect(setSteps).toHaveBeenCalledTimes(2)
    expect(setSteps.mock.calls[1][0]).toEqual(pasos())
    expect(getEtapasContrato).not.toHaveBeenCalled()
    expect(
      screen.getByText(
        'No pude registrar "Revisar estudios previos" como completado: El paso anterior no está cerrado. Vuelva a intentarlo.',
      ),
    ).toBeInTheDocument()
  })

  it('un fallo que no es del servidor no se disfraza: dice que no se pudo guardar', async () => {
    vi.mocked(cambiarEstadoSubetapa).mockRejectedValue(new TypeError('x is undefined'))
    await montar()

    await cerrarElPrimerSubPaso()

    expect(screen.getByText(/no se pudo guardar el avance en el servidor/i)).toBeInTheDocument()
    expect(screen.queryByText(/x is undefined/)).not.toBeInTheDocument()
  })
})

describe('SupervisorPanel — marcar una alerta como leída desde la bandeja', () => {
  it('la quita de la bandeja y se lo dice al servidor', async () => {
    vi.mocked(getAlertasContrato).mockResolvedValue([alerta({ id: 5, mensaje: 'Vence la póliza el viernes' })])
    await montar('bandeja')
    expect(screen.getByText('Vence la póliza el viernes')).toBeInTheDocument()

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Marcar como leída' })))

    expect(marcarAlertaLeida).toHaveBeenCalledWith(5, 1)
    expect(screen.queryByText('Vence la póliza el viernes')).not.toBeInTheDocument()
  })

  it('si el servidor falla al marcarla, no vuelve a aparecer ni rompe la pantalla', async () => {
    const consola = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(getAlertasContrato).mockResolvedValue([alerta({ id: 5, mensaje: 'Vence la póliza el viernes' })])
    vi.mocked(marcarAlertaLeida).mockRejectedValue(new Error('sin red'))
    await montar('bandeja')

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Marcar como leída' })))

    expect(screen.queryByText('Vence la póliza el viernes')).not.toBeInTheDocument()
    expect(consola).toHaveBeenCalledWith('No se pudo marcar la alerta como leída:', expect.any(Error))
  })
})

describe('SupervisorPanel — cuando otro equipo movió el contrato', () => {
  it('vuelve a pedir todo lo que se ve: alertas, documentos, cronograma, registros y la ficha', async () => {
    const actualizado = contrato({ valor: 9_999_000 })
    vi.mocked(getContrato).mockResolvedValue(actualizado)
    const { onRefreshRegistros, onContratoActualizado } = await montar()
    expect(useNovedadesDelContrato).toHaveBeenLastCalledWith(1, expect.any(Function))
    vi.mocked(getAlertasContrato).mockClear()
    vi.mocked(getDocumentosContrato).mockClear()
    vi.mocked(getCronograma).mockClear()

    await act(async () => avisoDeNovedades()())

    expect(getAlertasContrato).toHaveBeenCalledWith(1)
    expect(getDocumentosContrato).toHaveBeenCalledWith(1)
    expect(getCronograma).toHaveBeenCalledWith(1)
    expect(onRefreshRegistros).toHaveBeenCalled()
    expect(getContrato).toHaveBeenCalledWith(1)
    expect(onContratoActualizado).toHaveBeenCalledWith(actualizado)
  })

  it('si la ficha ya no se puede leer (p. ej. se reasignó), el resto sigue y no se rompe nada', async () => {
    vi.mocked(getContrato).mockRejectedValue(new ApiError(404, 'No existe'))
    const { onRefreshRegistros, onContratoActualizado } = await montar()
    onRefreshRegistros.mockRejectedValue(new Error('sin red'))
    vi.mocked(getAlertasContrato).mockClear()

    await act(async () => avisoDeNovedades()())

    expect(getAlertasContrato).toHaveBeenCalledWith(1)
    expect(onContratoActualizado).not.toHaveBeenCalled()
    // La pantalla sigue en pie con el contrato de antes.
    expect(within(document.body).getAllByText(/CTMA/).length).toBeGreaterThan(0)
  })
})
