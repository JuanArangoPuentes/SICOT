import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
// Solo para que la prueba de mutación (Stryker, `related`) cuente este archivo
// entre las pruebas de la cola: cada prueba la vuelve a cargar con import().
import './colaDeCambios'

/**
 * Los reintentos solos de la cola (MDL-152, 31-12-2026): el intervalo de medio
 * minuto, el aviso de que volvió la red y los fallos del servidor que se
 * cuentan antes de apartar un cambio. La prueba de mutación dejaba vivos los
 * cambios en esa parte (la cola estaba en 80,7 %), y es donde un error no se
 * ve en la pantalla: un cambio que sale dos veces, uno que se adelanta a otro
 * o uno que se aparta antes de tiempo.
 *
 * Como en `colaDeCambios.vigilancia.test.ts`, cada prueba carga el módulo de
 * nuevo, porque `vigilarLaCola` se engancha una sola vez por arranque.
 */

type Respuesta = { status: number; cuerpo?: unknown }

function servidor() {
  const estado = {
    conectado: false,
    /** Cada intento de escritura, también los que fallan, en el orden en que llegan. */
    intentos: [] as string[],
    /** Las respuestas que se darán, en orden, a una ruta; vacía, responde 200. */
    guion: new Map<string, Respuesta[]>(),
    /** Si está, las escrituras esperan a que se resuelva antes de responder. */
    retener: null as Promise<void> | null,
  }
  const fetchFalso = vi.fn(async (url: string, init: RequestInit = {}) => {
    if (!estado.conectado) throw new TypeError('Failed to fetch')
    const metodo = (init.method ?? 'GET').toUpperCase()
    const clave = `${metodo} ${new URL(url).pathname}`
    if (metodo !== 'GET') {
      estado.intentos.push(clave)
      if (estado.retener) await estado.retener
    }
    const r = estado.guion.get(clave)?.shift() ?? { status: 200, cuerpo: { id: 0, estado: 'COMPLETADA' } }
    return new Response(JSON.stringify(r.cuerpo ?? { status: r.status, message: `Error ${r.status}` }), {
      status: r.status,
      headers: { 'Content-Type': 'application/json' },
    })
  })
  return { estado, fetchFalso }
}

const fallos = (status: number, veces: number): Respuesta[] =>
  Array.from({ length: veces }, () => ({ status, cuerpo: { status, message: 'Error interno' } }))

describe('los reintentos solos de la cola', () => {
  let red: ReturnType<typeof servidor>
  let anterior: { soltar: () => Promise<void> } | null = null

  async function arrancar({ vigilar = true } = {}) {
    vi.resetModules()
    const cliente = await import('./api/client')
    const copia = await import('./copiaLocal')
    const cola = await import('./colaDeCambios')
    copia.reiniciarCopiaLocalParaPruebas()
    await cola.reiniciarLaColaParaPruebas()
    await cola.colaDe('42')
    cliente.setAuthToken('token-valido')
    if (vigilar) cola.vigilarLaCola()
    anterior = {
      soltar: async () => {
        cliente.setAuthToken(null)
        await cola.reiniciarLaColaParaPruebas()
      },
    }
    // Un cambio que entra con otros esperando dispara un reenvío por su
    // cuenta; sin red falla en el acto, y se le deja terminar antes de seguir
    // para que no se cruce con lo que la prueba hace después.
    const cerrarEn = async (subetapaId: number) => {
      await cola.enviarOEncolar({
        tipo: 'estado-subetapa',
        contratoId: 1,
        subetapaId,
        codigo: `2.${subetapaId - 20}`,
        estado: 'COMPLETADA',
      })
      await vi.advanceTimersByTimeAsync(0)
    }
    return { cliente, cola, cerrarEn }
  }

  beforeEach(() => {
    red = servidor()
    vi.stubGlobal('fetch', red.fetchFalso)
    vi.useFakeTimers()
  })

  afterEach(async () => {
    await anterior?.soltar()
    anterior = null
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('engancharse dos veces no duplica el intervalo: sigue siendo cada medio minuto', async () => {
    const { cola, cerrarEn } = await arrancar()
    await vi.advanceTimersByTimeAsync(15_000)
    // Una segunda llamada, a destiempo: si enganchara otro intervalo, habría
    // un reintento a los 45 s además del de los 60 s.
    cola.vigilarLaCola()
    await vi.advanceTimersByTimeAsync(16_000)

    await cerrarEn(22)
    red.estado.conectado = true
    await vi.advanceTimersByTimeAsync(14_000)
    expect(red.estado.intentos).toEqual([])

    await vi.advanceTimersByTimeAsync(15_000)
    expect(red.estado.intentos).toEqual(['PATCH /api/subetapas/22/estado'])
  })

  it('con un envío lento en curso, ni el intervalo ni otro aviso de red lo mandan dos veces', async () => {
    const { cola, cerrarEn } = await arrancar()
    await cerrarEn(22)
    await cerrarEn(23)
    let soltar!: () => void
    red.estado.retener = new Promise<void>((r) => (soltar = r))

    red.estado.conectado = true
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(30_000)
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(0)
    expect(red.estado.intentos).toEqual(['PATCH /api/subetapas/22/estado'])

    red.estado.retener = null
    soltar()
    await vi.advanceTimersByTimeAsync(0)

    expect(red.estado.intentos).toEqual(['PATCH /api/subetapas/22/estado', 'PATCH /api/subetapas/23/estado'])
    expect(cola.cambiosDeLaCola()).toHaveLength(0)
  })

  it('un fallo del servidor se reintenta en el siguiente medio minuto sin que el de detrás se adelante', async () => {
    const { cola, cerrarEn } = await arrancar()
    await cerrarEn(22)
    await cerrarEn(23)
    red.estado.guion.set('PATCH /api/subetapas/22/estado', fallos(500, 1))

    red.estado.conectado = true
    await vi.advanceTimersByTimeAsync(30_000)
    expect(red.estado.intentos).toEqual(['PATCH /api/subetapas/22/estado'])
    expect(cola.cambiosDeLaCola().map((c) => [c.estado, c.intentosFallidos])).toEqual([
      ['pendiente', 1],
      ['pendiente', 0],
    ])

    await vi.advanceTimersByTimeAsync(30_000)
    expect(red.estado.intentos).toEqual([
      'PATCH /api/subetapas/22/estado',
      'PATCH /api/subetapas/22/estado',
      'PATCH /api/subetapas/23/estado',
    ])
    expect(cola.cambiosDeLaCola()).toHaveLength(0)
  })

  it('al tercer fallo seguido lo aparta con el motivo del servidor, y entonces sale el de detrás', async () => {
    const { cola, cerrarEn } = await arrancar()
    await cerrarEn(22)
    await cerrarEn(23)
    red.estado.guion.set('PATCH /api/subetapas/22/estado', fallos(500, 3))

    red.estado.conectado = true
    await vi.advanceTimersByTimeAsync(60_000)
    expect(cola.cambiosDeLaCola()[0]).toMatchObject({ estado: 'pendiente', intentosFallidos: 2 })
    expect(red.estado.intentos).not.toContain('PATCH /api/subetapas/23/estado')

    await vi.advanceTimersByTimeAsync(30_000)
    expect(red.estado.intentos).toEqual([
      'PATCH /api/subetapas/22/estado',
      'PATCH /api/subetapas/22/estado',
      'PATCH /api/subetapas/22/estado',
      'PATCH /api/subetapas/23/estado',
    ])
    expect(cola.cambiosDeLaCola()).toEqual([
      expect.objectContaining({ estado: 'rechazado', motivo: 'Error interno', intentosFallidos: 3 }),
    ])

    // Apartado ya no se reintenta solo: espera a que el supervisor decida.
    await vi.advanceTimersByTimeAsync(90_000)
    expect(red.estado.intentos).toHaveLength(4)
  })

  it('demasiadas solicitudes cuenta como un fallo del servidor: espera y reintenta', async () => {
    const { cola, cerrarEn } = await arrancar()
    await cerrarEn(22)
    red.estado.guion.set('PATCH /api/subetapas/22/estado', fallos(429, 1))

    red.estado.conectado = true
    await vi.advanceTimersByTimeAsync(30_000)
    expect(cola.cambiosDeLaCola()[0]).toMatchObject({ estado: 'pendiente', intentosFallidos: 1 })

    await vi.advanceTimersByTimeAsync(30_000)
    expect(red.estado.intentos).toHaveLength(2)
    expect(cola.cambiosDeLaCola()).toHaveLength(0)
  })

  it('los fallos contados se guardan en el equipo: volver a entrar no reinicia la cuenta', async () => {
    const { cola, cerrarEn } = await arrancar({ vigilar: false })
    await cerrarEn(22)
    red.estado.guion.set('PATCH /api/subetapas/22/estado', fallos(500, 3))
    red.estado.conectado = true
    expect((await cola.reenviarLaCola()).detenido).toBe('servidor')
    expect((await cola.reenviarLaCola()).detenido).toBe('servidor')

    // Otra sesión lee lo guardado: el cambio espera aprobación, con sus dos fallos.
    await cola.colaDe(null)
    await cola.colaDe('42')
    expect(cola.cambiosDeLaCola()[0].intentosFallidos).toBe(2)

    const resultado = await cola.enviarCambiosAprobados(cola.cambiosDeLaCola().map((c) => c.id))
    expect(resultado.rechazados).toBe(1)
    expect(cola.cambiosDeLaCola()[0].estado).toBe('rechazado')
  })

  it('«Volver a intentar» empieza la cuenta de cero: un solo fallo más no lo aparta', async () => {
    const { cola, cerrarEn } = await arrancar({ vigilar: false })
    await cerrarEn(22)
    red.estado.guion.set('PATCH /api/subetapas/22/estado', fallos(500, 4))
    red.estado.conectado = true
    await cola.reenviarLaCola()
    await cola.reenviarLaCola()
    await cola.reenviarLaCola()
    expect(cola.cambiosDeLaCola()[0].estado).toBe('rechazado')

    await cola.reintentarCambio(cola.cambiosDeLaCola()[0].id)
    await vi.advanceTimersByTimeAsync(0)

    expect(red.estado.intentos).toHaveLength(4)
    expect(cola.cambiosDeLaCola()[0]).toMatchObject({ estado: 'pendiente', intentosFallidos: 1 })
  })

  it('con la cola vacía el intervalo no despierta a nadie', async () => {
    const { cola } = await arrancar()
    const avisos = vi.fn()
    cola.alCambiarLaCola(avisos)
    red.estado.conectado = true

    await vi.advanceTimersByTimeAsync(90_000)

    expect(red.fetchFalso).not.toHaveBeenCalled()
    expect(avisos).not.toHaveBeenCalled()
  })

  it('un corte del camino no gasta intentos: es falta de red, no un fallo del servidor', async () => {
    const { cola, cerrarEn } = await arrancar()
    await cerrarEn(22)
    // Un 524 del intermediario, sin el JSON del backend.
    red.fetchFalso.mockImplementationOnce(async (url: string) => {
      red.estado.intentos.push(`PATCH ${new URL(url).pathname}`)
      return new Response('<html>timeout</html>', { status: 524 })
    })
    red.estado.conectado = true

    await vi.advanceTimersByTimeAsync(30_000)
    expect(cola.cambiosDeLaCola()[0]).toMatchObject({ estado: 'pendiente', intentosFallidos: 0 })

    await vi.advanceTimersByTimeAsync(30_000)
    expect(red.estado.intentos).toHaveLength(2)
    expect(cola.cambiosDeLaCola()).toHaveLength(0)
  })
  it('un cambio descartado mientras se enviaba no vuelve a la cola si el servidor falla', async () => {
    const { cola, cerrarEn } = await arrancar({ vigilar: false })
    await cerrarEn(22)
    await cerrarEn(23)
    red.estado.guion.set('PATCH /api/subetapas/22/estado', fallos(500, 1))
    let soltar!: () => void
    red.estado.retener = new Promise<void>((r) => (soltar = r))
    red.estado.conectado = true

    const envio = cola.reenviarLaCola()
    await vi.advanceTimersByTimeAsync(0)
    expect(red.estado.intentos).toHaveLength(1)
    // El supervisor lo descarta mientras el servidor tarda en responder.
    await cola.descartarCambio(cola.cambiosDeLaCola()[0].id)
    red.estado.retener = null
    soltar()
    await envio

    // Queda solo el de detrás, que no se adelantó al fallo.
    const soloElDeDetras = [expect.objectContaining({ estado: 'pendiente', intentosFallidos: 0 })]
    expect(cola.cambiosDeLaCola()).toEqual(soloElDeDetras)
    expect(red.estado.intentos).toEqual(['PATCH /api/subetapas/22/estado'])
    // Tampoco quedó guardado en el equipo: al volver a entrar no reaparece.
    await cola.colaDe(null)
    await cola.colaDe('42')
    expect(cola.cambiosDeLaCola()).toEqual(soloElDeDetras)
  })

  it('un cambio descartado mientras se enviaba no reaparece como rechazado', async () => {
    const { cola, cerrarEn } = await arrancar({ vigilar: false })
    await cerrarEn(22)
    red.estado.guion.set('PATCH /api/subetapas/22/estado', [{ status: 409, cuerpo: { status: 409, message: 'No' } }])
    let soltar!: () => void
    red.estado.retener = new Promise<void>((r) => (soltar = r))
    red.estado.conectado = true

    const envio = cola.reenviarLaCola()
    await vi.advanceTimersByTimeAsync(0)
    await cola.descartarCambio(cola.cambiosDeLaCola()[0].id)
    red.estado.retener = null
    soltar()
    await envio

    await cola.colaDe(null)
    await cola.colaDe('42')
    expect(cola.cambiosDeLaCola()).toHaveLength(0)
  })
})

