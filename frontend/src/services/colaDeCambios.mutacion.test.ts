import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setAuthToken } from './api/client'
import {
  aplicarCambiosPendientes,
  cambiosDeLaCola,
  colaDe,
  enviarCambiosAprobados,
  enviarOEncolar,
  esperaAprobacion,
  hayCambiosSinAprobar,
  reenviarLaCola,
  reiniciarLaColaParaPruebas,
} from './colaDeCambios'
import { copiaLocalDe, reiniciarCopiaLocalParaPruebas } from './copiaLocal'
import type { AlertaResponse } from './api/types'

/**
 * Lo que la prueba de mutación (Stryker, 30-12-2026) encontró sin vigilar en
 * la cola de cambios sin red. Cada caso cierra mutantes que sobrevivían y que,
 * en el código, dejarían pasar un error de verdad: ver o enviar la cola de
 * otra cuenta, dar por aprobado lo que nadie aprobó, descartar en silencio un
 * cambio que el servidor rechazó, o pintar un cambio pendiente sobre la
 * lectura de otro contrato.
 */

type Peticion = { metodo: string; ruta: string }

function servidorFalso() {
  const estado = {
    conectado: true,
    peticiones: [] as Peticion[],
    forzar: new Map<string, number>(),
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
    estado.peticiones.push({ metodo, ruta })
    const forzada = estado.forzar.get(`${metodo} ${ruta}`)
    if (forzada) return json(forzada, { status: forzada, message: 'No' })
    if (metodo === 'PATCH') return json(200, {})
    return json(404, { status: 404, message: 'No existe' })
  })
  return { estado, fetchFalso }
}

const enviadas = (s: ReturnType<typeof servidorFalso>['estado']) =>
  s.peticiones.filter((p) => p.metodo !== 'GET').map((p) => `${p.metodo} ${p.ruta}`)

describe('colaDeCambios: lo que encontró la prueba de mutación', () => {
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
    vi.unstubAllGlobals()
    setAuthToken(null)
  })

  const cerrar = (subetapaId: number, codigo: string, contratoId = 1) =>
    enviarOEncolar({ tipo: 'estado-subetapa', contratoId, subetapaId, codigo, estado: 'COMPLETADA' })

  it('otra cuenta no ve ni envía la cola de la anterior, y al volver la primera lo suyo pide aprobación', async () => {
    servidor.estado.conectado = false
    await cerrar(22, '2.2')
    const [cambio] = cambiosDeLaCola()
    expect(esperaAprobacion(cambio.id)).toBe(false)

    await colaDe('77')
    expect(cambiosDeLaCola()).toHaveLength(0)
    servidor.estado.conectado = true
    expect(await reenviarLaCola()).toEqual({ enviados: 0, rechazados: 0, detenido: null })
    expect(enviadas(servidor.estado)).toEqual([])

    await colaDe(null)
    expect(cambiosDeLaCola()).toHaveLength(0)

    await colaDe('42')
    expect(cambiosDeLaCola()).toHaveLength(1)
    // Lo hizo otra sesión: ya no sale solo.
    expect(esperaAprobacion(cambio.id)).toBe(true)
    expect(hayCambiosSinAprobar()).toBe(true)
    expect((await reenviarLaCola()).detenido).toBe('sin-confirmar')
  })

  it('la misma cuenta que se retoma conserva lo que ya estaba aprobado', async () => {
    servidor.estado.conectado = false
    await cerrar(22, '2.2')
    const [cambio] = cambiosDeLaCola()
    await colaDe('42')
    expect(esperaAprobacion(cambio.id)).toBe(false)
    expect(hayCambiosSinAprobar()).toBe(false)
  })

  it('aprobar un número que no está en la cola no aprueba los que sí están', async () => {
    servidor.estado.conectado = false
    await cerrar(22, '2.2')
    const [cambio] = cambiosDeLaCola()
    await colaDe('77')
    await colaDe('42')
    servidor.estado.conectado = true

    const r = await enviarCambiosAprobados([cambio.id + 1000])
    expect(r.detenido).toBe('sin-confirmar')
    expect(enviadas(servidor.estado)).toEqual([])
    expect(esperaAprobacion(cambio.id + 1000)).toBe(false)
  })

  it('un cambio rechazado no espera aprobación ni cuenta como sin aprobar', async () => {
    servidor.estado.conectado = false
    await cerrar(22, '2.2')
    const [cambio] = cambiosDeLaCola()
    servidor.estado.conectado = true
    servidor.estado.forzar.set('PATCH /api/subetapas/22/estado', 400)
    await reenviarLaCola()

    expect(cambiosDeLaCola()[0].estado).toBe('rechazado')
    await colaDe('77')
    await colaDe('42')
    expect(esperaAprobacion(cambio.id)).toBe(false)
    expect(hayCambiosSinAprobar()).toBe(false)
    // Aprobar un rechazado tampoco lo vuelve a mandar: para eso está «Volver a intentar».
    await enviarCambiosAprobados([cambio.id])
    expect(enviadas(servidor.estado)).toEqual(['PATCH /api/subetapas/22/estado'])
  })

  it('sin sesión y sin nada pendiente no dice que se detuvo', async () => {
    setAuthToken(null)
    expect(await reenviarLaCola()).toEqual({ enviados: 0, rechazados: 0, detenido: null })
  })

  it('un 404 al cerrar un sub-paso es un rechazo a la vista; solo en una alerta se da por hecho', async () => {
    servidor.estado.conectado = false
    await cerrar(22, '2.2')
    await enviarOEncolar({ tipo: 'alerta-leida', contratoId: 1, alertaId: 9 })
    servidor.estado.conectado = true
    servidor.estado.forzar.set('PATCH /api/subetapas/22/estado', 404)
    servidor.estado.forzar.set('PATCH /api/alertas/9/leida', 404)

    const r = await reenviarLaCola()
    expect(r.rechazados).toBe(1)
    const quedan = cambiosDeLaCola()
    expect(quedan).toHaveLength(1)
    expect(quedan[0].intencion.tipo).toBe('estado-subetapa')
    expect(quedan[0].estado).toBe('rechazado')
  })

  it('una edición nueva de una lista no reescribe la que el servidor rechazó: va como otro cambio', async () => {
    servidor.estado.conectado = false
    const entregas = (fecha: string) =>
      enviarOEncolar({ tipo: 'entregas-acordadas', contratoId: 1, entregas: [{ fecha, descripcion: 'Sillas' }] })
    await entregas('2026-12-10')
    servidor.estado.conectado = true
    servidor.estado.forzar.set('PUT /api/contratos/1/entregas-acordadas', 400)
    await reenviarLaCola()
    expect(cambiosDeLaCola()[0].estado).toBe('rechazado')

    servidor.estado.conectado = false
    await entregas('2026-12-20')
    const cola = cambiosDeLaCola()
    expect(cola).toHaveLength(2)
    expect(cola.map((c) => c.estado)).toEqual(['rechazado', 'pendiente'])
  })

  describe('lo pendiente encima de una lectura', () => {
    const alerta = (id: number): AlertaResponse =>
      ({ id, contratoId: 12, tipo: 'VENCIMIENTO', prioridad: 'ALTA', mensaje: '', leida: false }) as AlertaResponse

    it('se pinta en la ruta exacta del contrato, también con un número de dos cifras', async () => {
      servidor.estado.conectado = false
      await enviarOEncolar({ tipo: 'alerta-leida', contratoId: 12, alertaId: 5 })

      const vistas = await aplicarCambiosPendientes('/api/contratos/12/alertas', [alerta(5), alerta(6)])
      expect(vistas.map((a) => a.leida)).toEqual([true, false])
      // Otras rutas que solo se parecen no se tocan.
      for (const ruta of ['/api/contratos/12/alertas/5', '/x/api/contratos/12/alertas']) {
        const sinTocar = await aplicarCambiosPendientes(ruta, [alerta(5)])
        expect(sinTocar[0].leida).toBe(false)
      }
    })

    it('las fechas de entrega pendientes se muestran ordenadas y numeradas, solo en su contrato', async () => {
      servidor.estado.conectado = false
      await enviarOEncolar({
        tipo: 'entregas-acordadas',
        contratoId: 12,
        entregas: [
          { fecha: '2026-12-20', descripcion: 'Mesas' },
          { fecha: '2026-12-05', descripcion: 'Sillas' },
          { fecha: '2026-12-12', descripcion: 'Tableros' },
        ],
      })
      const base = { entregas: [], inicioDelContrato: '2026-10-01', finDelContrato: '2026-12-31' }

      const vista = (await aplicarCambiosPendientes('/api/contratos/12/entregas-acordadas', base)) as typeof base & {
        entregas: Array<{ numero: number; fecha: string; descripcion: string }>
        pendienteDeEnviar?: boolean
      }
      expect(vista.entregas).toEqual([
        { numero: 1, fecha: '2026-12-05', descripcion: 'Sillas' },
        { numero: 2, fecha: '2026-12-12', descripcion: 'Tableros' },
        { numero: 3, fecha: '2026-12-20', descripcion: 'Mesas' },
      ])
      expect(vista.pendienteDeEnviar).toBe(true)

      const deOtro = await aplicarCambiosPendientes('/api/contratos/1/entregas-acordadas', base)
      expect(deOtro).toBe(base)
      const parecida = await aplicarCambiosPendientes('/api/contratos/12/entregas-acordadas/1', base)
      expect(parecida).toBe(base)
    })

    it('los contactos pendientes solo en la ruta exacta de su contrato', async () => {
      servidor.estado.conectado = false
      const ana = { rol: 'SST' as const, nombre: 'Ana', correo: 'ana@calco.co' }
      await enviarOEncolar({ tipo: 'contactos-sst-ambiental', contratoId: 12, contactos: [ana] })
      const base = { contactos: [] }

      const vista = (await aplicarCambiosPendientes('/api/contratos/12/contactos-sst-ambiental', base)) as {
        contactos: unknown[]
      }
      expect(vista.contactos).toEqual([ana])
      for (const ruta of [
        '/api/contratos/1/contactos-sst-ambiental',
        '/api/contratos/12/contactos-sst-ambiental/x',
        '/v2/api/contratos/12/contactos-sst-ambiental',
      ]) {
        expect(await aplicarCambiosPendientes(ruta, base)).toBe(base)
      }
    })
  })
})
