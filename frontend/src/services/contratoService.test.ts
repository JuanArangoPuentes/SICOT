import { beforeEach, describe, expect, it, vi } from 'vitest'

// El servicio de contratos es lo que la bandeja y la ficha del supervisor usan
// para todo, y estaba al 20 % de línea: casi ninguna de sus llamadas se había
// ejecutado nunca en una prueba. Estas pruebas no ponen un servidor delante
// (eso ya lo hace colaDeCambios.test.ts con las entregas acordadas): fijan el
// contrato con el backend —ruta, método y cuerpo de cada llamada— y lo que el
// servicio hace por su cuenta cuando no hay red, que es donde un error no da
// ningún síntoma: el supervisor ve su lista y el cambio nunca llega.

const apiFetch = vi.fn()
const apiFetchBlob = vi.fn()
vi.mock('./api/client', () => ({
  apiFetch: (...args: unknown[]) => apiFetch(...args),
  apiFetchBlob: (...args: unknown[]) => apiFetchBlob(...args),
}))

const conCopiaLocal = vi.fn((_clave: string, pedir: () => Promise<unknown>) => pedir())
const leerDeLaCopia = vi.fn()
vi.mock('./copiaLocal', () => ({
  conCopiaLocal: (clave: string, pedir: () => Promise<unknown>) => conCopiaLocal(clave, pedir),
  leerDeLaCopia: (clave: string) => leerDeLaCopia(clave),
}))

const enviarOEncolar = vi.fn()
const aplicarCambiosPendientes = vi.fn(async (_ruta: string, datos: unknown) => ({
  ...(datos as object),
  pendienteDeEnviar: true,
}))
vi.mock('./colaDeCambios', () => ({
  enviarOEncolar: (intencion: unknown) => enviarOEncolar(intencion),
  aplicarCambiosPendientes: (ruta: string, datos: unknown) => aplicarCambiosPendientes(ruta, datos),
}))

const guardarArchivo = vi.fn()
vi.mock('./guardarArchivo', () => ({
  guardarArchivo: (blob: Blob, nombre: string) => guardarArchivo(blob, nombre),
}))

const servicio = await import('./contratoService')

/** El cuerpo JSON de la n-ésima llamada a apiFetch. */
function cuerpo(n = 0): unknown {
  const init = apiFetch.mock.calls[n][1] as RequestInit
  return JSON.parse(init.body as string)
}

beforeEach(() => {
  vi.clearAllMocks()
  apiFetch.mockResolvedValue({})
})

describe('lecturas del supervisor', () => {
  it('la lista de contratos sin filtros pide la ruta limpia, con copia local', async () => {
    await servicio.getContratos()

    expect(apiFetch).toHaveBeenCalledWith('/api/contratos')
    expect(conCopiaLocal).toHaveBeenCalledWith('/api/contratos', expect.any(Function))
  })

  it('filtra por supervisor y estado, y la copia se guarda por esa misma consulta', async () => {
    await servicio.getContratos(7, 'ACTIVO')

    // La clave de la copia tiene que llevar el filtro: si fuera la ruta sin
    // él, sin red se le mostrarían al supervisor los contratos de todos.
    expect(apiFetch).toHaveBeenCalledWith('/api/contratos?supervisorId=7&estado=ACTIVO')
    expect(conCopiaLocal).toHaveBeenCalledWith('/api/contratos?supervisorId=7&estado=ACTIVO', expect.any(Function))
  })

  it('un supervisor con id 0 sigue siendo un filtro, no «sin filtro»', async () => {
    await servicio.getContratos(0)

    expect(apiFetch).toHaveBeenCalledWith('/api/contratos?supervisorId=0')
  })

  it('el acuerdo de entregas y los contactos SST se leen también sin red', async () => {
    await servicio.obtenerEntregasAcordadas(4)
    await servicio.obtenerContactosSstAmbiental(4)

    expect(conCopiaLocal).toHaveBeenCalledWith('/api/contratos/4/entregas-acordadas', expect.any(Function))
    expect(conCopiaLocal).toHaveBeenCalledWith('/api/contratos/4/contactos-sst-ambiental', expect.any(Function))
  })

  it('la ficha, el SECOP y la solicitud de pedido van a sus rutas', async () => {
    await servicio.getContrato(3)
    await servicio.verificarEnSecop(3)
    await servicio.obtenerSolicitudDePedido(3)

    expect(apiFetch.mock.calls.map((c) => c[0])).toEqual([
      '/api/contratos/3',
      '/api/contratos/3/secop',
      '/api/contratos/3/solicitud-pedido',
    ])
  })
})

describe('escrituras sobre el contrato', () => {
  it('crear y corregir mandan el contrato completo con POST y PUT', async () => {
    const datos = { numeroContrato: 'CO1.PCCNTR.1' } as never
    await servicio.crearContrato(datos)
    await servicio.actualizarContrato(9, datos)

    expect(apiFetch.mock.calls[0][0]).toBe('/api/contratos')
    expect(apiFetch.mock.calls[0][1]).toMatchObject({ method: 'POST' })
    expect(apiFetch.mock.calls[1][0]).toBe('/api/contratos/9')
    expect(apiFetch.mock.calls[1][1]).toMatchObject({ method: 'PUT' })
    expect(cuerpo(1)).toEqual({ numeroContrato: 'CO1.PCCNTR.1' })
  })

  it('cambiar el estado manda solo el estado nuevo', async () => {
    await servicio.cambiarEstadoContrato(5, 'ACTIVO')

    expect(apiFetch.mock.calls[0][0]).toBe('/api/contratos/5/estado')
    expect(apiFetch.mock.calls[0][1]).toMatchObject({ method: 'PATCH' })
    expect(cuerpo()).toEqual({ estado: 'ACTIVO' })
  })

  it('asignar supervisor manda su id; invitarlo manda el correo a la ruta de invitación', async () => {
    await servicio.asignarSupervisor(5, 12)
    await servicio.invitarSupervisor(5, { correo: 'supervisor@sena.edu.co' } as never)

    expect(apiFetch.mock.calls[0][0]).toBe('/api/contratos/5/supervisor')
    expect(cuerpo(0)).toEqual({ supervisorId: 12 })
    expect(apiFetch.mock.calls[1][0]).toBe('/api/contratos/5/supervisor/invitacion')
    expect(apiFetch.mock.calls[1][1]).toMatchObject({ method: 'POST' })
    expect(cuerpo(1)).toEqual({ correo: 'supervisor@sena.edu.co' })
  })

  it('guardar la solicitud de pedido reemplaza la lista entera con PUT', async () => {
    const items = [{ descripcion: 'Silla', unidad: 'und', cantidad: 2, valorUnitario: 10 }] as never
    await servicio.guardarSolicitudDePedido(2, items)

    expect(apiFetch.mock.calls[0][0]).toBe('/api/contratos/2/solicitud-pedido')
    expect(apiFetch.mock.calls[0][1]).toMatchObject({ method: 'PUT' })
    expect(cuerpo()).toEqual({ items })
  })

  it('leer el estudio previo sube el archivo como formulario, sin JSON', async () => {
    const archivo = new File(['x'], 'estudio.pdf', { type: 'application/pdf' })
    await servicio.leerContactosDelEstudioPrevio(8, archivo)

    const [ruta, init] = apiFetch.mock.calls[0] as [string, RequestInit]
    expect(ruta).toBe('/api/contratos/8/contactos-sst-ambiental/lectura')
    expect(init.method).toBe('POST')
    expect(init.body).toBeInstanceOf(FormData)
    expect((init.body as FormData).get('archivo')).toBe(archivo)
  })

  it('completar el contacto del contratista lo pide al SECOP con POST', async () => {
    await servicio.completarContactoDelContratista(6)

    expect(apiFetch).toHaveBeenCalledWith('/api/contratos/6/contacto-contratista/desde-secop', { method: 'POST' })
  })
})

describe('descarga de la solicitud de pedido', () => {
  it('nombra el Excel con el número del contrato y sin caracteres que rompan la ruta', async () => {
    const blob = new Blob(['xlsx'])
    apiFetchBlob.mockResolvedValue(blob)
    guardarArchivo.mockResolvedValue('guardado')

    const resultado = await servicio.descargarSolicitudDePedido(1, 'CO1.PCCNTR/77 88:99')

    expect(apiFetchBlob).toHaveBeenCalledWith('/api/contratos/1/solicitud-pedido/archivo')
    expect(guardarArchivo).toHaveBeenCalledWith(blob, 'Solicitud de pedido CO1.PCCNTR_77_88_99.xlsx')
    expect(resultado).toBe('guardado')
  })
})

describe('guardar sin red (ADR-015)', () => {
  const entregas = [{ fecha: '2026-11-10', descripcion: 'Primera entrega' }]

  it('con red, las entregas acordadas devuelven lo que respondió el servidor', async () => {
    const respuesta = { entregas: [{ numero: 1, ...entregas[0] }], inicioDelContrato: null, finDelContrato: null }
    enviarOEncolar.mockResolvedValue({ enCola: false, respuesta })

    const resultado = await servicio.guardarEntregasAcordadas(4, entregas)

    expect(enviarOEncolar).toHaveBeenCalledWith({ tipo: 'entregas-acordadas', contratoId: 4, entregas })
    expect(resultado).toBe(respuesta)
    expect(aplicarCambiosPendientes).not.toHaveBeenCalled()
  })

  it('sin red, las entregas quedan marcadas como pendientes y conservan el plazo de la última lectura', async () => {
    enviarOEncolar.mockResolvedValue({ enCola: true, cambio: { id: 1 } })
    leerDeLaCopia.mockResolvedValue({ inicioDelContrato: '2026-10-01', finDelContrato: '2026-12-31' })

    const resultado = await servicio.guardarEntregasAcordadas(4, entregas)

    // Sin el plazo, la pantalla ofrecería días fuera del contrato justo
    // cuando no hay servidor que lo rechace.
    expect(leerDeLaCopia).toHaveBeenCalledWith('/api/contratos/4/entregas-acordadas')
    expect(aplicarCambiosPendientes).toHaveBeenCalledWith('/api/contratos/4/entregas-acordadas', {
      entregas: [],
      inicioDelContrato: '2026-10-01',
      finDelContrato: '2026-12-31',
    })
    expect(resultado.pendienteDeEnviar).toBe(true)
  })

  it('sin red y sin ninguna lectura previa, el plazo queda vacío en vez de reventar', async () => {
    enviarOEncolar.mockResolvedValue({ enCola: true, cambio: { id: 1 } })
    leerDeLaCopia.mockResolvedValue(null)

    await servicio.guardarEntregasAcordadas(4, entregas)

    expect(aplicarCambiosPendientes).toHaveBeenCalledWith('/api/contratos/4/entregas-acordadas', {
      entregas: [],
      inicioDelContrato: null,
      finDelContrato: null,
    })
  })

  it('los contactos SST y ambiental siguen el mismo camino: servidor con red, cola sin ella', async () => {
    const contactos = [{ rol: 'SST', nombre: 'Ana', correo: 'ana@x.co' }] as never
    const respuesta = { contactos }
    enviarOEncolar.mockResolvedValueOnce({ enCola: false, respuesta })
    expect(await servicio.guardarContactosSstAmbiental(4, contactos)).toBe(respuesta)

    enviarOEncolar.mockResolvedValueOnce({ enCola: true, cambio: { id: 2 } })
    const sinRed = await servicio.guardarContactosSstAmbiental(4, contactos)

    expect(enviarOEncolar).toHaveBeenLastCalledWith({ tipo: 'contactos-sst-ambiental', contratoId: 4, contactos })
    expect(aplicarCambiosPendientes).toHaveBeenCalledWith('/api/contratos/4/contactos-sst-ambiental', {
      contactos: [],
    })
    expect(sinRed.pendienteDeEnviar).toBe(true)
  })
})
