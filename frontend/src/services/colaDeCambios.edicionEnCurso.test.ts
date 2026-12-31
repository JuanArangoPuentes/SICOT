import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setAuthToken } from './api/client'
import {
  cambiosDeLaCola,
  colaDe,
  enviarOEncolar,
  reenviarLaCola,
  reiniciarLaColaParaPruebas,
  type Intencion,
} from './colaDeCambios'
import { reiniciarCopiaLocalParaPruebas } from './copiaLocal'

/**
 * El supervisor vuelve a editar una lista mientras la versión anterior de esa
 * misma lista va camino al servidor (MDL-152). Con una red lenta de campo el
 * envío tarda segundos, y en ese rato el pendiente de esa lista sigue en la
 * cola: la edición nueva lo actualiza en vez de apilarse. La respuesta que
 * llega después es la de la versión anterior, y no puede llevarse la nueva.
 */

type Entrega = { fecha: string; descripcion: string }

const VIEJA: Entrega[] = [{ fecha: '2027-02-01', descripcion: 'Primera entrega' }]
const NUEVA: Entrega[] = [...VIEJA, { fecha: '2027-03-01', descripcion: 'Segunda entrega' }]

const guardar = (entregas: Entrega[]): Intencion => ({ tipo: 'entregas-acordadas', contratoId: 1, entregas })

/** Un servidor que guarda la lista de verdad y puede retener la respuesta de cada PUT. */
function servidor() {
  const estado = {
    conectado: false,
    entregas: [] as Entrega[],
    recibidas: [] as Entrega[][],
    /** Fallos que dará a los próximos PUT, en orden; sin ninguno, guarda y responde 200. */
    fallos: [] as number[],
    retener: null as Promise<void> | null,
  }
  const responder = (status: number, cuerpo: unknown) =>
    new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } })
  const fetchFalso = vi.fn(async (_url: string, init: RequestInit = {}) => {
    if (!estado.conectado) throw new TypeError('Failed to fetch')
    if ((init.method ?? 'GET').toUpperCase() === 'GET') return responder(200, { entregas: estado.entregas })
    const { entregas } = JSON.parse(String(init.body)) as { entregas: Entrega[] }
    estado.recibidas.push(entregas)
    if (estado.retener) await estado.retener
    const fallo = estado.fallos.shift()
    if (fallo) return responder(fallo, { status: fallo, message: `Error ${fallo}` })
    estado.entregas = entregas
    return responder(200, { entregas })
  })
  return { estado, fetchFalso }
}

describe('editar una lista mientras se envía su versión anterior', () => {
  let red: ReturnType<typeof servidor>

  beforeEach(async () => {
    red = servidor()
    vi.stubGlobal('fetch', red.fetchFalso)
    reiniciarCopiaLocalParaPruebas()
    await reiniciarLaColaParaPruebas()
    await colaDe('42')
    setAuthToken('token-valido')
  })

  afterEach(async () => {
    setAuthToken(null)
    await reiniciarLaColaParaPruebas()
    vi.unstubAllGlobals()
  })

  /** Deja la versión vieja en camino, guarda la nueva encima y entonces deja responder al servidor. */
  async function editarConLaAnteriorEnCamino(entregas: Entrega[]) {
    await enviarOEncolar(guardar(VIEJA))
    let soltar!: () => void
    red.estado.retener = new Promise<void>((r) => (soltar = r))
    red.estado.conectado = true
    const envio = reenviarLaCola()
    await vi.waitFor(() => expect(red.estado.recibidas).toHaveLength(1))

    const resultado = await enviarOEncolar(guardar(entregas))
    expect(resultado.enCola).toBe(true)
    red.estado.retener = null
    soltar()
    return envio
  }

  it('la edición nueva sale detrás de la anterior y no se pierde con su respuesta', async () => {
    await editarConLaAnteriorEnCamino(NUEVA)

    expect(red.estado.recibidas).toEqual([VIEJA, NUEVA])
    expect(red.estado.entregas).toEqual(NUEVA)
    expect(cambiosDeLaCola()).toHaveLength(0)
  })

  it('si el servidor falla con la anterior, lo que queda esperando es la edición nueva', async () => {
    red.estado.fallos = [500]
    const resultado = await editarConLaAnteriorEnCamino(NUEVA)

    expect(resultado.detenido).toBe('servidor')
    expect(cambiosDeLaCola()).toEqual([
      expect.objectContaining({ estado: 'pendiente', intencion: guardar(NUEVA), intentosFallidos: 0 }),
    ])

    // Guardada también en el equipo, no solo en la pantalla.
    await colaDe(null)
    await colaDe('42')
    expect(cambiosDeLaCola()[0].intencion).toEqual(guardar(NUEVA))
  })

  it('si el servidor rechaza la anterior, la corregida se envía en vez de quedar rechazada con ella', async () => {
    red.estado.fallos = [400]
    await editarConLaAnteriorEnCamino(NUEVA)

    expect(red.estado.recibidas).toEqual([VIEJA, NUEVA])
    expect(red.estado.entregas).toEqual(NUEVA)
    expect(cambiosDeLaCola()).toHaveLength(0)
  })

  it('guardar otra vez lo mismo no lo manda dos veces', async () => {
    await editarConLaAnteriorEnCamino(VIEJA)

    expect(red.estado.recibidas).toEqual([VIEJA])
    expect(cambiosDeLaCola()).toHaveLength(0)
  })

  it('si otra persona cambia la lista entre las dos, la nueva no la pisa: queda a la vista', async () => {
    const deOtro: Entrega[] = [{ fecha: '2027-05-01', descripcion: 'De otra persona' }]
    const original = red.fetchFalso.getMockImplementation()!
    red.fetchFalso.mockImplementation(async (url: string, init: RequestInit = {}) => {
      const respuesta = await original(url, init)
      // Justo después de aplicarse la vieja, otra persona guarda la suya.
      if ((init.method ?? 'GET').toUpperCase() === 'PUT') red.estado.entregas = deOtro
      return respuesta
    })

    const resultado = await editarConLaAnteriorEnCamino(NUEVA)

    expect(resultado.rechazados).toBe(1)
    expect(red.estado.recibidas).toEqual([VIEJA])
    expect(cambiosDeLaCola()).toEqual([
      expect.objectContaining({ estado: 'rechazado', intencion: guardar(NUEVA), enElServidor: { entregas: deOtro } }),
    ])
  })
})
