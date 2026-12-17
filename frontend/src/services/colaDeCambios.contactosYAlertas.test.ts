import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setAuthToken } from './api/client'
import {
  alEnviarCambios,
  cambiosDeLaCola,
  cambiosGuardadosEnEsteEquipo,
  colaDe,
  describirCambio,
  reenviarLaCola,
  reiniciarLaColaParaPruebas,
  reintentarCambio,
  vigilarLaCola,
} from './colaDeCambios'
import { copiaLocalDe, reiniciarCopiaLocalParaPruebas } from './copiaLocal'
import { guardarContactosSstAmbiental, obtenerContactosSstAmbiental } from './contratoService'
import { getAlertasContrato, marcarAlertaLeida } from './alertaService'
import type { AlertaResponse, ContactoDelContrato } from './api/types'

/**
 * La otra mitad de la cola del supervisor: `colaDeCambios.test.ts` la prueba
 * con los sub-pasos y las fechas de entrega. Aquí van los contactos de SST y
 * ambiental (paso 2.2), las alertas marcadas como leídas sin red, cómo se
 * nombra cada cambio en «Cambios sin enviar» y lo que dispara los reintentos.
 */

type Peticion = { metodo: string; ruta: string; cuerpo: unknown }

const ALERTAS: AlertaResponse[] = [
  {
    id: 7,
    contratoId: 1,
    tipo: 'VENCIMIENTO',
    prioridad: 'ALTA',
    mensaje: 'Vence la póliza',
    leida: false,
    fechaCreacion: '2026-12-01T10:00:00Z',
  } as AlertaResponse,
  {
    id: 8,
    contratoId: 1,
    tipo: 'VENCIMIENTO',
    prioridad: 'MEDIA',
    mensaje: 'Falta el acta',
    leida: false,
    fechaCreacion: '2026-12-02T10:00:00Z',
  } as AlertaResponse,
]

const ANA: ContactoDelContrato = { rol: 'SST', nombre: 'Ana Gómez', correo: 'ana@calco.co' }
const LUIS: ContactoDelContrato = { rol: 'AMBIENTAL', nombre: null, correo: 'luis@calco.co' }

function servidorFalso() {
  const estado = {
    conectado: true,
    peticiones: [] as Peticion[],
    contactos: [ANA] as ContactoDelContrato[],
  }
  const json = (status: number, cuerpo?: unknown) =>
    new Response(cuerpo === undefined ? null : JSON.stringify(cuerpo), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })

  const fetchFalso = vi.fn(async (url: string, init: RequestInit = {}) => {
    if (!estado.conectado) throw new TypeError('Failed to fetch')
    const ruta = new URL(url).pathname
    const metodo = (init.method ?? 'GET').toUpperCase()
    const cuerpo = typeof init.body === 'string' ? JSON.parse(init.body) : null
    estado.peticiones.push({ metodo, ruta, cuerpo })

    if (ruta === '/api/contratos/1/contactos-sst-ambiental') {
      if (metodo === 'PUT') estado.contactos = (cuerpo as { contactos: ContactoDelContrato[] }).contactos
      return json(200, { contactos: estado.contactos })
    }
    if (metodo === 'GET' && ruta === '/api/contratos/1/alertas') return json(200, ALERTAS)
    if (metodo === 'PATCH' && ruta === '/api/alertas/7/leida') return json(200, {})
    return json(404, { status: 404, message: 'No existe' })
  })
  return { estado, fetchFalso }
}

const enviadas = (s: ReturnType<typeof servidorFalso>['estado']) =>
  s.peticiones.filter((p) => p.metodo !== 'GET').map((p) => `${p.metodo} ${p.ruta}`)

describe('colaDeCambios: contactos, alertas y reintentos', () => {
  let servidor: ReturnType<typeof servidorFalso>

  beforeEach(async () => {
    servidor = servidorFalso()
    vi.stubGlobal('fetch', servidor.fetchFalso)
    reiniciarCopiaLocalParaPruebas()
    await reiniciarLaColaParaPruebas()
    await copiaLocalDe('42')
    await colaDe('42')
    setAuthToken('token-valido')
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    setAuthToken(null)
  })

  describe('cómo se nombra cada cambio en la lista de pendientes', () => {
    it('un sub-paso dice si se cierra, se empieza o vuelve a pendiente', () => {
      const sub = { tipo: 'estado-subetapa', contratoId: 1, subetapaId: 22, codigo: '2.2' } as const
      expect(describirCambio({ ...sub, estado: 'COMPLETADA' })).toBe('Cerrar el sub-paso 2.2')
      expect(describirCambio({ ...sub, estado: 'EN_CURSO' })).toBe('Empezar el sub-paso 2.2')
      expect(describirCambio({ ...sub, estado: 'PENDIENTE' })).toBe('Devolver el sub-paso 2.2 a pendiente')
    })

    it('las listas cuentan lo que guardan, en singular o plural, y una vacía dice que borra', () => {
      const entrega = { fecha: '2026-12-20', descripcion: 'Primera' }
      const entregas = (n: number) => ({
        tipo: 'entregas-acordadas' as const,
        contratoId: 1,
        entregas: Array.from({ length: n }, () => entrega),
      })
      expect(describirCambio(entregas(0))).toBe('Borrar las fechas de entrega acordadas')
      expect(describirCambio(entregas(1))).toBe('Guardar 1 fecha de entrega acordada')
      expect(describirCambio(entregas(3))).toBe('Guardar 3 fechas de entrega acordadas')

      const contactos = (lista: ContactoDelContrato[]) => ({
        tipo: 'contactos-sst-ambiental' as const,
        contratoId: 1,
        contactos: lista,
      })
      expect(describirCambio(contactos([]))).toBe('Borrar los contactos de SST y ambiental')
      expect(describirCambio(contactos([ANA]))).toBe('Guardar 1 contacto de SST y ambiental')
      expect(describirCambio(contactos([ANA, LUIS]))).toBe('Guardar 2 contactos de SST y ambiental')
    })

    it('una alerta se nombra sin su texto', () => {
      expect(describirCambio({ tipo: 'alerta-leida', contratoId: 1, alertaId: 7 })).toBe('Marcar una alerta como leída')
    })
  })

  describe('contactos de SST y ambiental sin red', () => {
    it('se guardan en el equipo, se ven encima de la copia y salen al volver la red', async () => {
      await obtenerContactosSstAmbiental(1) // con red: queda la copia con Ana
      servidor.estado.conectado = false

      const guardado = await guardarContactosSstAmbiental(1, [ANA, LUIS])
      expect(guardado.contactos).toEqual([ANA, LUIS])
      expect(guardado.pendienteDeEnviar).toBe(true)

      const leido = (await obtenerContactosSstAmbiental(1)) as { contactos: ContactoDelContrato[] } & {
        pendienteDeEnviar?: boolean
      }
      expect(leido.contactos).toEqual([ANA, LUIS])
      expect(leido.pendienteDeEnviar).toBe(true)

      servidor.estado.conectado = true
      const r = await reenviarLaCola()

      expect(r).toEqual({ enviados: 1, rechazados: 0, detenido: null })
      expect(enviadas(servidor.estado)).toEqual(['PUT /api/contratos/1/contactos-sst-ambiental'])
      expect(servidor.estado.contactos).toEqual([ANA, LUIS])
      expect(cambiosDeLaCola()).toHaveLength(0)
    })

    it('si el servidor ya tiene esos contactos, con otras mayúsculas, espacios u orden, no los reenvía', async () => {
      await obtenerContactosSstAmbiental(1)
      servidor.estado.conectado = false
      await guardarContactosSstAmbiental(1, [ANA, LUIS])

      // La respuesta del primer intento se perdió por el camino, pero el
      // servidor sí lo guardó, y lo devuelve normalizado a su manera.
      servidor.estado.contactos = [
        { rol: 'AMBIENTAL', nombre: '', correo: ' LUIS@calco.co ' },
        { rol: 'SST', nombre: ' Ana Gómez ', correo: 'Ana@Calco.co' },
      ]
      servidor.estado.conectado = true
      const r = await reenviarLaCola()

      expect(r.enviados).toBe(1)
      expect(enviadas(servidor.estado)).toEqual([])
      expect(cambiosDeLaCola()).toHaveLength(0)
    })

    it('si otro los cambió mientras tanto, se aparta con lo que hay ahora; reintentar envía la suya', async () => {
      await obtenerContactosSstAmbiental(1)
      servidor.estado.conectado = false
      await guardarContactosSstAmbiental(1, [ANA, LUIS])

      const OTRO: ContactoDelContrato = { rol: 'SST', nombre: 'Pedro', correo: 'pedro@calco.co' }
      servidor.estado.contactos = [OTRO]
      servidor.estado.conectado = true
      const r = await reenviarLaCola()

      expect(r).toEqual({ enviados: 0, rechazados: 1, detenido: null })
      const [apartado] = cambiosDeLaCola()
      expect(apartado.estado).toBe('rechazado')
      expect(apartado.motivo).toMatch(/alguien cambió esta lista en el servidor/)
      expect(apartado.enElServidor).toEqual({ contactos: [OTRO] })
      expect(enviadas(servidor.estado)).toEqual([])

      // «Envíe la mía de todos modos»: la base pasa a ser lo que vio en el servidor.
      await reintentarCambio(apartado.id)
      await reenviarLaCola()

      expect(enviadas(servidor.estado)).toEqual(['PUT /api/contratos/1/contactos-sst-ambiental'])
      expect(servidor.estado.contactos).toEqual([ANA, LUIS])
      expect(cambiosDeLaCola()).toHaveLength(0)
    })
  })

  it('una alerta marcada sin red deja de verse como nueva y el servidor se entera al volver', async () => {
    await getAlertasContrato(1) // con red: queda la copia
    servidor.estado.conectado = false

    await marcarAlertaLeida(7, 1)
    const alertas = await getAlertasContrato(1)

    expect(alertas.find((a) => a.id === 7)?.leida).toBe(true)
    // La otra no se tocó.
    expect(alertas.find((a) => a.id === 8)?.leida).toBe(false)

    servidor.estado.conectado = true
    await reenviarLaCola()
    expect(enviadas(servidor.estado)).toEqual(['PATCH /api/alertas/7/leida'])
  })

  it('sin una cuenta con la que guardarlo, un cambio sin red no se pierde en silencio: falla', async () => {
    await colaDe(null)
    servidor.estado.conectado = false

    await expect(marcarAlertaLeida(7, 1)).rejects.toThrow(
      'No hay una sesión con la que guardar el cambio en este equipo.',
    )
    expect(cambiosDeLaCola()).toHaveLength(0)
  })

  it('la pantalla de acceso cuenta lo guardado de todas las cuentas del equipo', async () => {
    servidor.estado.conectado = false
    await marcarAlertaLeida(7, 1)
    await colaDe('99')
    await marcarAlertaLeida(8, 1)

    expect(cambiosDeLaCola()).toHaveLength(1) // solo lo de la cuenta 99 se ve
    expect(await cambiosGuardadosEnEsteEquipo()).toBe(2)
  })

  it('avisa para volver a leer solo cuando algo llegó al servidor, y deja de avisar al darse de baja', async () => {
    const oyente = vi.fn()
    const baja = alEnviarCambios(oyente)

    servidor.estado.conectado = false
    await marcarAlertaLeida(7, 1)
    await reenviarLaCola() // sigue sin red: nada llegó
    expect(oyente).not.toHaveBeenCalled()

    servidor.estado.conectado = true
    await reenviarLaCola()
    expect(oyente).toHaveBeenCalledTimes(1)

    baja()
    servidor.estado.conectado = false
    await marcarAlertaLeida(7, 1)
    servidor.estado.conectado = true
    await reenviarLaCola()
    expect(oyente).toHaveBeenCalledTimes(1)
  })

  it('reintenta al volver la red y cada medio minuto, pero no sin sesión ni con algo sin aprobar delante', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    vigilarLaCola()
    vigilarLaCola() // una segunda llamada no engancha otros reintentos

    servidor.estado.conectado = false
    await marcarAlertaLeida(7, 1)
    servidor.estado.conectado = true

    // Sin sesión el intervalo no intenta nada.
    setAuthToken(null)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(enviadas(servidor.estado)).toEqual([])

    // Con sesión, el siguiente intervalo lo envía.
    setAuthToken('token-valido')
    await vi.advanceTimersByTimeAsync(30_000)
    await vi.waitFor(() => expect(cambiosDeLaCola()).toHaveLength(0))
    expect(enviadas(servidor.estado)).toEqual(['PATCH /api/alertas/7/leida'])

    // El evento «online» también dispara el envío, una sola vez aunque se
    // haya llamado dos veces a vigilarLaCola.
    servidor.estado.conectado = false
    await marcarAlertaLeida(7, 1)
    servidor.estado.conectado = true
    window.dispatchEvent(new Event('online'))
    await vi.waitFor(() => expect(cambiosDeLaCola()).toHaveLength(0))
    expect(enviadas(servidor.estado)).toEqual(['PATCH /api/alertas/7/leida', 'PATCH /api/alertas/7/leida'])

    // Lo guardado en otra sesión no sale solo: el intervalo ni lo intenta.
    servidor.estado.conectado = false
    await marcarAlertaLeida(7, 1)
    await colaDe('99')
    await colaDe('42') // otra sesión: lo de antes ya no cuenta como aprobado
    servidor.estado.conectado = true
    const antes = servidor.estado.peticiones.length
    await vi.advanceTimersByTimeAsync(30_000)
    expect(servidor.estado.peticiones.length).toBe(antes)
    expect(cambiosDeLaCola()).toHaveLength(1)
  })
})
