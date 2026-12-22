import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setAuthToken } from './api/client'
import {
  alCambiarLaCola,
  cambiosDeLaCola,
  cambiosGuardadosEnEsteEquipo,
  colaDe,
  describirCambio,
  enviarOEncolar,
  reiniciarLaColaParaPruebas,
  type Cambio,
} from './colaDeCambios'
import { reiniciarCopiaLocalParaPruebas } from './copiaLocal'

/**
 * Lo que rodea a la cola y no tocaban las otras pruebas: cómo se le nombra
 * cada cambio al supervisor, quién se entera cuando la cola cambia, cuántos
 * cambios ve la pantalla de acceso y, sobre todo, cuándo se reintenta solo.
 *
 * El reintento es lo delicado (hallazgo M9 de la revisión del 15-12-2026): lo
 * hecho en esta sesión sale solo al volver la red, pero lo que llega de otra
 * sesión espera a que quien está delante lo apruebe, y el reintento de cada
 * medio minuto no puede saltarse esa espera.
 */

function servidor() {
  const estado = { conectado: false, enviados: [] as string[] }
  const fetchFalso = vi.fn(async (url: string, init: RequestInit = {}) => {
    if (!estado.conectado) throw new TypeError('Failed to fetch')
    const metodo = (init.method ?? 'GET').toUpperCase()
    if (metodo !== 'GET') estado.enviados.push(`${metodo} ${new URL(url).pathname}`)
    return new Response(JSON.stringify({ id: 0, estado: 'COMPLETADA' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  })
  return { estado, fetchFalso }
}

const cerrar = (subetapaId: number, codigo: string) =>
  enviarOEncolar({ tipo: 'estado-subetapa', contratoId: 1, subetapaId, codigo, estado: 'COMPLETADA' })

describe('describirCambio', () => {
  it('nombra cada cambio como lo hizo el supervisor', () => {
    const subetapa = (estado: 'PENDIENTE' | 'EN_CURSO' | 'COMPLETADA') =>
      describirCambio({ tipo: 'estado-subetapa', contratoId: 1, subetapaId: 22, codigo: '2.2', estado })
    expect(subetapa('COMPLETADA')).toBe('Cerrar el sub-paso 2.2')
    expect(subetapa('EN_CURSO')).toBe('Empezar el sub-paso 2.2')
    expect(subetapa('PENDIENTE')).toBe('Devolver el sub-paso 2.2 a pendiente')

    const fecha = { fecha: '2026-11-01', descripcion: 'Primera entrega' }
    expect(describirCambio({ tipo: 'entregas-acordadas', contratoId: 1, entregas: [] })).toBe(
      'Borrar las fechas de entrega acordadas',
    )
    expect(describirCambio({ tipo: 'entregas-acordadas', contratoId: 1, entregas: [fecha] })).toBe(
      'Guardar 1 fecha de entrega acordada',
    )
    expect(describirCambio({ tipo: 'entregas-acordadas', contratoId: 1, entregas: [fecha, fecha] })).toBe(
      'Guardar 2 fechas de entrega acordadas',
    )

    const contacto = { rol: 'SST' as const, nombre: null, correo: 'sst@sena.edu.co' }
    expect(describirCambio({ tipo: 'contactos-sst-ambiental', contratoId: 1, contactos: [] })).toBe(
      'Borrar los contactos de SST y ambiental',
    )
    expect(describirCambio({ tipo: 'contactos-sst-ambiental', contratoId: 1, contactos: [contacto] })).toBe(
      'Guardar 1 contacto de SST y ambiental',
    )
    expect(describirCambio({ tipo: 'contactos-sst-ambiental', contratoId: 1, contactos: [contacto, contacto] })).toBe(
      'Guardar 2 contactos de SST y ambiental',
    )

    expect(describirCambio({ tipo: 'alerta-leida', contratoId: 1, alertaId: 5 })).toBe('Marcar una alerta como leída')
  })
})

describe('la cola alrededor del envío', () => {
  let red: ReturnType<typeof servidor>

  beforeEach(async () => {
    red = servidor()
    vi.stubGlobal('fetch', red.fetchFalso)
    reiniciarCopiaLocalParaPruebas()
    await reiniciarLaColaParaPruebas()
    await colaDe('42')
    setAuthToken('token-valido')
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    setAuthToken(null)
  })

  it('avisa a quien escucha cada vez que la cola cambia, hasta que deja de escuchar', async () => {
    const vistas: Array<readonly Cambio[]> = []
    const dejarDeEscuchar = alCambiarLaCola((lista) => vistas.push(lista))

    await cerrar(22, '2.2')
    expect(vistas.at(-1)).toHaveLength(1)

    dejarDeEscuchar()
    await cerrar(23, '2.3')
    expect(cambiosDeLaCola()).toHaveLength(2)
    expect(vistas.at(-1)).toHaveLength(1)
  })

  it('la pantalla de acceso cuenta lo guardado en el equipo de todas las cuentas', async () => {
    await cerrar(22, '2.2')
    await colaDe('7')
    await cerrar(23, '2.3')

    expect(await cambiosGuardadosEnEsteEquipo()).toBe(2)
    // Cada cuenta ve solo lo suyo.
    expect(cambiosDeLaCola()).toHaveLength(1)
  })
})

/**
 * `vigilarLaCola` se engancha una sola vez por arranque de la aplicación, así
 * que cada prueba carga el módulo de nuevo: con uno compartido, el reloj falso
 * de una prueba se llevaría el intervalo y las siguientes pasarían sin que el
 * reintento llegara a correr.
 */
describe('vigilarLaCola', () => {
  let red: ReturnType<typeof servidor>
  // Lo que se cargó en la prueba en curso: sus oyentes de `online` y su
  // intervalo siguen enganchados a la ventana después, así que al terminar se
  // deja sin sesión y sin nada que enviar para que no respondan en la siguiente.
  let anterior: { soltar: () => Promise<void> } | null = null

  async function arrancar() {
    vi.resetModules()
    const cliente = await import('./api/client')
    const copia = await import('./copiaLocal')
    const cola = await import('./colaDeCambios')
    copia.reiniciarCopiaLocalParaPruebas()
    await cola.reiniciarLaColaParaPruebas()
    await cola.colaDe('42')
    cliente.setAuthToken('token-valido')
    cola.vigilarLaCola()
    anterior = {
      soltar: async () => {
        cliente.setAuthToken(null)
        await cola.reiniciarLaColaParaPruebas()
      },
    }
    const cerrarEn = (subetapaId: number, codigo: string) =>
      cola.enviarOEncolar({ tipo: 'estado-subetapa', contratoId: 1, subetapaId, codigo, estado: 'COMPLETADA' })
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

  it('cada medio minuto reenvía lo hecho en esta sesión en cuanto hay red', async () => {
    const { cola, cerrarEn } = await arrancar()
    await cerrarEn(22, '2.2')

    red.estado.conectado = true
    await vi.advanceTimersByTimeAsync(29_000)
    expect(red.estado.enviados).toEqual([])
    await vi.advanceTimersByTimeAsync(1_000)

    expect(red.estado.enviados).toEqual(['PATCH /api/subetapas/22/estado'])
    expect(cola.cambiosDeLaCola()).toHaveLength(0)
  })

  it('al volver la red reenvía sin esperar al siguiente intento', async () => {
    const { cerrarEn } = await arrancar()
    await cerrarEn(22, '2.2')

    red.estado.conectado = true
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(0)

    expect(red.estado.enviados).toEqual(['PATCH /api/subetapas/22/estado'])
  })

  it('lo que llega de otra sesión no sale solo: espera a que el supervisor lo apruebe', async () => {
    const { cola, cerrarEn } = await arrancar()
    await cerrarEn(22, '2.2')
    // Salir y volver a entrar es otra sesión: lo guardado pasa a esperar aprobación.
    await cola.colaDe(null)
    await cola.colaDe('42')

    red.estado.conectado = true
    await vi.advanceTimersByTimeAsync(90_000)

    expect(red.estado.enviados).toEqual([])
    expect(cola.cambiosDeLaCola()).toHaveLength(1)

    // Con su aprobación sí sale: el reintento no estaba roto, estaba esperando.
    await cola.enviarCambiosAprobados(cola.cambiosDeLaCola().map((c) => c.id))
    expect(red.estado.enviados).toEqual(['PATCH /api/subetapas/22/estado'])
  })

  it('sin sesión con el servidor no intenta nada', async () => {
    const { cliente, cerrarEn } = await arrancar()
    await cerrarEn(22, '2.2')
    cliente.setAuthToken(null)

    red.estado.conectado = true
    await vi.advanceTimersByTimeAsync(90_000)

    expect(red.estado.enviados).toEqual([])
  })
})
