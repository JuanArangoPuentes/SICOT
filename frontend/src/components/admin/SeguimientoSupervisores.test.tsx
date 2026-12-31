import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/services/api/client'
import { descargarInformeDeSeguimiento } from '@/services/seguimientoService'
import SeguimientoSupervisores from './SeguimientoSupervisores'
import { estadoDocumentosFormales } from './filasDelAvance'
import type { ContratoSeguimiento, EtapaResponse, SeguimientoResponse } from '@/services/api/types'

vi.mock('@/services/seguimientoService', () => ({
  descargarInformeDeSeguimiento: vi.fn(),
  nombreDelInforme: () => 'avance-de-los-supervisores-2026-09-24.pdf',
}))

/**
 * El seguimiento es lo que el Administrador mira para saber cómo va cada
 * supervisor. Estas pruebas fijan lo que no puede dejar de decir: dónde va el
 * contrato, cómo van sus documentos y qué necesita atención.
 */

function etapas(completadasHasta: string, enCurso: string): EtapaResponse[] {
  const codigos: Record<number, string[]> = {
    1: ['1.1', '1.2', '1.3'],
    2: ['2.1', '2.2', '2.3', '2.4'],
    3: ['3.1', '3.2', '3.3', '3.4'],
    4: ['4.1', '4.2', '4.3'],
    5: ['5.1', '5.2', '5.3'],
    6: ['6.1', '6.2', '6.3', '6.4'],
  }
  const orden = Object.values(codigos).flat()
  const limite = orden.indexOf(completadasHasta)
  return Object.entries(codigos).map(([n, subs]) => {
    const subEtapas = subs.map((c, i) => ({
      id: Number(n) * 100 + i,
      codigo: c,
      nombre: `Subetapa ${c}`,
      descripcion: '',
      estado: (orden.indexOf(c) <= limite ? 'COMPLETADA' : c === enCurso ? 'EN_CURSO' : 'PENDIENTE') as
        | 'COMPLETADA'
        | 'EN_CURSO'
        | 'PENDIENTE',
      responsable: 'Supervisor',
    }))
    const hechas = subEtapas.filter((s) => s.estado === 'COMPLETADA').length
    return {
      id: Number(n),
      numero: Number(n),
      nombre: `Paso ${n}`,
      estado:
        hechas === subs.length
          ? 'COMPLETADA'
          : subEtapas.some((s) => s.estado !== 'PENDIENTE')
            ? 'EN_CURSO'
            : 'PENDIENTE',
      porcentaje: Math.round((hechas / subs.length) * 100),
      subEtapas,
    } as EtapaResponse
  })
}

function contrato(over: Partial<ContratoSeguimiento> = {}): ContratoSeguimiento {
  return {
    id: 10,
    numeroContrato: 'CO1.PCCNTR.9100001',
    objeto: 'Adquisición de herramienta',
    contratista: 'Ferretería Los Andes S.A.S.',
    estado: 'ACTIVO',
    valor: 120450000,
    fechaInicio: '2026-09-02',
    fechaFin: '2026-12-31',
    cronograma: {
      semaforo: 'ROJO',
      fraccionDePlazo: 0.2,
      fraccionDeAvance: 0.1,
      brecha: 0.1,
      etapaActual: 3,
      cierreEsperado: null,
      diasDeAtraso: 4,
      mensaje: 'Atrasado respecto al plazo',
    },
    subetapasCompletadas: 14,
    subetapasTotales: 21,
    etapaActual: 3,
    etapaActualNombre: 'INSPECCIÓN',
    subetapaEnCurso: {
      id: 1,
      codigo: '3.4',
      nombre: 'Firma del Informe de Supervisión',
      descripcion: '',
      estado: 'EN_CURSO',
      responsable: 'Supervisor',
    },
    etapas: etapas('3.3', '3.4'),
    documentos: [],
    alertasSinLeer: 2,
    ultimaActividad: {
      contratoId: 10,
      fecha: '2026-09-24T19:47:55Z',
      accion: 'SUBETAPA',
      descripcion: 'Subetapa 3.3 completada',
    },
    diasSinMovimiento: 12,
    entregasAcordadas: 2,
    proximaEntrega: { numero: 2, fecha: '2026-10-15', descripcion: 'Segundo lote' },
    queFalta: ['3.4 Firma del Informe de Supervisión'],
    ...over,
  }
}

function datos(c: ContratoSeguimiento, firma = true): SeguimientoResponse {
  return {
    supervisores: [
      {
        id: 7,
        nombre: 'Paola Mejía',
        email: 'paola@soy.sena.edu.co',
        activo: true,
        firmaVigente: firma,
        contratosFinalizados: 1,
        contratos: [c],
      },
    ],
    contratosSinSupervisor: [],
    resumen: {
      corte: '2026-09-24',
      frase: 'Al 24/09/2026: 1 contrato activo, 1 atrasado.',
      activos: 1,
      aTiempo: 0,
      enRiesgo: 0,
      atrasados: 1,
      sinDatos: 0,
      suspendidos: 0,
      borradores: 0,
      sinSupervisor: 0,
      supervisoresSinFirma: firma ? 0 : 1,
      pasosSinDocumento: 0,
    },
    ordenDeAtencion: [c.id],
    generadoEn: '2026-09-24T20:00:00Z',
  }
}

const BUSCADOR = 'Buscar supervisor, contrato o contratista'

/** Los números de contrato de la tabla, en el orden en que se ven. */
function enLaTabla(): string[] {
  const tabla = screen.queryByRole('table', { name: 'Avance de cada contrato' })
  return tabla
    ? within(tabla)
        .getAllByRole('button')
        .map((b) => b.textContent ?? '')
    : []
}

function pintar(d: SeguimientoResponse | null, error = '') {
  return render(<SeguimientoSupervisores datos={d} error={error} cargando={false} onActualizar={vi.fn()} />)
}

/** Cuatro contratos: atrasado, en riesgo, suspendido y uno sin supervisor. */
function variosContratos(): SeguimientoResponse {
  const base = contrato()
  const atrasado = contrato({ id: 1, numeroContrato: 'CO1.ATRASADO' })
  const enRiesgo = contrato({
    id: 2,
    numeroContrato: 'CO1.RIESGO',
    contratista: 'Muebles y Diseño S.A.S.',
    cronograma: { ...base.cronograma!, semaforo: 'AMARILLO' },
    diasSinMovimiento: 3,
  })
  const suspendido = contrato({
    id: 3,
    numeroContrato: 'CO1.SUSPENDIDO',
    estado: 'SUSPENDIDO',
    contratista: null,
    cronograma: { ...base.cronograma!, semaforo: 'SIN_DATOS', mensaje: 'El contrato está suspendido.' },
  })
  const huerfano = contrato({
    id: 4,
    numeroContrato: 'CO1.HUERFANO',
    diasSinMovimiento: null,
    ultimaActividad: null,
    queFalta: ['Asignarle un supervisor', '1.1 Revisar el expediente'],
  })
  const d = datos(atrasado)
  d.supervisores[0].contratos = [suspendido, atrasado]
  d.supervisores.push({
    id: 8,
    nombre: 'Andrés Ramírez',
    email: 'andres@soy.sena.edu.co',
    activo: true,
    firmaVigente: false,
    contratosFinalizados: 0,
    contratos: [enRiesgo],
  })
  d.contratosSinSupervisor = [huerfano]
  d.ordenDeAtencion = [4, 1, 2, 3]
  d.resumen = {
    ...d.resumen,
    frase: 'Al 24/09/2026: 3 contratos activos, 2 atrasados, 1 en riesgo. Además, 1 suspendido.',
    activos: 3,
    atrasados: 2,
    enRiesgo: 1,
    suspendidos: 1,
    sinSupervisor: 1,
    supervisoresSinFirma: 1,
  }
  return d
}

describe('estadoDocumentosFormales', () => {
  it('distingue un paso cerrado sin su documento de uno al que aún no se llega', () => {
    const estados = estadoDocumentosFormales(
      contrato({
        etapas: etapas('4.2', '4.3'),
        subetapaEnCurso: {
          id: 2,
          codigo: '4.3',
          nombre: 'Firma del Acta de Recibo a Satisfacción',
          descripcion: '',
          estado: 'EN_CURSO',
          responsable: 'Supervisor',
        },
      }),
    )
    const por = Object.fromEntries(estados.map((e) => [e.subStepId, e.estado.label]))
    // 3.4 quedó completada sin Informe de Supervisión en el expediente.
    expect(por['3.4']).toBe('Paso cerrado sin documento')
    expect(por['4.3']).toBe('Por generar')
    expect(por['6.3']).toBe('Aún no corresponde')
  })

  it('reconoce un documento firmado y uno pendiente de firma por su subetapa', () => {
    const c = contrato({
      etapas: etapas('4.2', '4.3'),
      documentos: [
        {
          id: 1,
          contratoId: 10,
          subetapaCodigo: '3.4',
          nombre: 'Informe',
          estado: 'APROBADO',
          generadoPorIa: true,
          firmado: true,
          fechaSubida: '2026-09-24T19:00:00Z',
          fechaFirma: '2026-09-24T19:01:00Z',
        },
        {
          id: 2,
          contratoId: 10,
          subetapaCodigo: '4.3',
          nombre: 'Acta de Recibo',
          estado: 'PENDIENTE',
          generadoPorIa: true,
          firmado: false,
          fechaSubida: '2026-09-24T19:30:00Z',
          fechaFirma: null,
        },
      ],
    })
    const por = Object.fromEntries(estadoDocumentosFormales(c).map((e) => [e.subStepId, e.estado.label]))
    expect(por['3.4']).toBe('Firmado')
    expect(por['4.3']).toBe('Pendiente de firma')
  })
})

describe('SeguimientoSupervisores', () => {
  it('muestra dónde va el contrato, su semáforo y su última actividad', () => {
    render(<SeguimientoSupervisores datos={datos(contrato())} error="" cargando={false} onActualizar={vi.fn()} />)

    const supervisor = within(screen.getByRole('region', { name: 'Supervisor Paola Mejía' }))
    const tarjeta = within(supervisor.getByRole('group', { name: 'Contrato CO1.PCCNTR.9100001' }))
    expect(tarjeta.getByText('Atrasado')).toBeInTheDocument()
    expect(tarjeta.getByText(/Paso 3 de 6 — INSPECCIÓN/)).toBeInTheDocument()
    expect(tarjeta.getByText(/3.4 Firma del Informe de Supervisión/)).toBeInTheDocument()
    expect(tarjeta.getByText(/Avance del proceso: 14 de 21 sub-pasos completados/)).toBeInTheDocument()
    expect(tarjeta.getByText('Sin movimiento hace 12 días')).toBeInTheDocument()
    expect(tarjeta.getByText(/Subetapa 3.3 completada/)).toBeInTheDocument()
    expect(tarjeta.getByText(/15\/10\/2026 — Segundo lote/)).toBeInTheDocument()
    expect(tarjeta.getByText(/2 alertas sin leer/)).toBeInTheDocument()
  })

  it('avisa cuando el supervisor no tiene firma y no podrá firmar', () => {
    render(
      <SeguimientoSupervisores datos={datos(contrato(), false)} error="" cargando={false} onActualizar={vi.fn()} />,
    )

    expect(screen.getByText('Sin firma electrónica')).toBeInTheDocument()
    expect(screen.getByText(/No podrá firmar los documentos/)).toBeInTheDocument()
  })

  it('abre el detalle con todas las subetapas del contrato', () => {
    render(<SeguimientoSupervisores datos={datos(contrato())} error="" cargando={false} onActualizar={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Ver detalle del contrato' }))

    expect(screen.getByText('Subetapa 6.4')).toBeInTheDocument()
    expect(screen.getByText('Todavía no hay documentos en el expediente.')).toBeInTheDocument()
  })

  it('filtra por número de contrato', () => {
    render(<SeguimientoSupervisores datos={datos(contrato())} error="" cargando={false} onActualizar={vi.fn()} />)

    fireEvent.change(screen.getByLabelText(BUSCADOR), { target: { value: 'no-existe' } })

    expect(screen.queryByText('Paola Mejía')).not.toBeInTheDocument()
    expect(screen.getByText(/Ningún contrato coincide/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Ver todos' }))

    expect(enLaTabla()).toEqual(['CO1.PCCNTR.9100001'])
  })

  it('dice que falló la consulta en vez de mostrar una lista vacía', () => {
    render(
      <SeguimientoSupervisores datos={null} error="No se pudo consultar" cargando={false} onActualizar={vi.fn()} />,
    )

    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo consultar')
  })
})

describe('el avance en diez segundos (adm04)', () => {
  it('empieza por la frase del servidor y una fila por contrato, en su orden de atención', () => {
    pintar(variosContratos())

    expect(
      screen.getByRole('heading', {
        name: 'Al 24/09/2026: 3 contratos activos, 2 atrasados, 1 en riesgo. Además, 1 suspendido.',
      }),
    ).toBeInTheDocument()
    expect(enLaTabla()).toEqual(['CO1.HUERFANO', 'CO1.ATRASADO', 'CO1.RIESGO', 'CO1.SUSPENDIDO'])
    const filas = screen.getAllByRole('row')
    expect(filas[1]).toHaveTextContent('Sin supervisor')
    expect(filas[1]).toHaveTextContent('Sin iniciar')
    expect(filas[1]).toHaveTextContent('Asignarle un supervisor y 1 más')
    expect(filas[2]).toHaveTextContent('Paola Mejía')
    expect(filas[2]).toHaveTextContent('67%')
    expect(filas[2]).toHaveTextContent('12 días')
  })

  it('pulsar una cifra deja solo esos contratos, en la tabla y en las tarjetas, y otra vez los devuelve', () => {
    pintar(variosContratos())
    const enRiesgo = screen.getByRole('button', { name: /En riesgo/ })

    fireEvent.click(enRiesgo)

    expect(enRiesgo).toHaveAttribute('aria-pressed', 'true')
    expect(enLaTabla()).toEqual(['CO1.RIESGO'])
    expect(screen.getAllByRole('group', { name: /^Contrato / })).toHaveLength(1)
    expect(screen.getByRole('status')).toHaveTextContent('Se muestran 1 de 4 contratos')

    fireEvent.click(enRiesgo)

    expect(enLaTabla()).toHaveLength(4)
  })

  it('los avisos por resolver también filtran', () => {
    pintar(variosContratos())

    fireEvent.click(screen.getByRole('button', { name: '1 contrato abierto sin supervisor' }))
    expect(enLaTabla()).toEqual(['CO1.HUERFANO'])

    fireEvent.click(screen.getByRole('button', { name: '1 supervisor con contratos y sin firma electrónica' }))
    expect(enLaTabla()).toEqual(['CO1.RIESGO'])
  })

  it('una cifra en cero no es un botón', () => {
    pintar(datos(contrato()))

    expect(screen.queryByRole('button', { name: /A tiempo/ })).not.toBeInTheDocument()
    expect(screen.getByText('A tiempo')).toBeInTheDocument()
  })

  it('encuentra por contratista, sin tildes, y no arrastra los demás contratos del supervisor', () => {
    const d = variosContratos()
    d.supervisores[0].contratos[0].contratista = 'Carpintería Álvarez'
    pintar(d)

    fireEvent.change(screen.getByLabelText(BUSCADOR), { target: { value: 'alvarez' } })

    expect(enLaTabla()).toEqual(['CO1.SUSPENDIDO'])
    expect(screen.getByRole('region', { name: 'Supervisor Paola Mejía' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Contrato CO1.ATRASADO' })).not.toBeInTheDocument()
  })

  it('si lo que coincide es el supervisor, salen todos sus contratos', () => {
    pintar(variosContratos())

    fireEvent.change(screen.getByLabelText(BUSCADOR), { target: { value: 'mejia' } })

    expect(enLaTabla()).toEqual(['CO1.ATRASADO', 'CO1.SUSPENDIDO'])
  })

  it('la fila lleva a la tarjeta del contrato y la tarjeta devuelve a la fila', () => {
    pintar(variosContratos())
    const fila = screen.getByRole('button', { name: 'CO1.RIESGO' })
    const tarjeta = screen.getByRole('group', { name: 'Contrato CO1.RIESGO' })

    fireEvent.click(fila)
    expect(tarjeta).toHaveFocus()

    fireEvent.click(within(tarjeta).getByRole('button', { name: 'Volver a la tabla' }))
    expect(fila).toHaveFocus()
  })

  it('un contrato suspendido no lleva semáforo: dice que está suspendido', () => {
    pintar(variosContratos())
    const tarjeta = within(screen.getByRole('group', { name: 'Contrato CO1.SUSPENDIDO' }))

    expect(tarjeta.queryByText('Sin datos de plazo')).not.toBeInTheDocument()
    expect(tarjeta.getByText('El contrato está suspendido.')).toBeInTheDocument()
  })

  it('distingue el contrato que nadie ha tocado y el que no tiene entregas acordadas', () => {
    pintar(
      datos(contrato({ ultimaActividad: null, diasSinMovimiento: null, proximaEntrega: null, entregasAcordadas: 0 })),
    )

    expect(screen.getByText('Nadie ha trabajado en este contrato todavía.')).toBeInTheDocument()
    expect(screen.getByText(/sin fechas de entrega acordadas/)).toBeInTheDocument()
  })

  it('sin contratos abiertos lo dice, y no ofrece un informe vacío', () => {
    const d = datos(contrato())
    d.supervisores[0].contratos = []
    d.ordenDeAtencion = []
    d.resumen = { ...d.resumen, frase: 'Al 24/09/2026: no hay contratos activos.', activos: 0, atrasados: 0 }
    pintar(d)

    expect(screen.getByText('No hay contratos abiertos')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Descargar informe/ })).not.toBeInTheDocument()
  })
})

describe('descargar el informe (adm01)', () => {
  // Con llaves: lo que un beforeEach devuelve, vitest lo llama al terminar.
  beforeEach(() => {
    vi.mocked(descargarInformeDeSeguimiento).mockReset()
  })

  it('lo pide una sola vez aunque se pulse dos', async () => {
    let terminar: (r: 'guardado') => void = () => {}
    vi.mocked(descargarInformeDeSeguimiento).mockReturnValue(new Promise((r) => (terminar = r)))
    pintar(datos(contrato()))

    fireEvent.click(screen.getByRole('button', { name: 'Descargar informe (PDF)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Preparando el informe…' }))
    terminar('guardado')

    expect(await screen.findByText(/quedó guardado donde usted eligió/)).toBeInTheDocument()
    expect(descargarInformeDeSeguimiento).toHaveBeenCalledTimes(1)
  })

  it('dice por qué falló y deja volver a intentarlo', async () => {
    vi.mocked(descargarInformeDeSeguimiento).mockRejectedValue(new ApiError(503, 'El servidor está ocupado.'))
    pintar(datos(contrato()))

    fireEvent.click(screen.getByRole('button', { name: 'Descargar informe (PDF)' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('El servidor está ocupado.')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Descargar informe (PDF)' })).toBeEnabled())
  })

  it('sin respuesta del servidor no manda a elegir otra carpeta', async () => {
    vi.mocked(descargarInformeDeSeguimiento).mockRejectedValue(new TypeError('Failed to fetch'))
    pintar(datos(contrato()))

    fireEvent.click(screen.getByRole('button', { name: 'Descargar informe (PDF)' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Compruebe la conexión')
  })
})

describe('hallazgos de la revisión del 24-09-2026', () => {
  it('el documento de la subetapa en la que va el supervisor está «Por generar» aunque siga PENDIENTE', () => {
    // 3.1 a 3.3 cerradas, 3.4 PENDIENTE: así queda con el panel real.
    const c = contrato({
      etapas: etapas('3.3', 'ninguna'),
      subetapaEnCurso: {
        id: 9,
        codigo: '3.4',
        nombre: 'Firma del Informe de Supervisión',
        descripcion: '',
        estado: 'PENDIENTE',
        responsable: 'Supervisor',
      },
    })
    const por = Object.fromEntries(estadoDocumentosFormales(c).map((e) => [e.subStepId, e.estado.label]))
    expect(por['3.4']).toBe('Por generar')
  })

  it('el buscador también encuentra los contratos sin supervisor', () => {
    const d = datos(contrato())
    d.contratosSinSupervisor = [
      contrato({ id: 55, numeroContrato: 'CO1.PCCNTR.HUERFANO' }),
      contrato({ id: 56, numeroContrato: 'CO1.PCCNTR.OTRO-SIN-SUPERVISOR' }),
    ]
    render(<SeguimientoSupervisores datos={d} error="" cargando={false} onActualizar={vi.fn()} />)

    fireEvent.change(screen.getByLabelText(BUSCADOR), { target: { value: 'huerfano' } })

    expect(enLaTabla()).toEqual(['CO1.PCCNTR.HUERFANO'])
    // Antes del arreglo la lista sin supervisor no se filtraba y, a la vez,
    // decía que nada coincidía aunque había un resultado.
    expect(screen.queryByText('CO1.PCCNTR.OTRO-SIN-SUPERVISOR')).not.toBeInTheDocument()
    expect(screen.queryByText(/Ningún contrato coincide/)).not.toBeInTheDocument()
    expect(screen.queryByText('Paola Mejía')).not.toBeInTheDocument()
  })
})
