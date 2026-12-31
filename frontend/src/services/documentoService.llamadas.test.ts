import { beforeEach, describe, expect, it, vi } from 'vitest'

// Lo que el supervisor hace con un documento —subirlo, firmarlo, bajarlo,
// leer el borrador— pasa por documentoService, que estaba al 60 % de línea:
// lo probado era solo el nombre de la descarga (documentoService.test.ts).
// Aquí se fija lo que no puede cambiar sin que nadie lo note: que la
// contraseña de la firma vaya en el cuerpo y no en la URL, que un archivo
// vacío no se guarde, y que las plantillas no se pidan en cada pantalla pero
// tampoco se queden pegadas a un fallo.

const apiFetch = vi.fn()
const apiFetchBlob = vi.fn()
vi.mock('./api/client', async (original) => ({
  ...(await original<typeof import('./api/client')>()),
  apiFetch: (...args: unknown[]) => apiFetch(...args),
  apiFetchBlob: (...args: unknown[]) => apiFetchBlob(...args),
}))

const conCopiaLocal = vi.fn((_clave: string, pedir: () => Promise<unknown>) => pedir())
vi.mock('./copiaLocal', () => ({
  conCopiaLocal: (clave: string, pedir: () => Promise<unknown>) => conCopiaLocal(clave, pedir),
}))

const guardarArchivo = vi.fn()
const abrirArchivo = vi.fn()
vi.mock('./guardarArchivo', () => ({
  guardarArchivo: (blob: Blob, nombre: string) => guardarArchivo(blob, nombre),
  abrirArchivo: (blob: Blob, nombre: string) => abrirArchivo(blob, nombre),
}))

const servicio = await import('./documentoService')

beforeEach(() => {
  vi.clearAllMocks()
  apiFetch.mockResolvedValue({})
})

describe('expediente del contrato', () => {
  it('la lista de documentos se lee también sin red', async () => {
    await servicio.getDocumentosContrato(11)

    expect(apiFetch).toHaveBeenCalledWith('/api/contratos/11/documentos')
    expect(conCopiaLocal).toHaveBeenCalledWith('/api/contratos/11/documentos', expect.any(Function))
  })

  it('subir un documento manda solo los datos opcionales que se dieron', async () => {
    const archivo = new File(['%PDF'], 'acta.pdf', { type: 'application/pdf' })

    await servicio.subirDocumento(11, archivo)
    await servicio.subirDocumento(11, archivo, { nombre: 'Acta de inicio', subetapaId: 0, formatoId: 31 })

    const sinOpciones = (apiFetch.mock.calls[0][1] as RequestInit).body as FormData
    expect(apiFetch.mock.calls[0][0]).toBe('/api/contratos/11/documentos')
    expect(sinOpciones.get('archivo')).toBe(archivo)
    expect(sinOpciones.has('nombre')).toBe(false)
    expect(sinOpciones.has('subetapaId')).toBe(false)
    expect(sinOpciones.has('formatoId')).toBe(false)

    const conOpciones = (apiFetch.mock.calls[1][1] as RequestInit).body as FormData
    expect(conOpciones.get('nombre')).toBe('Acta de inicio')
    // La subetapa 0 es un id válido: no puede perderse por ser «falsy».
    expect(conOpciones.get('subetapaId')).toBe('0')
    expect(conOpciones.get('formatoId')).toBe('31')
  })

  it('generar manda la solicitud como JSON a la ruta de generación', async () => {
    await servicio.generarDocumento(11, { plantilla: 'ACTA_INICIO' } as never)

    const [ruta, init] = apiFetch.mock.calls[0] as [string, RequestInit]
    expect(ruta).toBe('/api/contratos/11/documentos/generar')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({ plantilla: 'ACTA_INICIO' })
  })
})

describe('firma e integridad', () => {
  it('la contraseña de la firma va en el cuerpo, nunca en la URL', async () => {
    await servicio.firmarDocumento(11, 5, 'clave secreta', 'abc123')

    const [ruta, init] = apiFetch.mock.calls[0] as [string, RequestInit]
    expect(ruta).toBe('/api/contratos/11/documentos/5/firmar')
    expect(ruta).not.toContain('clave')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual({ huellaRevisada: 'abc123', contrasena: 'clave secreta' })
  })

  it('verificar la integridad consulta la ruta del documento', async () => {
    await servicio.verificarIntegridad(11, 5)

    expect(apiFetch).toHaveBeenCalledWith('/api/contratos/11/documentos/5/verificacion')
  })
})

describe('descargas', () => {
  it('guarda el archivo con la extensión de su tipo real', async () => {
    const pdf = new Blob(['%PDF-1.7'], { type: 'application/pdf' })
    apiFetchBlob.mockResolvedValue(pdf)
    guardarArchivo.mockResolvedValue('guardado')

    expect(await servicio.descargarDocumento(11, 5, 'Acta de inicio')).toBe('guardado')
    expect(apiFetchBlob).toHaveBeenCalledWith('/api/contratos/11/documentos/5/archivo')
    expect(guardarArchivo).toHaveBeenCalledWith(pdf, 'Acta de inicio.pdf')
  })

  it('el borrador se abre marcado como BORRADOR para no confundirlo con el firmado', async () => {
    const pdf = new Blob(['%PDF-1.7'], { type: 'application/pdf' })
    apiFetchBlob.mockResolvedValue(pdf)
    abrirArchivo.mockResolvedValue('abierto')

    expect(await servicio.verBorrador(11, 5, 'Acta de inicio')).toBe('abierto')
    expect(abrirArchivo).toHaveBeenCalledWith(pdf, 'BORRADOR Acta de inicio.pdf')
  })

  it('un archivo vacío no se guarda: falla con un mensaje que nombra el documento', async () => {
    apiFetchBlob.mockResolvedValue(new Blob([], { type: 'application/pdf' }))

    await expect(servicio.descargarDocumento(11, 5, 'Acta de inicio')).rejects.toThrow(
      'El archivo de «Acta de inicio» llegó vacío',
    )
    await expect(servicio.verBorrador(11, 5, 'Acta de inicio')).rejects.toThrow('llegó vacío')
    expect(guardarArchivo).not.toHaveBeenCalled()
    expect(abrirArchivo).not.toHaveBeenCalled()
  })
})

describe('plantillas y copiloto', () => {
  it('las plantillas se piden una vez, pero un fallo no se queda guardado', async () => {
    apiFetch.mockRejectedValueOnce(new Error('sin red'))
    await expect(servicio.getPlantillasDocumento()).rejects.toThrow('sin red')

    const plantillas = [{ tipo: 'ACTA_INICIO' }]
    apiFetch.mockResolvedValueOnce(plantillas)
    expect(await servicio.getPlantillasDocumento()).toBe(plantillas)
    expect(await servicio.getPlantillasDocumento()).toBe(plantillas)

    // Una por el fallo y una por el acierto; la tercera llamada salió de la
    // promesa guardada.
    expect(apiFetch).toHaveBeenCalledTimes(2)
    expect(apiFetch).toHaveBeenLastCalledWith('/api/ia/plantillas')
  })

  it('extraer datos manda todos los archivos en el mismo formulario', async () => {
    const a = new File(['a'], 'acta.pdf')
    const b = new File(['b'], 'notificacion.pdf')
    await servicio.extraerDatosContrato([a, b])

    const [ruta, init] = apiFetch.mock.calls[0] as [string, RequestInit]
    expect(ruta).toBe('/api/ia/extraer-contrato')
    expect((init.body as FormData).getAll('archivos')).toEqual([a, b])
  })

  it('precalentar el copiloto no rompe la apertura del contrato si Ollama está apagado', async () => {
    apiFetch.mockRejectedValueOnce(new Error('Ollama apagado'))

    expect(() => servicio.precalentarCopiloto(11)).not.toThrow()
    expect(apiFetch).toHaveBeenCalledWith('/api/contratos/11/copiloto/precalentar', { method: 'POST' })
    // Deja correr la promesa rechazada: si no se atrapara, vitest la
    // reportaría como un rechazo sin manejar y la suite fallaría.
    await new Promise((r) => setTimeout(r, 0))
  })

  it('preguntar al copiloto manda el historial con los roles que entiende el backend', async () => {
    await servicio.preguntarCopiloto(
      11,
      '¿Cuándo vence?',
      [
        { role: 'user', text: 'Hola' },
        { role: 'ai', text: 'Hola, ¿en qué te ayudo?', origen: 'modelo' },
      ] as never,
      { idSolicitud: 'abc', revisarPaso: 3 },
    )

    const [ruta, init] = apiFetch.mock.calls[0] as [string, RequestInit]
    expect(ruta).toBe('/api/contratos/11/copiloto/chat')
    const enviado = JSON.parse(init.body as string)
    expect(enviado.pregunta).toBe('¿Cuándo vence?')
    expect(enviado.idSolicitud).toBe('abc')
    expect(enviado.revisarPaso).toBe(3)
    expect(enviado.historial).toEqual([
      { rol: 'user', texto: 'Hola' },
      { rol: 'ai', texto: 'Hola, ¿en qué te ayudo?' },
    ])
  })
})

describe('borrador en Word y datos recordados', () => {
  const pedido = { tipo: 'INFORME_SUPERVISION', subetapaId: 27, notas: 'Se recibió todo.' }
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

  it('manda el mismo pedido como JSON y guarda el archivo rotulado como borrador', async () => {
    apiFetchBlob.mockResolvedValue(new Blob(['PK'], { type: DOCX }))
    guardarArchivo.mockResolvedValue('guardado')

    await servicio.descargarBorradorEnWord(11, pedido, 'Informe de Supervisión Nro. 01 — CO1')

    expect(apiFetchBlob).toHaveBeenCalledWith('/api/contratos/11/documentos/borrador-word', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pedido),
    })
    expect(guardarArchivo).toHaveBeenCalledWith(
      expect.any(Blob),
      'BORRADOR SIN FIRMAR Informe de Supervisión Nro. 01 — CO1.docx',
    )
  })

  it('un Word vacío no se guarda', async () => {
    apiFetchBlob.mockResolvedValue(new Blob([], { type: DOCX }))
    await expect(servicio.descargarBorradorEnWord(11, pedido, 'Informe')).rejects.toThrow('llegó vacío')
    expect(guardarArchivo).not.toHaveBeenCalled()
  })

  it('pide lo recordado del contrato', async () => {
    await servicio.getDatosRecordados(11)
    expect(apiFetch).toHaveBeenCalledWith('/api/contratos/11/documentos/datos-recordados')
  })
})
