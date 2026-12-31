import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SupervisorPanel from './SupervisorPanel'
import { PrefsProvider } from '@/prefs'
import { contrato, documento, sesionSupervisor } from '@/test/dobles'
import type { Step, SubStep } from '@/types/domain'
import { ApiError } from '@/services/api/client'
import type { DocumentoGeneradoResponse, PlantillaDocumento } from '@/services/api/types'

/**
 * Pruebas de la pantalla que ve un supervisor todos los días.
 *
 * Lo que se comprueba aquí no es que "renderice sin romperse", sino la regla
 * más importante de este panel: <b>no puede afirmar nada que no sepa</b>. Un
 * supervisor que lee "no tiene contrato asignado" cierra la pantalla y se va;
 * si eso se muestra cuando en realidad falló la consulta, el sistema le mintió
 * sobre su trabajo pendiente. Los tres estados —cargando, error, vacío— tienen
 * que ser distinguibles.
 */

// El panel llama al backend en sus efectos. Se interceptan los servicios para
// que la prueba controle el escenario y no dependa de que haya un servidor.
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
    // Se simula aunque ninguna prueba lo compruebe: el panel lo dispara al abrir
    // el contrato y, sin simular, la prueba saldría a la red de verdad a un
    // backend que aquí no existe.
    precalentarCopiloto: vi.fn(),
    preguntarCopiloto,
    // La respuesta en vivo, como la daría un servidor sin ella: la misma
    // pregunta de siempre. Función simple y no vi.fn(): así la conserva el
    // restoreAllMocks de setup.ts.
    preguntarCopilotoEnVivo: (contratoId: number, pregunta: string, historial?: unknown, opciones?: unknown) =>
      preguntarCopiloto(contratoId, pregunta, historial, opciones),
    verificarIntegridad: vi.fn(),
    descargarDocumento: vi.fn(),
    verBorrador: vi.fn(),
    getPlantillasDocumento: vi.fn(),
    getDatosRecordados: vi.fn(),
    descargarBorradorEnWord: vi.fn(),
  }
})
// El formulario de un documento pregunta al SECOP II por la póliza y la firma.
vi.mock('@/services/contratoService', async (original) => ({
  ...(await original<typeof import('@/services/contratoService')>()),
  verificarEnSecop: vi.fn(() => new Promise(() => {})),
}))
// El sondeo de novedades (ADR-016) pregunta al abrir el contrato y cada pocos
// segundos. Sin simularlo, la petición sale a un backend que aquí no existe y
// ensucia la salida; se deja colgada porque estas pruebas no miden la
// propagación entre equipos.
vi.mock('@/services/novedadesService', () => ({
  getNovedades: vi.fn(() => new Promise(() => {})),
}))
vi.mock('@/services/firmaService', () => ({
  getMiFirma: vi.fn(),
}))

/**
 * Monta el panel y espera a que sus efectos terminen.
 *
 * El `await act` del final no es decorativo: el panel pide etapas, alertas,
 * documentos y firma en sus efectos, y esas promesas simuladas se resuelven
 * DESPUÉS de que `render` haya vuelto. Sin esperar aquí, cada prueba dejaba
 * actualizaciones de estado cayendo fuera de act(...) y React lo avisaba por
 * consola en cada ejecución. Un aviso que sale siempre enseña a no
 * leer la salida de las pruebas, y entonces el aviso que sí importa tampoco se
 * lee. Además, esperar aquí es lo correcto: las aserciones miran el panel ya
 * asentado, no a medio cargar.
 */
async function montar(props: Partial<React.ComponentProps<typeof SupervisorPanel>> = {}) {
  const resultado = render(
    <PrefsProvider>
      <SupervisorPanel
        vista="bandeja"
        onCambiarVista={vi.fn()}
        steps={[]}
        setSteps={vi.fn()}
        usuario={sesionSupervisor()}
        contrato={null}
        cargandoContrato={false}
        errorContrato={false}
        onLogout={vi.fn()}
        onOpenSettings={vi.fn()}
        onStartTour={vi.fn()}
        registros={[]}
        onRefreshRegistros={vi.fn().mockResolvedValue(undefined)}
        {...props}
      />
    </PrefsProvider>,
  )
  await act(async () => {})
  return resultado
}

describe('SupervisorPanel', () => {
  // Los valores de retorno se restablecen en CADA prueba, no una sola vez al
  // definir el mock: `setup.ts` llama a `vi.restoreAllMocks()` en su `afterEach`
  // global, que limpia las implementaciones. Sin esto, solo la primera prueba
  // del archivo encuentra los servicios simulados y el resto recibe `undefined`
  // — un fallo que parece del componente y en realidad es del andamiaje.
  beforeEach(async () => {
    // El historial de llamadas también: sin esto, «firmar no se llamó» veía
    // las firmas de la prueba anterior.
    vi.clearAllMocks()
    localStorage.clear()
    vi.mocked((await import('@/services/etapaService')).getEtapasContrato).mockResolvedValue([])
    vi.mocked((await import('@/services/alertaService')).getAlertasContrato).mockResolvedValue([])
    vi.mocked((await import('@/services/documentoService')).getDocumentosContrato).mockResolvedValue([])
    vi.mocked((await import('@/services/documentoService')).getDatosRecordados).mockResolvedValue({
      datos: {},
      tablas: {},
    })
    vi.mocked((await import('@/services/contratoService')).verificarEnSecop).mockReturnValue(new Promise(() => {}))
    vi.mocked((await import('@/services/firmaService')).getMiFirma).mockResolvedValue({
      tieneFirmaActiva: true,
      firmaId: 'FIRMA-TEST',
    })
  })

  it('mientras consulta el contrato NO afirma que no hay ninguno', async () => {
    await montar({ cargandoContrato: true })

    expect(screen.getByText(/consultando su contrato/i)).toBeInTheDocument()
    expect(screen.queryByText(/no tiene un contrato asignado/i)).not.toBeInTheDocument()
  })

  /**
   * El error más grave posible de esta pantalla: decirle a alguien que no tiene
   * trabajo pendiente cuando lo que ocurrió es que el backend no respondió.
   */
  it('si la consulta falla lo dice, en vez de fingir que no hay contrato', async () => {
    await montar({ errorContrato: true })

    expect(screen.getByText(/no se pudo cargar su contrato/i)).toBeInTheDocument()
    expect(screen.queryByText(/no tiene un contrato asignado/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /reintentar/i })).toBeInTheDocument()
  })

  it('sin contrato y sin error sí muestra el estado vacío', async () => {
    await montar()

    // Por rol y no por texto suelto: el mensaje aparece como encabezado y
    // repetido en el cuerpo, y consultar por texto encontraría los dos.
    expect(screen.getByRole('heading', { name: /no tiene un contrato asignado/i })).toBeInTheDocument()
  })

  it('con un contrato asignado muestra su número', async () => {
    await montar({ contrato: contrato() })

    expect(await screen.findAllByText(/CTMA-2026-0184/)).not.toHaveLength(0)
  })

  /**
   * Las secciones del menú se muestran siempre, incluso sin contrato: si al no
   * haberlo el menú se redujera a una entrada, parecería que el sistema perdió
   * funcionalidad. Quedan inactivas, no ocultas.
   */
  it('mantiene visibles todas las secciones aunque no haya contrato', async () => {
    await montar()

    for (const seccion of [/contrato/i, /alertas/i, /documentos/i, /registros/i]) {
      expect(screen.getAllByText(seccion).length).toBeGreaterThan(0)
    }
  })

  // ──────────────────────────────────────────────────────────────────────────
  // Barras y porcentajes
  //
  // El jefe del área pidió el panel más simple pero conservando «las barras y
  // el porcentaje de los procesos». Lo que se simplificó fue la repetición: el
  // mismo porcentaje llegaba a salir tres veces en la misma pantalla con tres
  // formas distintas. Estas pruebas fijan que el dato siga estando y que siga
  // saliendo UNA vez.
  // ──────────────────────────────────────────────────────────────────────────

  /** Etapas del GCCON-P-010 con avance real: 1 y 2 cerradas, la 3 a medias. */
  function etapasConAvance(): Step[] {
    const sub = (id: string, completed: boolean): SubStep => ({
      id,
      label: `Sub-paso ${id}`,
      responsible: 'Área requirente',
      document: 'Ficha',
      completed,
    })
    return [
      {
        id: 1,
        title: 'INICIO — Estudios y Suscripción',
        status: 'completed',
        subSteps: [sub('1.1', true), sub('1.2', true)],
      },
      {
        id: 2,
        title: 'INICIO — Acta de Inicio (GCCON-F-018)',
        status: 'completed',
        subSteps: [sub('2.1', true), sub('2.2', true)],
      },
      {
        id: 3,
        title: 'INSPECCIÓN — Monitoreo y Ejecución',
        status: 'active',
        subSteps: [sub('3.1', true), sub('3.2', false)],
      },
      {
        id: 4,
        title: 'CIERRE — Informe Final y Archivo',
        status: 'pending',
        subSteps: [sub('4.1', false), sub('4.2', false)],
      },
    ]
  }

  // El supervisor real lleva varios lotes a la vez. Antes el panel mostraba
  // solo el primer contrato ACTIVO y los demás quedaban inaccesibles.
  it('con más de un contrato ofrece elegir cuál supervisar', async () => {
    const lote4 = contrato({ id: 54, numeroContrato: 'CO1.PCCNTR.10057820' })
    const lote8 = contrato({ id: 60, numeroContrato: 'CO1.PCCNTR.10057899' })
    const onSeleccionarContrato = vi.fn()
    await montar({ contrato: lote4, contratos: [lote4, lote8], onSeleccionarContrato })

    const selector = screen.getByRole('combobox', { name: 'Contrato en supervisión' })
    expect(selector).toHaveValue('54')
    fireEvent.change(selector, { target: { value: '60' } })
    expect(onSeleccionarContrato).toHaveBeenCalledWith(60)
  })

  it('con un solo contrato no muestra el selector', async () => {
    const lote4 = contrato({ id: 54 })
    await montar({ contrato: lote4, contratos: [lote4], onSeleccionarContrato: vi.fn() })
    expect(screen.queryByRole('combobox', { name: 'Contrato en supervisión' })).toBeNull()
  })

  it('la bandeja muestra la barra de avance con el porcentaje real', async () => {
    // 5 de 8 sub-pasos cerrados = 63 %.
    await montar({ contrato: contrato(), steps: etapasConAvance() })

    const barra = await screen.findByRole('progressbar', { name: /avance del contrato/i })
    expect(barra).toHaveAttribute('aria-valuenow', '63')
    expect(screen.getByText(/5 de 8 sub-pasos cerrados/i)).toBeInTheDocument()
  })

  /**
   * El GCCON-P-010 llama «INICIO» a sus dos primeros pasos. La barra se
   * quedaba con lo anterior al guion largo, así que pintaba dos segmentos
   * seguidos rotulados igual. En una barra cuyo único trabajo es responder
   * «¿en cuál voy?», dos rótulos idénticos son el peor fallo posible.
   */
  it('en la barra, ningún segmento queda rotulado igual que otro', async () => {
    await montar({ vista: 'contrato', contrato: contrato(), steps: etapasConAvance() })
    await screen.findByText(/recorrido del contrato/i)

    // Los segmentos de la barra son los únicos botones cuyo título termina en
    // "% completado". Se consultan por ahí para no confundirlos con el resto de
    // la pantalla, donde el nombre completo de la etapa aparece otras veces.
    const segmentos = screen.getAllByRole('button').filter((b) => /% completado$/.test(b.getAttribute('title') ?? ''))

    expect(segmentos).toHaveLength(4)
    const rotulos = segmentos.map((b) =>
      b.textContent
        ?.replace(/[✓\d%]/g, '')
        .trim()
        .toLowerCase(),
    )
    expect(new Set(rotulos).size).toBe(rotulos.length)
    // Y en concreto: las dos etapas que el GCCON-P-010 llama "INICIO".
    expect(rotulos[0]).toContain('estudios')
    expect(rotulos[1]).toContain('acta de inicio')
  })

  /**
   * «Avance global» salía dos veces seguidas con el mismo número: en la
   * cabecera de la barra y otra vez como tarjeta justo debajo. Ver dos veces
   * la misma cifra no la refuerza — hace dudar de si son dos cifras distintas.
   */
  it('el avance global aparece una sola vez en la vista de contrato', async () => {
    await montar({ vista: 'contrato', contrato: contrato(), steps: etapasConAvance() })

    await screen.findByText(/recorrido del contrato/i)
    expect(screen.getAllByText(/avance global/i)).toHaveLength(1)
  })

  /**
   * Simplificar no puede significar perder el dato. Las tres tarjetas que
   * quedan dicen cada una algo que la barra de arriba no dice.
   */
  it('conserva los indicadores que no duplican la barra', async () => {
    await montar({ vista: 'contrato', contrato: contrato(), steps: etapasConAvance() })

    await screen.findByText(/recorrido del contrato/i)

    // getAllBy y no getBy: "Vigencia" también es el nombre de un campo de la
    // ficha del contrato, más abajo en la misma pantalla. Lo que se afirma es
    // que el indicador sigue estando, no que el texto sea único.
    for (const indicador of [/etapas cerradas/i, /sub-pasos por cerrar/i, /vigencia/i]) {
      expect(screen.getAllByText(indicador).length).toBeGreaterThan(0)
    }
  })

  // La tarjeta de vigencia contaba en UTC: la víspera del vencimiento, desde
  // las 7 de la noche, decía «0 días» mientras la bandeja decía «1 día»
  // (22-12-2026).
  it('pulsar una etapa de la barra abre ese paso y cierra los demás', async () => {
    const { container } = await montar({ vista: 'contrato', contrato: contrato(), steps: etapasConAvance() })
    await screen.findByText(/recorrido del contrato/i)

    fireEvent.click(screen.getAllByTitle(/— 100% completado$/)[0])

    const abiertos = [...container.querySelectorAll('button.step-row[aria-expanded="true"]')]
    expect(abiertos).toHaveLength(1)
    expect(abiertos[0]).toHaveTextContent(/Estudios y Suscripción/)
  })

  // «Abrir el Copiloto» de la bandeja solo cambiaba de vista: con el panel
  // plegado, el supervisor llegaba al contrato sin copiloto (22-12-2026).
  it('«Abrir el Copiloto» de la bandeja lo abre aunque se hubiera plegado', async () => {
    const onCambiarVista = vi.fn()
    const props = { contrato: contrato(), steps: etapasConAvance(), onCambiarVista }
    const { rerender } = await montar({ ...props, vista: 'contrato' })
    fireEvent.click(screen.getByRole('button', { name: /ocultar copiloto/i }))
    expect(screen.getByRole('button', { name: /mostrar copiloto/i })).toBeInTheDocument()

    const panel = (vista: 'bandeja' | 'contrato') => (
      <PrefsProvider>
        <SupervisorPanel
          vista={vista}
          setSteps={vi.fn()}
          usuario={sesionSupervisor()}
          cargandoContrato={false}
          errorContrato={false}
          onLogout={vi.fn()}
          onOpenSettings={vi.fn()}
          onStartTour={vi.fn()}
          registros={[]}
          onRefreshRegistros={vi.fn().mockResolvedValue(undefined)}
          {...props}
        />
      </PrefsProvider>
    )
    rerender(panel('bandeja'))
    fireEvent.click(await screen.findByRole('button', { name: 'Abrir el Copiloto' }))
    expect(onCambiarVista).toHaveBeenCalledWith('contrato')

    rerender(panel('contrato'))
    expect(await screen.findByRole('button', { name: /ocultar copiloto/i })).toBeInTheDocument()
  })

  it('la tarjeta de vigencia cuenta los días del Centro, también de noche', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-14T20:00:00-05:00'))
    try {
      await montar({ vista: 'contrato', contrato: contrato({ fechaFin: '2026-12-15' }), steps: etapasConAvance() })
      await screen.findByText(/recorrido del contrato/i)
      expect(screen.getByText('1 día')).toBeInTheDocument()
      expect(screen.queryByText('0 días')).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  // Con la lista de documentos vacía por un fallo, Documentos decía «Sin
  // generar aún» en los cinco formatos y la bandeja callaba los borradores sin
  // firmar (auditoría del 02-10-2026).
  it('si no puede consultar los documentos, lo dice en vez de darlos por no generados', async () => {
    vi.mocked((await import('@/services/documentoService')).getDocumentosContrato).mockRejectedValue(
      new TypeError('Failed to fetch'),
    )
    await montar({ vista: 'documentos', contrato: contrato() })

    expect(screen.queryByText('Sin generar aún')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(/no se pudieron consultar los documentos del contrato/i)
  })

  it('si no puede consultar los documentos, la bandeja lo avisa en vez de callar los borradores', async () => {
    vi.mocked((await import('@/services/documentoService')).getDocumentosContrato).mockRejectedValue(
      new TypeError('Failed to fetch'),
    )
    await montar({ vista: 'bandeja', contrato: contrato() })

    expect(screen.getByText('No se pudieron consultar los documentos del contrato')).toBeInTheDocument()
  })

  // ──────────────────────────────────────────────────────────────────────────
  // Generar y firmar un documento formal
  //
  // Un documento firmado no se puede corregir. Cada prueba fija un camino en el
  // que, hasta el 29-09-2026, el panel firmaba algo que no debía, dejaba el
  // sub-paso bloqueado o decía que la firma había fallado cuando no.
  // ──────────────────────────────────────────────────────────────────────────

  /**
   * El sub-paso 5.3 (Certificación de cumplimiento) en un paso que sigue abierto
   * después de él. Hasta el 15-10-2026 estas pruebas usaban el Acta de Inicio
   * (2.7), pero el acta ya no la arma SICOT: la elabora Contratación y el
   * supervisor la carga firmada. La certificación tiene la misma forma: tampoco
   * lleva observaciones.
   */
  function pasoConActa(): Step[] {
    return [
      {
        id: 1,
        title: 'CERTIFICACIÓN — Cumplimiento y Trámite de Pago',
        status: 'active',
        subSteps: [
          {
            id: '5.3',
            label: 'Firma de la Certificación de cumplimiento',
            responsible: 'Supervisor',
            document: 'Certificación',
            completed: false,
            apiId: 53,
          },
          {
            id: '5.4',
            label: 'Archivar',
            responsible: 'Supervisor',
            document: 'Certificación',
            completed: false,
            apiId: 54,
          },
        ],
      },
    ]
  }

  const plantillaActa: PlantillaDocumento = {
    tipo: 'CERTIFICACION_CUMPLIMIENTO',
    codigo: 'ESUCON',
    nombre: 'Certificación de cumplimiento',
    llevaObservaciones: false,
    campos: [
      {
        clave: 'cedulaSupervisor',
        etiqueta: 'Cédula del supervisor',
        ejemplo: '1',
        opcional: false,
        dependeDe: null,
        porDocumento: false,
      },
    ],
  }

  /** Inicia el paso desde el copiloto (el botón de firmar solo sale en el sub-paso activo) y pulsa firmar. */
  async function firmarActa() {
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /iniciar paso 1/i })))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Firmar documento' })))
  }

  async function servicios() {
    return {
      documentos: vi.mocked(await import('@/services/documentoService')),
      etapas: vi.mocked(await import('@/services/etapaService')),
    }
  }

  it('sin firma electrónica no genera nada y dice a quién pedirla', async () => {
    const { documentos } = await servicios()
    vi.mocked((await import('@/services/firmaService')).getMiFirma).mockResolvedValue({
      tieneFirmaActiva: false,
      firmaId: null,
    })
    await montar({ vista: 'contrato', contrato: contrato(), steps: pasoConActa() })

    await firmarActa()

    expect(await screen.findByText(/todavía no se ha obtenido su firma electrónica/i)).toBeInTheDocument()
    expect(documentos.getPlantillasDocumento).not.toHaveBeenCalled()
    expect(documentos.generarDocumento).not.toHaveBeenCalled()
  })

  it('si no puede consultar qué datos pide el formato, no genera ni firma nada', async () => {
    const { documentos } = await servicios()
    documentos.getPlantillasDocumento.mockRejectedValue(new Error('sin red'))
    await montar({ vista: 'contrato', contrato: contrato(), steps: pasoConActa() })

    await firmarActa()

    expect(documentos.generarDocumento).not.toHaveBeenCalled()
    expect(
      await screen.findByText(/no pude consultar qué datos pide «Certificación de cumplimiento»/i),
    ).toBeInTheDocument()
    // Y el sub-paso queda libre para intentarlo otra vez.
    expect(screen.getByRole('button', { name: 'Firmar documento' })).toBeEnabled()
  })

  it('si el documento del sub-paso ya está firmado, lo cierra en vez de generar otro', async () => {
    const { documentos, etapas } = await servicios()
    documentos.getDocumentosContrato.mockResolvedValue([
      documento({
        nombre: 'Certificación de cumplimiento — CTMA-2026-0184',
        subetapaId: 53,
        generadoPorIa: true,
        firmaId: 'FIRMA-TEST',
      }),
    ])
    etapas.cambiarEstadoSubetapa.mockResolvedValue(undefined as never)
    etapas.getEtapasContrato.mockResolvedValue([])
    await montar({ vista: 'contrato', contrato: contrato(), steps: pasoConActa() })

    await firmarActa()

    expect(documentos.generarDocumento).not.toHaveBeenCalled()
    expect(etapas.cambiarEstadoSubetapa).toHaveBeenCalledWith(1, { id: 53, codigo: '5.3' }, 'COMPLETADA')
  })

  it('pide los datos antes de firmar y, si luego falla el registro, no dice que la firma falló', async () => {
    const { documentos, etapas } = await servicios()
    documentos.getPlantillasDocumento.mockResolvedValue([plantillaActa])
    documentos.generarDocumento.mockResolvedValue(generado())
    documentos.firmarDocumento.mockResolvedValue(documento({ id: 9, generadoPorIa: true, firmaId: 'FIRMA-TEST' }))
    etapas.cambiarEstadoSubetapa.mockResolvedValue(undefined as never)
    etapas.getEtapasContrato.mockResolvedValue([])
    const onRefreshRegistros = vi.fn().mockRejectedValue(new Error('registro caído'))
    await montar({ vista: 'contrato', contrato: contrato(), steps: pasoConActa(), onRefreshRegistros })

    await firmarActa()
    expect(documentos.generarDocumento).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Cédula del supervisor'), { target: { value: '98.587.121' } })
    await act(async () => fireEvent.click(screen.getByText('Generar y revisar')))

    expect(documentos.generarDocumento).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ tipo: 'CERTIFICACION_CUMPLIMIENTO', datos: { cedulaSupervisor: '98.587.121' } }),
    )
    fireEvent.change(screen.getByLabelText('Su contraseña, para firmar'), {
      target: { value: 'Supervisor123*' },
    })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Firmar' })))
    expect(documentos.firmarDocumento).toHaveBeenCalledWith(1, 9, 'Supervisor123*', 'huella-del-borrador')
    expect(etapas.cambiarEstadoSubetapa).toHaveBeenCalledWith(1, { id: 53, codigo: '5.3' }, 'COMPLETADA')
    expect(screen.queryByText(/no pude completar la firma/i)).not.toBeInTheDocument()
  })

  // Cancelar el formulario de datos no puede tirar lo escrito: el supervisor
  // sale a buscar un dato (la cédula, un número de factura) y vuelve (MDL-152).
  it('cancelar los datos del documento no genera nada y los conserva al volver a firmar', async () => {
    const { documentos } = await servicios()
    documentos.getPlantillasDocumento.mockResolvedValue([plantillaActa])
    documentos.generarDocumento.mockResolvedValue(generado())
    await montar({ vista: 'contrato', contrato: contrato(), steps: pasoConActa() })

    await firmarActa()
    fireEvent.change(screen.getByLabelText('Cédula del supervisor'), { target: { value: '98.587.121' } })
    await act(async () => fireEvent.click(screen.getByText('Cancelar')))

    expect(screen.queryByLabelText('Cédula del supervisor')).not.toBeInTheDocument()
    expect(documentos.generarDocumento).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Firmar documento' })).toBeEnabled()

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Firmar documento' })))
    expect(screen.getByLabelText('Cédula del supervisor')).toHaveValue('98.587.121')
  })

  // Se cerró SICOT a medio informe: lo escrito vuelve, menos la cédula, que no
  // se guarda en el equipo (31-12-2026).
  it('lo escrito y no firmado vuelve al abrir SICOT otra vez, sin lo personal', async () => {
    const { documentos } = await servicios()
    documentos.getPlantillasDocumento.mockResolvedValue([
      {
        ...plantillaActa,
        campos: [...plantillaActa.campos, { ...plantillaActa.campos[0], clave: 'rubro', etiqueta: 'Rubro' }],
      },
    ])
    const { unmount } = await montar({ vista: 'contrato', contrato: contrato(), steps: pasoConActa() })
    await firmarActa()
    fireEvent.change(screen.getByLabelText('Cédula del supervisor'), { target: { value: '1020304050' } })
    fireEvent.change(screen.getByLabelText('Rubro'), { target: { value: 'C-3603' } })
    await act(async () => fireEvent.click(screen.getByText('Cancelar')))
    unmount()

    await montar({ vista: 'contrato', contrato: contrato(), steps: pasoConActa() })
    await firmarActa()
    expect(screen.getByText(/lo que dejó escrito el/)).toBeInTheDocument()
    expect(screen.getByLabelText('Rubro')).toHaveValue('C-3603')
    expect(screen.getByLabelText('Cédula del supervisor')).toHaveValue('')
  })

  it('ofrece lo que se escribió del contrato en otro equipo', async () => {
    const { documentos } = await servicios()
    documentos.getPlantillasDocumento.mockResolvedValue([
      { ...plantillaActa, campos: [{ ...plantillaActa.campos[0], clave: 'rubro', etiqueta: 'Rubro' }] },
    ])
    documentos.getDatosRecordados.mockResolvedValue({ datos: { rubro: 'C-3603' }, tablas: {} })
    await montar({ vista: 'contrato', contrato: contrato(), steps: pasoConActa() })

    await firmarActa()
    expect(screen.getByLabelText('Rubro')).toHaveValue('C-3603')
  })

  it('si no se pudo consultar lo recordado, el formulario abre igual', async () => {
    const { documentos } = await servicios()
    documentos.getPlantillasDocumento.mockResolvedValue([plantillaActa])
    documentos.getDatosRecordados.mockRejectedValue(new Error('404'))
    await montar({ vista: 'contrato', contrato: contrato(), steps: pasoConActa() })

    await firmarActa()
    expect(screen.getByLabelText('Cédula del supervisor')).toBeInTheDocument()
  })

  // ── El informe del periodo siguiente (31-12-2026) ───────────────────────

  it('con el 3.4 cerrado hace el informe 02 con su periodo, y no toca el sub-paso', async () => {
    const { documentos, etapas } = await servicios()
    const campo = { ...plantillaActa.campos[0], porDocumento: true }
    documentos.getPlantillasDocumento.mockResolvedValue([
      {
        tipo: 'INFORME_SUPERVISION',
        codigo: 'GCCON-F-031',
        nombre: 'Informe de Supervisión',
        llevaObservaciones: true,
        enWord: true,
        campos: [
          { ...campo, clave: 'informeNumero', etiqueta: 'Número del informe' },
          { ...campo, clave: 'periodoDesde', etiqueta: 'Inicio del periodo' },
        ],
      },
    ])
    documentos.getDocumentosContrato.mockResolvedValue([
      documento({
        nombre: 'Informe de Supervisión Nro. 01 — CTMA-2026-0184',
        subetapaId: 34,
        generadoPorIa: true,
        estado: 'APROBADO',
        firmaId: 'FIRMA-TEST',
        numeroInforme: '01',
        periodoHasta: '2026-11-20',
      }),
    ])
    documentos.generarDocumento.mockResolvedValue(
      generado({
        nombre: 'Informe de Supervisión Nro. 02 — CTMA',
        numeroInforme: '02',
        observaciones: 'Sin novedades.',
      }),
    )
    documentos.firmarDocumento.mockResolvedValue(documento({ id: 9, generadoPorIa: true, firmaId: 'FIRMA-TEST' }))
    documentos.descargarBorradorEnWord.mockResolvedValue('navegador')
    const setSteps = vi.fn()
    const paso3: Step = {
      id: 3,
      title: 'INSPECCIÓN — Monitoreo',
      status: 'completed',
      subSteps: [
        {
          id: '3.4',
          apiId: 34,
          label: 'Firmar el Informe de Supervisión',
          responsible: 'Supervisor',
          document: 'GCCON-F-031',
          completed: true,
        },
      ],
    }
    await montar({ vista: 'contrato', contrato: contrato(), steps: [paso3], setSteps })
    setSteps.mockClear()
    // Con todo cerrado no hay nada abierto: se abre el paso y, en él, el 3.4.
    fireEvent.click(document.querySelector('button.step-row')!)
    fireEvent.click(screen.getByRole('button', { name: /^3\.4/ }))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Hacer el informe siguiente (Nro. 02)' })))

    expect(screen.getByLabelText('Número del informe')).toHaveValue('02')
    expect(screen.getByLabelText('Inicio del periodo')).toHaveValue('21/11/2026')
    fireEvent.change(screen.getByLabelText(/^Observaciones/), { target: { value: 'Sin novedades.' } })
    await act(async () => fireEvent.click(screen.getByText('Generar y revisar')))
    expect(documentos.generarDocumento).toHaveBeenCalledWith(
      1,
      expect.objectContaining({
        tipo: 'INFORME_SUPERVISION',
        subetapaId: 34,
        notas: 'Sin novedades.',
        datos: { informeNumero: '02', periodoDesde: '21/11/2026' },
      }),
    )

    // El Word lleva las observaciones que se están revisando.
    expect(screen.getByRole('heading', { name: /Informe de Supervisión Nro. 02/ })).toBeInTheDocument()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /descargar en word/i })))
    expect(documentos.descargarBorradorEnWord).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ tipo: 'INFORME_SUPERVISION', notas: 'Sin novedades.' }),
      'Informe de Supervisión Nro. 02 — CTMA',
    )

    fireEvent.change(screen.getByLabelText('Su contraseña, para firmar'), { target: { value: 'Supervisor123*' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Firmar' })))
    expect(documentos.firmarDocumento).toHaveBeenCalled()
    expect(etapas.cambiarEstadoSubetapa).not.toHaveBeenCalled()
    expect(setSteps).not.toHaveBeenCalled()
    // Firmado, el borrador del equipo ya no sirve.
    expect(localStorage.getItem('sicot.borradorDocumento.1.3.4')).toBeNull()
  })

  // Un formato cuyos datos son solo tablas (las obligaciones) también se
  // pregunta antes de firmar, y las filas llegan a la generación.
  it('pide las tablas del formato aunque no tenga datos sueltos y las envía al generar', async () => {
    const { documentos, etapas } = await servicios()
    documentos.getPlantillasDocumento.mockResolvedValue([
      {
        ...plantillaActa,
        campos: [],
        tablas: [
          {
            clave: 'obligacionesEspecificas',
            etiqueta: 'Obligaciones específicas del contratista',
            ayuda: 'Una fila por obligación.',
            columnas: [
              { etiqueta: 'Obligación', ejemplo: 'Proveer los bienes', delContrato: true },
              { etiqueta: 'Actividades realizadas', ejemplo: 'Se verificó', delContrato: false },
            ],
          },
        ],
      },
    ])
    documentos.generarDocumento.mockResolvedValue(generado())
    documentos.firmarDocumento.mockResolvedValue(documento({ id: 9, generadoPorIa: true, firmaId: 'FIRMA-TEST' }))
    etapas.cambiarEstadoSubetapa.mockResolvedValue(undefined as never)
    etapas.getEtapasContrato.mockResolvedValue([])
    await montar({ vista: 'contrato', contrato: contrato(), steps: pasoConActa() })

    await firmarActa()
    expect(documentos.generarDocumento).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Obligación (fila 1) de Obligaciones específicas del contratista'), {
      target: { value: 'Proveer los bienes nuevos' },
    })
    fireEvent.change(
      screen.getByLabelText('Actividades realizadas (fila 1) de Obligaciones específicas del contratista'),
      { target: { value: 'Se verificó' } },
    )
    await act(async () => fireEvent.click(screen.getByText('Generar y revisar')))

    expect(documentos.generarDocumento).toHaveBeenCalledWith(
      1,
      expect.objectContaining({
        tipo: 'CERTIFICACION_CUMPLIMIENTO',
        datos: {},
        tablas: { obligacionesEspecificas: [['Proveer los bienes nuevos', 'Se verificó']] },
      }),
    )
  })

  // ── La redacción del Copiloto se lee antes de firmar ────────────────────
  //
  // Hasta el 29-09-2026 el panel generaba y firmaba de un golpe: en la prueba
  // en vivo, «se devolvieron al contratista 3 monitores» salió como «el
  // contratista ha devuelto tres monitores» y se habría firmado sin leerlo.

  /** El documento recién generado, con cómo quedaron sus observaciones. */
  function generado(parcial: Partial<DocumentoGeneradoResponse> = {}): DocumentoGeneradoResponse {
    return {
      ...documento({ id: 9, generadoPorIa: true }),
      observaciones: null,
      observacionesRedactadasConIa: false,
      motivoNotasTalCual: null,
      huellaDelBorrador: 'huella-del-borrador',
      ...parcial,
    }
  }

  async function prepararRedaccion() {
    const { documentos, etapas } = await servicios()
    documentos.getPlantillasDocumento.mockResolvedValue([{ ...plantillaActa, campos: [] }])
    documentos.firmarDocumento.mockResolvedValue(documento({ id: 9, generadoPorIa: true, firmaId: 'FIRMA-TEST' }))
    etapas.cambiarEstadoSubetapa.mockResolvedValue(undefined as never)
    etapas.getEtapasContrato.mockResolvedValue([])
    return { documentos, etapas }
  }

  it('si el Copiloto redactó las observaciones, las muestra y no firma hasta que el supervisor las acepte', async () => {
    const { documentos, etapas } = await prepararRedaccion()
    documentos.generarDocumento.mockResolvedValue(
      generado({ observaciones: 'El contratista ha devuelto tres monitores.', observacionesRedactadasConIa: true }),
    )
    await montar({ vista: 'contrato', contrato: contrato(), steps: pasoConActa() })

    await firmarActa()

    // La redacción va completa; partida en tramos porque se marcan las
    // palabras que no estaban en las notas.
    expect(screen.getByTestId('redaccion-revisada')).toHaveTextContent('El contratista ha devuelto tres monitores.')
    expect(screen.getByTestId('redaccion-revisada').querySelectorAll('mark').length).toBeGreaterThan(0)
    expect(documentos.firmarDocumento).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Revisando el borrador…' })).toBeDisabled()

    fireEvent.change(screen.getByLabelText('Su contraseña, para firmar'), {
      target: { value: 'Supervisor123*' },
    })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Firmar' })))

    // Se firma el mismo borrador que se mostró, sin regenerarlo, y con su
    // huella: si otra pestaña lo regeneró entre medias, el servidor no firma.
    expect(documentos.generarDocumento).toHaveBeenCalledTimes(1)
    expect(documentos.firmarDocumento).toHaveBeenCalledWith(1, 9, 'Supervisor123*', 'huella-del-borrador')
    expect(etapas.cambiarEstadoSubetapa).toHaveBeenCalledWith(1, { id: 53, codigo: '5.3' }, 'COMPLETADA')
  })

  it('«Usar mis notas tal cual» regenera sin el Copiloto y, tras revisarlo, firma ese borrador', async () => {
    const { documentos } = await prepararRedaccion()
    documentos.generarDocumento
      .mockResolvedValueOnce(
        generado({ observaciones: 'El contratista ha devuelto tres monitores.', observacionesRedactadasConIa: true }),
      )
      .mockResolvedValueOnce(
        generado({
          observaciones: 'se devolvieron al contratista 3 monitores',
          huellaDelBorrador: 'huella-de-las-notas',
        }),
      )
    await montar({ vista: 'contrato', contrato: contrato(), steps: pasoConActa() })

    await firmarActa()
    await act(async () => fireEvent.click(screen.getByText('Usar mis notas tal cual')))

    expect(documentos.generarDocumento).toHaveBeenCalledTimes(2)
    expect(documentos.generarDocumento).toHaveBeenLastCalledWith(1, expect.objectContaining({ redactarConIa: false }))
    // El borrador nuevo también se revisa: hasta el 02-10-2026 se firmaba
    // directo y sin su huella, y otra pestaña que regenerara el mismo borrador
    // con el Copiloto entre medias hacía firmar una redacción que nadie leyó.
    expect(documentos.firmarDocumento).not.toHaveBeenCalled()
    expect(screen.getByTestId('observaciones-tal-cual')).toHaveTextContent('se devolvieron al contratista 3 monitores')
    fireEvent.change(screen.getByLabelText('Su contraseña, para firmar'), {
      target: { value: 'Supervisor123*' },
    })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Firmar' })))
    expect(documentos.firmarDocumento).toHaveBeenCalledWith(1, 9, 'Supervisor123*', 'huella-de-las-notas')
  })

  // ── Los fallos se cuentan por lo que se estaba haciendo ─────────────────
  //
  // Hasta el 02-10-2026 todo fallo sin respuesta del servidor salía como «No
  // se pudo generar o firmar el documento con el Copiloto IA», también al
  // firmar un borrador ya revisado, donde el Copiloto no interviene.

  it('si se pierde la respuesta al firmar, no culpa al Copiloto y manda a comprobar si la firma quedó', async () => {
    const { documentos } = await prepararRedaccion()
    documentos.generarDocumento.mockResolvedValue(generado())
    documentos.firmarDocumento.mockRejectedValue(new TypeError('Failed to fetch'))
    await montar({ vista: 'contrato', contrato: contrato(), steps: pasoConActa() })

    await firmarActa()
    fireEvent.change(screen.getByLabelText('Su contraseña, para firmar'), {
      target: { value: 'Supervisor123*' },
    })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Firmar' })))

    const aviso = screen.getByText(/no sé si la firma de «Certificación de cumplimiento» llegó a registrarse/i)
    expect(aviso).toHaveTextContent(/no hubo respuesta del servidor de SICOT/i)
    expect(aviso).toHaveTextContent(/revise Documentos antes de volver a firmar/i)
    expect(screen.queryByText(/copiloto ia/i)).not.toBeInTheDocument()
  })

  it('si el servidor no responde al generar, lo dice y aclara que no se firmó nada', async () => {
    const { documentos } = await prepararRedaccion()
    documentos.generarDocumento.mockRejectedValue(new TypeError('Failed to fetch'))
    await montar({ vista: 'contrato', contrato: contrato(), steps: pasoConActa() })

    // Sin servidor al alcance se reintenta dos veces (3 s y 10 s) y se dice.
    vi.useFakeTimers()
    try {
      await firmarActa()
      await act(async () => vi.advanceTimersByTimeAsync(13_000))
    } finally {
      vi.useRealTimers()
    }
    expect(documentos.generarDocumento).toHaveBeenCalledTimes(3)

    const aviso = screen.getByText(/no pude generar «Certificación de cumplimiento»/i)
    expect(aviso).toHaveTextContent(/no hubo respuesta del servidor de SICOT/i)
    expect(aviso).toHaveTextContent(/no se firmó nada/i)
    expect(screen.queryByText(/copiloto ia/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Firmar documento' })).toBeEnabled()
  })

  // MDL-187: el servidor terminaba el borrador aunque el teléfono cortara la
  // conexión, pero nadie lo recogía y había que redactarlo otra vez.
  it('si el teléfono corta la conexión al generar, al volver recoge el mismo borrador y no firma nada', async () => {
    const { documentos } = await prepararRedaccion()
    const visibilidad = (estado: 'visible' | 'hidden') => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => estado })
      document.dispatchEvent(new Event('visibilitychange'))
    }
    let cortar!: (e: unknown) => void
    documentos.generarDocumento
      .mockReturnValueOnce(new Promise((_, rechazar) => (cortar = rechazar)))
      .mockResolvedValueOnce(generado({ observaciones: 'Texto redactado.', observacionesRedactadasConIa: true }))
    await montar({ vista: 'contrato', contrato: contrato(), steps: pasoConActa() })

    try {
      await firmarActa()
      await act(async () => visibilidad('hidden'))
      await act(async () => cortar(new TypeError('Failed to fetch')))
      // Fuera de SICOT no se repite nada: la conexión se volvería a cortar.
      expect(documentos.generarDocumento).toHaveBeenCalledTimes(1)
      await act(async () => visibilidad('visible'))
    } finally {
      visibilidad('visible')
    }

    expect(documentos.generarDocumento).toHaveBeenCalledTimes(2)
    const [primera, repetida] = documentos.generarDocumento.mock.calls.map((c) => c[1].idSolicitud)
    expect(primera).toBeTruthy()
    expect(repetida).toBe(primera)
    expect(screen.getByRole('dialog')).toHaveTextContent(/revisar antes de firmar/i)
    expect(documentos.firmarDocumento).not.toHaveBeenCalled()
  })

  it('si el servidor rechaza un dato, dice cuál y no el «Error de validación» genérico', async () => {
    const { documentos } = await prepararRedaccion()
    documentos.generarDocumento.mockRejectedValue(
      new ApiError(400, 'Error de validación en los datos enviados.', {
        timestamp: '2026-10-02T15:00:00Z',
        status: 400,
        error: 'Bad Request',
        message: 'Error de validación en los datos enviados.',
        path: '/api/contratos/1/documentos/generar',
        fieldErrors: { notas: 'Las notas del supervisor no pueden superar 4000 caracteres.' },
      }),
    )
    await montar({ vista: 'contrato', contrato: contrato(), steps: pasoConActa() })

    await firmarActa()

    expect(
      screen.getByText(
        /no pude generar «Certificación de cumplimiento»: las notas del supervisor no pueden superar 4000 caracteres/i,
      ),
    ).toBeInTheDocument()
  })

  it('cancelar deja el borrador sin firmar y el sub-paso libre', async () => {
    const { documentos, etapas } = await prepararRedaccion()
    documentos.generarDocumento.mockResolvedValue(
      generado({ observaciones: 'Texto redactado.', observacionesRedactadasConIa: true }),
    )
    await montar({ vista: 'contrato', contrato: contrato(), steps: pasoConActa() })

    await firmarActa()
    await act(async () => fireEvent.click(screen.getByText('Cancelar')))

    expect(documentos.firmarDocumento).not.toHaveBeenCalled()
    expect(etapas.cambiarEstadoSubetapa).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Firmar documento' })).toBeEnabled()
    expect(screen.getByText(/quedó como borrador sin firmar/i)).toBeInTheDocument()
  })

  it('si van las notas tal cual, las muestra con el motivo y no firma hasta que pulse «Firmar»', async () => {
    const { documentos } = await prepararRedaccion()
    documentos.generarDocumento.mockResolvedValue(
      generado({
        observaciones: 'mis notas',
        motivoNotasTalCual: 'la redacción del Copiloto perdía cifras de sus notas',
      }),
    )
    await montar({ vista: 'contrato', contrato: contrato(), steps: pasoConActa() })

    await firmarActa()

    expect(screen.getByTestId('observaciones-tal-cual')).toHaveTextContent('mis notas')
    expect(screen.getByText(/porque la redacción del Copiloto perdía cifras de sus notas/)).toBeInTheDocument()
    expect(screen.queryByText('Usar mis notas tal cual')).not.toBeInTheDocument()
    expect(documentos.firmarDocumento).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Su contraseña, para firmar'), {
      target: { value: 'Supervisor123*' },
    })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Firmar' })))
    expect(documentos.firmarDocumento).toHaveBeenCalledWith(1, 9, 'Supervisor123*', 'huella-del-borrador')
  })

  // Hasta el 02-10-2026 un documento sin observaciones redactadas se firmaba
  // en cuanto se generaba: un número de contrato mal escrito o una celda vacía
  // de la tabla quedaban firmados sin que nadie abriera el PDF.
  it('un documento sin observaciones también se revisa, con su borrador completo, y no se firma sin «Firmar»', async () => {
    const { documentos } = await prepararRedaccion()
    documentos.generarDocumento.mockResolvedValue(
      generado({ nombre: 'Certificación de cumplimiento — CTMA-2026-0184' }),
    )
    documentos.verBorrador.mockResolvedValue('abierto')
    await montar({ vista: 'contrato', contrato: contrato(), steps: pasoConActa() })

    await firmarActa()

    expect(documentos.firmarDocumento).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toHaveTextContent(/revisar antes de firmar/i)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Ver borrador completo (PDF)' })))
    expect(documentos.verBorrador).toHaveBeenCalledWith(1, 9, 'Certificación de cumplimiento — CTMA-2026-0184')
    expect(documentos.firmarDocumento).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Su contraseña, para firmar'), {
      target: { value: 'Supervisor123*' },
    })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Firmar' })))
    expect(documentos.firmarDocumento).toHaveBeenCalledWith(1, 9, 'Supervisor123*', 'huella-del-borrador')
    // Y le dice lo que sigue: cargarlo en el SECOP II, con los pasos en Documentos.
    expect(screen.getByText(/firmé «Certificación de cumplimiento» tal como lo revisó/i)).toHaveTextContent(
      'cárguelo en el SECOP II, en «Ejecución del contrato»',
    )
  })
})
