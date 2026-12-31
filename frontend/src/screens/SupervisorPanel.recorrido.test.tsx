import { useState } from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SupervisorPanel from './SupervisorPanel'
import { PrefsProvider } from '@/prefs'
import { contrato, documento, sesionSupervisor } from '@/test/dobles'
import { ApiError } from '@/services/api/client'
import type { EtapaResponse } from '@/services/api/types'
import type { Step } from '@/types/domain'
import { mapEtapas } from '@/services/mappers'

/**
 * El recorrido del contrato: qué está abierto al entrar, qué se abre al cerrar
 * un sub-paso y cómo se vuelve atrás.
 *
 * Es lo que el supervisor usa cada vez, y hasta el 31-12-2026 fallaba en lo
 * básico: abría siempre el Paso 1, que le llega hecho; avanzaba por la posición
 * y no por lo que faltaba, así que anunciaba «Ha completado el Paso 3» con otros
 * tres sin cerrar; y un «Marcar completado» pulsado sin querer no se podía
 * deshacer.
 */
vi.mock('@/services/etapaService', () => ({
  getEtapasContrato: vi.fn(),
  cambiarEstadoSubetapa: vi.fn(),
}))
vi.mock('@/services/alertaService', () => ({ getAlertasContrato: vi.fn(), marcarAlertaLeida: vi.fn() }))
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
    verBorrador: vi.fn(),
    getPlantillasDocumento: vi.fn(),
  }
})
vi.mock('@/services/novedadesService', () => ({ getNovedades: vi.fn(() => new Promise(() => {})) }))
vi.mock('@/services/firmaService', () => ({ getMiFirma: vi.fn() }))

const { cambiarEstadoSubetapa, getEtapasContrato } = await import('@/services/etapaService')
const { getDocumentosContrato } = await import('@/services/documentoService')
const { getAlertasContrato } = await import('@/services/alertaService')
const { getMiFirma } = await import('@/services/firmaService')

const NOMBRES: Record<string, string> = {
  '1.1': 'Contrato perfeccionado',
  '1.2': 'Designación registrada',
  '3.1': 'Inspección física en bodega',
  '3.2': 'Evidencia fotográfica',
  '3.3': 'Entrada al almacén',
  '3.4': 'Informe de Supervisión',
  '4.1': 'Verificación PILA',
}

/** Etapas como las da el servidor, con los sub-pasos que se digan ya cerrados. */
function etapas(cerrados: string[]): EtapaResponse[] {
  const etapa = (id: number, nombre: string, codigos: string[]): EtapaResponse => {
    const hechos = codigos.filter((c) => cerrados.includes(c)).length
    return {
      id,
      numero: id,
      nombre,
      estado: hechos === codigos.length ? 'COMPLETADA' : id === 3 ? 'EN_CURSO' : 'PENDIENTE',
      porcentaje: Math.round((hechos / codigos.length) * 100),
      subEtapas: codigos.map((codigo) => ({
        id: Number(codigo.replace('.', '')),
        codigo,
        nombre: NOMBRES[codigo],
        descripcion: `Descripción del ${codigo}`,
        estado: cerrados.includes(codigo) ? 'COMPLETADA' : 'PENDIENTE',
        responsable: 'Supervisor',
      })),
    }
  }
  return [
    etapa(1, 'INICIO — Designación', ['1.1', '1.2']),
    etapa(3, 'INSPECCIÓN — Monitoreo y Ejecución', ['3.1', '3.2', '3.3', '3.4']),
    etapa(4, 'RECEPCIÓN — Verificación y Recibo', ['4.1']),
  ]
}

const DEL_PASO_1 = ['1.1', '1.2']

/** Un servidor de verdad: lo que se cierra o se abre queda, y las etapas lo reflejan. */
function servidor(cerradosAlEmpezar: string[]) {
  const cerrados = new Set(cerradosAlEmpezar)
  vi.mocked(cambiarEstadoSubetapa).mockImplementation((async (_c: number, s: { codigo: string }, estado: string) => {
    if (estado === 'COMPLETADA') cerrados.add(s.codigo)
    else cerrados.delete(s.codigo)
    return {}
  }) as unknown as typeof cambiarEstadoSubetapa)
  vi.mocked(getEtapasContrato).mockImplementation(async () => etapas([...cerrados]))
  return { cerrados }
}

async function montar(cerrados: string[], props: Partial<React.ComponentProps<typeof SupervisorPanel>> = {}) {
  // Fuera del componente: con un contrato nuevo en cada pintado, el panel lo
  // tomaría por otro contrato y volvería a cargar sus etapas sin parar.
  const fijas: Omit<React.ComponentProps<typeof SupervisorPanel>, 'steps' | 'setSteps'> = {
    vista: 'contrato',
    onCambiarVista: vi.fn(),
    usuario: sesionSupervisor(),
    contrato: contrato({ estado: 'ACTIVO' }),
    cargandoContrato: false,
    errorContrato: false,
    onLogout: vi.fn(),
    onOpenSettings: vi.fn(),
    onStartTour: vi.fn(),
    registros: [],
    onRefreshRegistros: vi.fn().mockResolvedValue(undefined),
    ...props,
  }
  function Panel() {
    const [steps, setSteps] = useState<Step[]>(() => mapEtapas(etapas(cerrados)))
    return (
      <PrefsProvider>
        <SupervisorPanel {...fijas} steps={steps} setSteps={setSteps} />
      </PrefsProvider>
    )
  }
  render(<Panel />)
  await act(async () => {})
}

const paso = (n: number) => screen.getByRole('button', { name: new RegExp(`^${n}?\\s*✓?\\s*Paso ${n} —`) })
// Por el comienzo del nombre: el Copiloto también ofrece «¿Qué hago en el 3.2?».
const fila = (codigo: string) => screen.getByRole('button', { name: new RegExp(`^${codigo.replace('.', '\\.')}`) })
const abiertos = () =>
  Object.keys(NOMBRES).filter(
    (c) =>
      document.getElementById(`sub-paso-${c}`)?.querySelector('.substep-cabecera')?.getAttribute('aria-expanded') ===
      'true',
  )
const cuerpo = (codigo: string) => within(document.getElementById(`sub-paso-${codigo}`)!)
const pulsar = async (boton: HTMLElement) => {
  await act(async () => {
    fireEvent.click(boton)
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  vi.mocked(getAlertasContrato).mockResolvedValue([])
  vi.mocked(getDocumentosContrato).mockResolvedValue([])
  vi.mocked(getMiFirma).mockResolvedValue({ tieneFirmaActiva: true, firmaId: 'FIRMA-TEST' })
})

describe('SupervisorPanel — qué está abierto', () => {
  it('al entrar abre el paso en curso y su primer sub-paso sin cerrar', async () => {
    servidor([...DEL_PASO_1, '3.1'])
    await montar([...DEL_PASO_1, '3.1'])

    expect(paso(3)).toHaveAttribute('aria-expanded', 'true')
    expect(paso(1)).toHaveAttribute('aria-expanded', 'false')
    expect(abiertos()).toEqual(['3.2'])
    expect(within(fila('3.2')).getByText('Siguiente')).toBeInTheDocument()
  })

  it('abrir otro cierra el que estaba abierto, y pulsarlo otra vez lo cierra', async () => {
    servidor(DEL_PASO_1)
    await montar(DEL_PASO_1)

    await pulsar(fila('3.3'))
    expect(abiertos()).toEqual(['3.3'])
    await pulsar(fila('3.3'))
    expect(abiertos()).toEqual([])
  })

  it('el Copiloto saluda con el paso en el que va el contrato', async () => {
    servidor([...DEL_PASO_1, '3.1'])
    await montar([...DEL_PASO_1, '3.1'])

    expect(screen.getByText(/Lo siguiente es el 3\.2, Evidencia fotográfica/)).toBeInTheDocument()
  })

  it('un sub-paso de un paso al que todavía no llega dice en cuál va', async () => {
    servidor(DEL_PASO_1)
    await montar(DEL_PASO_1)

    await pulsar(paso(4))
    await pulsar(fila('4.1'))
    expect(cuerpo('4.1').getByText(/Su contrato va en el Paso 3/)).toBeInTheDocument()
    expect(cuerpo('3.1').queryByText(/Su contrato va en el Paso/)).not.toBeInTheDocument()
  })
})

describe('SupervisorPanel — cerrar un sub-paso', () => {
  it('abre el siguiente que falta, no el de debajo', async () => {
    servidor([...DEL_PASO_1, '3.2'])
    await montar([...DEL_PASO_1, '3.2'])

    await pulsar(cuerpo('3.1').getByRole('button', { name: 'Marcar completado' }))
    expect(abiertos()).toEqual(['3.3'])
  })

  // El fallo que se vigila: el 3.3 es el último de la lista salvo el informe;
  // cerrar uno de abajo con otros pendientes arriba no completa nada.
  it('cerrar uno de abajo con otros sin cerrar arriba vuelve al que falta, sin decir que el paso quedó completo', async () => {
    servidor([...DEL_PASO_1, '3.4'])
    await montar([...DEL_PASO_1, '3.4'])

    await pulsar(fila('3.3'))
    await pulsar(cuerpo('3.3').getByRole('button', { name: 'Marcar completado' }))
    expect(abiertos()).toEqual(['3.1'])
    expect(screen.queryByText(/Paso 3 completo|Paso 3 .*completado/)).not.toBeInTheDocument()
  })

  it('cuando es el último que falta, aunque no sea el de más abajo, pide contar el paso y luego abre el paso que sigue', async () => {
    servidor([...DEL_PASO_1, '3.1', '3.2', '3.4'])
    await montar([...DEL_PASO_1, '3.1', '3.2', '3.4'])

    await pulsar(cuerpo('3.3').getByRole('button', { name: 'Marcar completado' }))
    expect(cambiarEstadoSubetapa).not.toHaveBeenCalled()
    expect(screen.getByText(/Antes de marcar el Paso 3 como completado/)).toBeInTheDocument()

    await pulsar(screen.getByRole('button', { name: 'Confirmar Paso 3 como completado sin revisión' }))
    expect(abiertos()).toEqual(['4.1'])
    expect(paso(4)).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(/Lo siguiente es el 4\.1, Verificación PILA \(Paso 4\)/)).toBeInTheDocument()
  })

  // Las observaciones del informe salen de lo que el supervisor cuente: hay que
  // preguntárselas aunque al paso le falte algo por cerrar.
  it('un documento con observaciones las pide aunque queden otros sin cerrar, y no promete cerrar el paso', async () => {
    servidor([...DEL_PASO_1, '3.1', '3.2'])
    await montar([...DEL_PASO_1, '3.1', '3.2'])

    await pulsar(fila('3.4'))
    await pulsar(cuerpo('3.4').getByRole('button', { name: 'Firmar documento' }))

    const mensaje = screen.getByText(/va en las observaciones de «Informe de Supervisión»/)
    expect(mensaje).toHaveTextContent('3.3 Entrada al almacén')
    expect(
      screen.getByRole('button', { name: 'Continuar con la firma de Informe de Supervisión sin observaciones' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Confirmar Paso 3/ })).not.toBeInTheDocument()
  })

  it('si el servidor lo rechaza, lo dice en la fila y no avanza', async () => {
    servidor([...DEL_PASO_1, '3.2'])
    vi.mocked(cambiarEstadoSubetapa).mockRejectedValue(
      new ApiError(409, 'El contrato está suspendido', {
        timestamp: '',
        status: 409,
        error: 'Conflict',
        message: 'El contrato está suspendido',
        path: '',
        fieldErrors: null,
      }),
    )
    await montar([...DEL_PASO_1, '3.2'])

    await pulsar(cuerpo('3.1').getByRole('button', { name: 'Marcar completado' }))
    expect(cuerpo('3.1').getByRole('alert')).toHaveTextContent('El contrato está suspendido')
    expect(abiertos()).toEqual(['3.1'])
  })

  // Quedó cerrado y solo falló volver a leer: decir «no pude registrarlo»
  // mandaba a repetir algo que ya estaba hecho.
  it('si se cerró y falla solo la relectura, no dice que no se registró', async () => {
    servidor([...DEL_PASO_1, '3.2'])
    await montar([...DEL_PASO_1, '3.2'])
    vi.mocked(getEtapasContrato).mockRejectedValue(new TypeError('Failed to fetch'))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    await pulsar(cuerpo('3.1').getByRole('button', { name: 'Marcar completado' }))
    expect(screen.queryByText(/No pude registrar/)).not.toBeInTheDocument()
    expect(abiertos()).toEqual(['3.3'])
  })
})

describe('SupervisorPanel — las fotos del 3.2', () => {
  it('sin fotos pregunta antes de cerrar, y se puede cerrar igual', async () => {
    servidor([...DEL_PASO_1, '3.1'])
    await montar([...DEL_PASO_1, '3.1'])

    await pulsar(cuerpo('3.2').getByRole('button', { name: 'Marcar completado' }))
    const aviso = screen.getByRole('dialog', { name: 'No ha cargado fotos' })
    expect(cambiarEstadoSubetapa).not.toHaveBeenCalled()

    await pulsar(within(aviso).getByRole('button', { name: 'Cerrar sin fotos' }))
    expect(cambiarEstadoSubetapa).toHaveBeenCalledWith(1, { id: 32, codigo: '3.2' }, 'COMPLETADA')
  })

  it.each([
    ['del 3.2', 32],
    ['de la inspección, el 3.1', 31],
  ])('con una foto %s no pregunta', async (_, subetapaId) => {
    servidor([...DEL_PASO_1, '3.1'])
    vi.mocked(getDocumentosContrato).mockResolvedValue([documento({ tipo: 'IMAGEN', subetapaId })])
    await montar([...DEL_PASO_1, '3.1'])

    await pulsar(cuerpo('3.2').getByRole('button', { name: 'Marcar completado' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(cambiarEstadoSubetapa).toHaveBeenCalled()
  })

  it('si no se pudo consultar la lista de documentos, no afirma que falten', async () => {
    servidor([...DEL_PASO_1, '3.1'])
    vi.mocked(getDocumentosContrato).mockRejectedValue(new TypeError('Failed to fetch'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await montar([...DEL_PASO_1, '3.1'])

    await pulsar(cuerpo('3.2').getByRole('button', { name: 'Marcar completado' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('SupervisorPanel — corregir un sub-paso cerrado por error', () => {
  it('lo confirma, lo abre otra vez en el servidor y lo deja a la vista', async () => {
    servidor([...DEL_PASO_1, '3.1', '3.2'])
    await montar([...DEL_PASO_1, '3.1', '3.2'])

    await pulsar(fila('3.1'))
    await pulsar(cuerpo('3.1').getByRole('button', { name: 'Corregir' }))
    expect(cambiarEstadoSubetapa).not.toHaveBeenCalled()

    await pulsar(screen.getByRole('button', { name: 'Abrir para corregir' }))
    expect(cambiarEstadoSubetapa).toHaveBeenCalledWith(1, { id: 31, codigo: '3.1' }, 'EN_CURSO')
    expect(abiertos()).toEqual(['3.1'])
    expect(cuerpo('3.1').getByRole('button', { name: 'Marcar completado' })).toBeInTheDocument()
  })

  it('lo del Paso 1 y lo que terminó en una firma no se corrigen', async () => {
    servidor([...DEL_PASO_1, '3.4'])
    await montar([...DEL_PASO_1, '3.4'])

    await pulsar(fila('3.4'))
    expect(cuerpo('3.4').queryByRole('button', { name: 'Corregir' })).not.toBeInTheDocument()
    await pulsar(paso(1))
    await pulsar(fila('1.1'))
    expect(cuerpo('1.1').queryByRole('button', { name: 'Corregir' })).not.toBeInTheDocument()
  })

  it('con el contrato finalizado tampoco', async () => {
    servidor([...DEL_PASO_1, '3.1'])
    await montar([...DEL_PASO_1, '3.1'], { contrato: contrato({ estado: 'FINALIZADO' }) })

    await pulsar(fila('3.1'))
    expect(cuerpo('3.1').queryByRole('button', { name: 'Corregir' })).not.toBeInTheDocument()
  })
})

describe('SupervisorPanel — donde el Copiloto no cabe al lado', () => {
  /** Como si la ventana midiera menos de 981 px. */
  function pantallaAngosta() {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query.includes('980px'),
          media: query,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        }) as unknown as MediaQueryList,
    )
  }

  it('empieza cerrado, para que se vea el contrato, y se abre con su botón', async () => {
    pantallaAngosta()
    servidor(DEL_PASO_1)
    await montar(DEL_PASO_1)

    expect(screen.queryByRole('textbox', { name: 'Mensaje para el Copiloto' })).not.toBeInTheDocument()
    await pulsar(screen.getByRole('button', { name: /mostrar copiloto/i }))
    expect(screen.getByRole('textbox', { name: 'Mensaje para el Copiloto' })).toBeInTheDocument()
  })

  it('al empezar el paso desde el Copiloto, se aparta y deja ver el sub-paso', async () => {
    pantallaAngosta()
    servidor(DEL_PASO_1)
    await montar(DEL_PASO_1)

    await pulsar(screen.getByRole('button', { name: /mostrar copiloto/i }))
    await pulsar(screen.getByRole('button', { name: /Iniciar Paso 3|Continuar el Paso 3/ }))
    expect(screen.queryByRole('textbox', { name: 'Mensaje para el Copiloto' })).not.toBeInTheDocument()
    expect(abiertos()).toEqual(['3.1'])
  })
})
