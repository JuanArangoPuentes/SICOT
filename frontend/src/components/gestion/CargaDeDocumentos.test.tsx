import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { contrato } from '@/test/dobles'
import { ApiError } from '@/services/api/client'
import type { ContratoResponse, DocumentoLeido, ExtraccionContratoResponse } from '@/services/api/types'
import { actualizarContrato, crearContrato } from '@/services/contratoService'
import { extraerDatosContrato, getDatosDelSecop, getFormatos, subirDocumento } from '@/services/documentoService'
import CargaDeDocumentos from './CargaDeDocumentos'

/**
 * La carga de documentos de Gestión, para registrar un contrato y para
 * completar uno que ya existe.
 *
 * Lo que se fija aquí es que SICOT diga qué documento recibió, que no dé por
 * bueno lo que no sirve, y que ningún dato del contrato cambie sin que la
 * persona lo haya aceptado.
 */

vi.mock('@/services/contratoService', () => ({ crearContrato: vi.fn(), actualizarContrato: vi.fn() }))
vi.mock('@/services/documentoService', () => ({
  extraerDatosContrato: vi.fn(),
  getDatosDelSecop: vi.fn(),
  getFormatos: vi.fn(),
  subirDocumento: vi.fn(),
}))

const NUMERO = 'CO1.PCCNTR.7986334'

const leido = (parcial: Partial<DocumentoLeido> = {}): DocumentoLeido => ({
  nombre: 'acta.pdf',
  tipo: 'ACTA_INICIO',
  codigo: 'GCCON-F-018',
  version: '06',
  leido: true,
  motivo: null,
  aportaDatos: true,
  ...parcial,
})

const lectura = (parcial: Partial<ExtraccionContratoResponse> = {}): ExtraccionContratoResponse => ({
  idContrato: NUMERO,
  objeto: 'Suministro de herramienta',
  proveedor: 'Ferretería Los Andes S.A.S.',
  nit: '901234567-8',
  representanteLegal: 'Marta Ospina Gómez',
  valor: '45900300',
  vigenciaInicio: '2026-10-14',
  vigenciaFin: '2026-12-15',
  lugarEjecucion: 'Itagüí',
  registroPresupuestal: '123726',
  fechaRegistroPresupuestal: '2026-10-01',
  tipoContrato: 'Compraventa',
  plazo: 'Dos (02) meses',
  completadoDesdeSecop: [],
  documentos: [leido()],
  diferenciasConSecop: [],
  consultaSecop: 'CONSULTADO',
  ...parcial,
})

const VACIA = Object.fromEntries(
  [
    'idContrato',
    'objeto',
    'proveedor',
    'nit',
    'representanteLegal',
    'valor',
    'vigenciaInicio',
    'vigenciaFin',
    'lugarEjecucion',
    'registroPresupuestal',
    'fechaRegistroPresupuestal',
    'tipoContrato',
    'plazo',
  ].map((c) => [c, null]),
) as unknown as ExtraccionContratoResponse

function montar(props: Partial<Parameters<typeof CargaDeDocumentos>[0]> = {}) {
  const manejadores = {
    onCerrar: vi.fn(),
    onCreado: vi.fn().mockResolvedValue(undefined),
    onCompletado: vi.fn().mockResolvedValue(undefined),
    onAsignar: vi.fn(),
  }
  render(<CargaDeDocumentos contratos={[]} supervisores={[]} supervisoresConsultados {...manejadores} {...props} />)
  return manejadores
}

const pdf = (nombre: string) => new File(['%PDF'], nombre, { type: 'application/pdf' })
const elegir = (...nombres: string[]) =>
  fireEvent.change(screen.getByLabelText('Documentos del contrato'), { target: { files: nombres.map(pdf) } })
const oprimir = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  vi.mocked(getFormatos)
    .mockReset()
    .mockResolvedValue([{ id: 18, codigo: 'GCCON-F-018' }])
  vi.mocked(subirDocumento)
    .mockReset()
    .mockResolvedValue(undefined as never)
  vi.mocked(crearContrato)
    .mockReset()
    .mockResolvedValue(contrato({ numeroContrato: NUMERO }))
  vi.mocked(actualizarContrato)
    .mockReset()
    .mockResolvedValue(contrato({ numeroContrato: NUMERO }))
  vi.mocked(extraerDatosContrato).mockReset().mockResolvedValue(lectura())
  vi.mocked(getDatosDelSecop).mockReset()
})

describe('qué documento se cargó', () => {
  it('reconoce el acta y la guarda con su nombre y su formato', async () => {
    montar()
    elegir('scan_0041.pdf')

    expect(await screen.findByText('Acta de Inicio (GCCON-F-018 V.06)')).toBeInTheDocument()
    oprimir('Revisar los datos')
    oprimir('Crear el contrato')

    await waitFor(() =>
      expect(subirDocumento).toHaveBeenCalledWith(1, expect.any(File), {
        nombre: 'Acta de Inicio (cargada por Gestión)',
        formatoId: 18,
      }),
    )
    // La fecha del registro presupuestal también viaja: el alta no la pedía.
    expect(vi.mocked(crearContrato).mock.calls[0][0]).toMatchObject({
      numeroRegistroPresupuestal: '123726',
      fechaRegistroPresupuestal: '2026-10-01',
    })
  })

  it('con una factura no da el visto bueno y ofrece elegir otro archivo', async () => {
    vi.mocked(extraerDatosContrato).mockResolvedValue({
      ...VACIA,
      documentos: [leido({ tipo: 'FACTURA', codigo: null, version: null, aportaDatos: false })],
    })
    montar()
    elegir('factura.pdf')

    expect(await screen.findByText(/Parece una factura electrónica\. No sirve para registrar/)).toBeInTheDocument()
    expect(screen.queryByText('✓')).not.toBeInTheDocument()
    oprimir('Elegir otro archivo')
    expect(screen.getByText('Elija los documentos o arrástrelos aquí')).toBeInTheDocument()
  })

  it('del acta escaneada dice por qué no se leyó y qué escribir, y se guarda como acta si Gestión lo indica', async () => {
    vi.mocked(extraerDatosContrato).mockResolvedValue({
      ...VACIA,
      documentos: [
        leido({
          tipo: 'NO_RECONOCIDO',
          codigo: null,
          leido: false,
          aportaDatos: false,
          motivo: 'es una imagen escaneada',
        }),
      ],
    })
    montar()
    elegir('acta firmada.pdf')

    expect(await screen.findByText(/No pudimos leerlo porque es una imagen escaneada/)).toBeInTheDocument()
    expect(screen.getByText(/número del contrato, objeto, valor/)).toBeInTheDocument()
    oprimir('Escribir los datos a mano')
    fireEvent.change(screen.getByLabelText('¿Qué documento es acta firmada.pdf?'), {
      target: { value: 'ACTA_INICIO' },
    })
    fireEvent.change(screen.getByLabelText('Número de contrato'), { target: { value: NUMERO } })
    fireEvent.change(screen.getByLabelText('Objeto'), { target: { value: 'Suministro' } })
    fireEvent.change(screen.getByLabelText('Valor'), { target: { value: '45.900.300' } })
    oprimir('Crear el contrato')

    await waitFor(() =>
      expect(subirDocumento).toHaveBeenCalledWith(
        1,
        expect.any(File),
        expect.objectContaining({ nombre: 'Acta de Inicio (cargada por Gestión)' }),
      ),
    )
  })

  it('si el servidor rechaza los archivos dice por qué y deja elegir otros', async () => {
    vi.mocked(extraerDatosContrato).mockRejectedValue(new ApiError(400, 'Los archivos son de dos contratos distintos.'))
    montar()
    elegir('a.pdf', 'b.pdf')

    expect(await screen.findByRole('alert')).toHaveTextContent('Los archivos son de dos contratos distintos.')
    expect(screen.getByText('Elija los documentos o arrástrelos aquí')).toBeInTheDocument()
  })
})

describe('elegir y esperar', () => {
  it('se pueden soltar los archivos sobre la zona', async () => {
    montar()
    fireEvent.drop(screen.getByRole('button', { name: /arrástrelos aquí/ }), {
      dataTransfer: { files: [pdf('acta.pdf')] },
    })
    await waitFor(() => expect(extraerDatosContrato).toHaveBeenCalledTimes(1))
  })

  it('un archivo que no es PDF ni Word se rechaza sin enviarlo, y dice cuál', () => {
    montar()
    elegir('foto.jpg')
    expect(screen.getByRole('alert')).toHaveTextContent('«foto.jpg» no se puede leer aquí')
    expect(extraerDatosContrato).not.toHaveBeenCalled()
  })

  it('cancelar la espera vuelve a elegir, y la respuesta que llega tarde no cuenta', async () => {
    let responder!: (r: ExtraccionContratoResponse) => void
    vi.mocked(extraerDatosContrato).mockReturnValue(new Promise((r) => (responder = r)))
    montar()
    elegir('acta.pdf')
    expect(await screen.findByText(/Analizando 1 documento/)).toBeInTheDocument()
    oprimir('Cancelar')
    await act(async () => responder(lectura()))

    expect(screen.getByText('Elija los documentos o arrástrelos aquí')).toBeInTheDocument()
    expect(screen.queryByText('Revisar los datos')).not.toBeInTheDocument()
  })
})

describe('revisar los datos antes de crear', () => {
  it('cada campo dice si se leyó, si es del SECOP II o si no venía', async () => {
    vi.mocked(extraerDatosContrato).mockResolvedValue(
      lectura({ plazo: null, completadoDesdeSecop: ['proveedor'], correoContratista: null }),
    )
    montar()
    elegir('acta.pdf')
    fireEvent.click(await screen.findByText('Revisar los datos'))

    expect(screen.getByLabelText('Objeto')).toHaveAccessibleDescription('leído del acta')
    expect(screen.getByLabelText('Contratista')).toHaveAccessibleDescription('del SECOP II')
    expect(screen.getByLabelText('Plazo de ejecución')).toHaveAccessibleDescription('no venía en los documentos')
    fireEvent.change(screen.getByLabelText('Objeto'), { target: { value: 'Otro objeto' } })
    expect(screen.getByLabelText('Objeto')).toHaveAccessibleDescription('cambiado por usted')
  })

  it('dice de una vez todos los obligatorios que faltan y lleva al primero', async () => {
    montar()
    oprimir('Escribir los datos a mano')
    oprimir('Crear el contrato')

    expect(screen.getAllByRole('alert')).toHaveLength(3)
    expect(screen.getByLabelText('Número de contrato')).toHaveFocus()
    expect(crearContrato).not.toHaveBeenCalled()
  })

  it('si el valor del acta no es el del SECOP II muestra los dos y deja elegir', async () => {
    vi.mocked(extraerDatosContrato).mockResolvedValue(
      lectura({ diferenciasConSecop: [{ campo: 'valor', documento: '45900300', secop: '49500300' }] }),
    )
    montar()
    elegir('acta.pdf')
    fireEvent.click(await screen.findByText('Revisar los datos'))

    // Nadie cambia el valor leído hasta que la persona lo pide.
    expect(screen.getByLabelText('Valor')).toHaveValue('45900300')
    oprimir('Usar el del SECOP II')
    expect(screen.getByLabelText('Valor')).toHaveValue('49500300')
    oprimir('Volver al anterior')
    expect(screen.getByLabelText('Valor')).toHaveValue('45900300')
  })

  it('quitar un archivo de la lista evita que se guarde', async () => {
    vi.mocked(extraerDatosContrato).mockResolvedValue(
      lectura({ documentos: [leido(), leido({ nombre: 'factura.pdf', tipo: 'FACTURA', aportaDatos: false })] }),
    )
    montar()
    elegir('acta.pdf', 'factura.pdf')
    fireEvent.click(await screen.findByText('Revisar los datos'))
    oprimir('Quitar factura.pdf')
    oprimir('Crear el contrato')

    await waitFor(() => expect(subirDocumento).toHaveBeenCalledTimes(1))
    expect(vi.mocked(subirDocumento).mock.calls[0][1].name).toBe('acta.pdf')
  })

  it('empezar de nuevo pide confirmación solo si ya se escribió algo', async () => {
    montar()
    elegir('acta.pdf')
    fireEvent.click(await screen.findByText('Revisar los datos'))
    fireEvent.change(screen.getByLabelText('Objeto'), { target: { value: 'Corregido a mano' } })
    oprimir('Empezar de nuevo con otros archivos')
    oprimir('Seguir con este')
    expect(screen.getByLabelText('Objeto')).toHaveValue('Corregido a mano')
  })
})

describe('traer los datos del SECOP con el número', () => {
  const abrirAMano = () => {
    montar()
    oprimir('Escribir los datos a mano')
  }

  it('llena solo lo vacío y dice qué llenó y qué no publica', async () => {
    vi.mocked(getDatosDelSecop).mockResolvedValue({
      ...VACIA,
      idContrato: NUMERO,
      objeto: 'Objeto publicado',
      proveedor: 'Ferretería Los Andes S.A.S.',
      valor: '45900300',
      consultaSecop: 'CONSULTADO',
    })
    abrirAMano()
    fireEvent.change(screen.getByLabelText('Número de contrato'), { target: { value: NUMERO } })
    fireEvent.change(screen.getByLabelText('Objeto'), { target: { value: 'Lo que escribí' } })
    oprimir('Traer los datos del SECOP')

    expect(await screen.findByText(/Del SECOP II se llenó: contratista y valor/)).toHaveTextContent(
      /no publica: fecha de inicio, número del registro presupuestal/,
    )
    expect(getDatosDelSecop).toHaveBeenCalledWith(NUMERO)
    expect(screen.getByLabelText('Objeto')).toHaveValue('Lo que escribí')
    expect(screen.getByLabelText('Valor')).toHaveValue('45900300')
    expect(screen.getByLabelText('Contratista')).toHaveAccessibleDescription('del SECOP II')
  })

  it('sin número lo pide; si no está publicado o no hay conexión, lo dice', async () => {
    abrirAMano()
    oprimir('Traer los datos del SECOP')
    expect(screen.getByText(/Escriba primero el número/)).toBeInTheDocument()
    expect(getDatosDelSecop).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Número de contrato'), { target: { value: NUMERO } })
    vi.mocked(getDatosDelSecop).mockResolvedValueOnce({ ...VACIA, consultaSecop: 'NO_PUBLICADO' })
    oprimir('Traer los datos del SECOP')
    expect(await screen.findByText(/todavía no publica ese contrato/)).toBeInTheDocument()

    vi.mocked(getDatosDelSecop).mockResolvedValueOnce({ ...VACIA, consultaSecop: 'SIN_CONEXION' })
    oprimir('Traer los datos del SECOP')
    expect(await screen.findByText(/No hubo conexión con el SECOP II/)).toBeInTheDocument()
  })
})

describe('completar un contrato que ya existe', () => {
  // Registrado con la designación: sin nada de lo que solo trae el acta.
  const registrado = (parcial: Partial<ContratoResponse> = {}) =>
    contrato({
      id: 7,
      numeroContrato: NUMERO,
      objeto: 'Suministro de herramienta',
      valor: 40_000_000,
      contratista: 'FERRETERIA LOS ANDES SAS',
      contratistaNit: '901234567',
      representanteLegal: 'Marta Ospina Gómez',
      tipoContrato: 'Compraventa',
      lugarEjecucion: 'Itagüí',
      fechaInicio: undefined,
      fechaFin: '2026-12-15',
      plazo: undefined,
      numeroRegistroPresupuestal: null,
      fechaRegistroPresupuestal: null,
      fechaAprobacionGarantias: null,
      ...parcial,
    })

  it('propone lo que faltaba, deja como está lo distinto y guarda el acta', async () => {
    const { onCompletado } = montar({ contrato: registrado() })
    elegir('acta.pdf')

    expect(await screen.findByRole('checkbox', { name: /Fecha de inicio: 14\/10\/2026.*leído del acta/ })).toBeChecked()
    // Lo distinto se enseña lado a lado y no cambia solo.
    const valor = screen.getByRole('group', { name: 'Valor' })
    expect(within(valor).getByRole('radio', { name: /Hoy:.*40\.000\.000/ })).toBeChecked()
    expect(within(valor).getByRole('radio', { name: /El acta dice:.*45\.900\.300/ })).not.toBeChecked()
    // «S.A.S.» y «SAS», o el NIT sin dígito de verificación, no son diferencias.
    expect(screen.queryByRole('group', { name: 'Contratista' })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'NIT del contratista' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('checkbox', { name: /Plazo/ }))
    oprimir('Guardar en el contrato')

    await waitFor(() => expect(actualizarContrato).toHaveBeenCalledTimes(1))
    const [id, cuerpo] = vi.mocked(actualizarContrato).mock.calls[0]
    expect(id).toBe(7)
    expect(cuerpo).toMatchObject({
      valor: 40_000_000,
      fechaInicio: '2026-10-14',
      numeroRegistroPresupuestal: '123726',
      fechaRegistroPresupuestal: '2026-10-01',
      plazo: null,
      contratista: 'FERRETERIA LOS ANDES SAS',
    })
    expect(await screen.findByText('Contrato actualizado.')).toBeInTheDocument()
    expect(subirDocumento).toHaveBeenCalledWith(
      7,
      expect.any(File),
      expect.objectContaining({ nombre: 'Acta de Inicio (cargada por Gestión)' }),
    )
    expect(onCompletado).toHaveBeenCalled()
  })

  it('el valor cambia solo si se elige el del acta', async () => {
    montar({ contrato: registrado() })
    elegir('acta.pdf')
    fireEvent.click(await screen.findByRole('radio', { name: /El acta dice:.*45\.900\.300/ }))
    oprimir('Guardar en el contrato')
    await waitFor(() => expect(vi.mocked(actualizarContrato).mock.calls[0][1].valor).toBe(45_900_300))
  })

  it('un documento de otro contrato se dice y no se guarda', async () => {
    vi.mocked(extraerDatosContrato).mockResolvedValue(lectura({ idContrato: 'CO1.PCCNTR.10057820' }))
    montar({ contrato: registrado() })
    elegir('acta.pdf')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      `Estos documentos son del contrato CO1.PCCNTR.10057820, no del ${NUMERO}. No se guardó nada.`,
    )
    expect(screen.queryByRole('button', { name: /Guardar/ })).not.toBeInTheDocument()
    expect(subirDocumento).not.toHaveBeenCalled()
  })

  it('lo que no se pudo leer se guarda igual, sin tocar los datos del contrato', async () => {
    vi.mocked(extraerDatosContrato).mockResolvedValue({
      ...VACIA,
      documentos: [
        leido({ leido: false, tipo: 'NO_RECONOCIDO', aportaDatos: false, motivo: 'es una imagen escaneada' }),
      ],
    })
    montar({ contrato: registrado() })
    elegir('acta.pdf')

    expect(await screen.findByText(/no encontró el número del contrato/)).toBeInTheDocument()
    oprimir('Guardar solo los archivos')
    expect(await screen.findByText('Documentos guardados.')).toBeInTheDocument()
    expect(actualizarContrato).not.toHaveBeenCalled()
    expect(subirDocumento).toHaveBeenCalledTimes(1)
  })

  it('si un archivo no entra lo nombra y reintenta solo ese', async () => {
    vi.mocked(subirDocumento)
      .mockResolvedValueOnce(undefined as never)
      .mockRejectedValueOnce(new Error('red'))
    vi.mocked(extraerDatosContrato).mockResolvedValue(
      lectura({ documentos: [leido(), leido({ nombre: 'b.pdf', tipo: 'POLIZA', aportaDatos: false })] }),
    )
    montar({ contrato: registrado() })
    elegir('acta.pdf', 'poliza.pdf')
    fireEvent.click(await screen.findByText('Guardar en el contrato'))

    expect(
      await screen.findByText(/Se adjuntaron 1 de 2 documentos.*no se pudo cargar: poliza\.pdf/),
    ).toBeInTheDocument()
    oprimir('Reintentar')
    expect(await screen.findByText('2 documentos adjuntos al contrato.')).toBeInTheDocument()
    expect(subirDocumento).toHaveBeenCalledTimes(3)
    expect(vi.mocked(subirDocumento).mock.calls[2][1].name).toBe('poliza.pdf')
  })

  it('al cargar una ficha nueva de un contrato que ya está, ofrece completarlo en vez de repetirlo', async () => {
    montar({ contratos: [registrado()] })
    elegir('acta.pdf')

    expect(await screen.findByText(/ya está en SICOT/)).toBeInTheDocument()
    oprimir('Sí, agregarlos a ese contrato')
    oprimir('Guardar en el contrato')
    await waitFor(() => expect(actualizarContrato).toHaveBeenCalledWith(7, expect.anything()))
    expect(crearContrato).not.toHaveBeenCalled()
  })

  it('si ese contrato está cerrado lo dice y no ofrece agregarle nada', async () => {
    montar({ contratos: [registrado({ estado: 'FINALIZADO' })] })
    elegir('acta.pdf')
    expect(await screen.findByText(/está cerrado: no admite documentos nuevos/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /agregarlos a ese contrato/ })).not.toBeInTheDocument()
  })
})
