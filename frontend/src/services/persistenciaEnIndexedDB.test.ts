import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Lo que el supervisor hace sin red tiene que sobrevivir a cerrar y volver a
// abrir la aplicación. En el teléfono eso es lo normal: Android cierra la
// aplicación en segundo plano cuando le falta memoria.
//
// Las demás pruebas de la cola y de la copia local corren sin IndexedDB (jsdom
// no lo trae) y usan el almacén en memoria, así que la parte que de verdad
// guarda en el equipo nunca se ejercitaba (MDL-152). Aquí va contra
// fake-indexeddb, que implementa la misma API, y «reiniciar la aplicación» es
// volver a importar el módulo con `vi.resetModules()`: el estado en memoria se
// pierde y la base sigue.

type Cola = typeof import('./colaDeCambios')
type Copia = typeof import('./copiaLocal')

async function abrirLaAplicacion(): Promise<{ cola: Cola; copia: Copia; client: typeof import('./api/client') }> {
  vi.resetModules()
  const client = await import('./api/client')
  client.setAuthToken('token-de-prueba')
  return { cola: await import('./colaDeCambios'), copia: await import('./copiaLocal'), client }
}

const SIN_RED = vi.fn(async () => {
  throw new TypeError('Failed to fetch')
})

beforeEach(() => {
  // Una base nueva por prueba: lo de una no se cuela en la siguiente.
  globalThis.indexedDB = new IDBFactory()
  vi.stubGlobal('fetch', SIN_RED)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('cola de cambios guardada en IndexedDB', () => {
  it('un cambio hecho sin red sigue ahí al volver a abrir la aplicación', async () => {
    const antes = await abrirLaAplicacion()
    await antes.cola.colaDe('7')
    const resultado = await antes.cola.enviarOEncolar({ tipo: 'alerta-leida', contratoId: 3, alertaId: 41 })
    expect(resultado.enCola).toBe(true)

    const despues = await abrirLaAplicacion()
    await despues.cola.colaDe('7')

    expect(despues.cola.cambiosDeLaCola()).toHaveLength(1)
    expect(despues.cola.cambiosDeLaCola()[0]).toMatchObject({
      usuario: '7',
      intencion: { tipo: 'alerta-leida', contratoId: 3, alertaId: 41 },
    })
    expect(await despues.cola.cambiosGuardadosEnEsteEquipo()).toBe(1)
  })

  it('guarda el orden en que se hicieron, que es el orden de envío', async () => {
    const app = await abrirLaAplicacion()
    await app.cola.colaDe('7')
    await app.cola.enviarOEncolar({ tipo: 'alerta-leida', contratoId: 3, alertaId: 1 })
    await app.cola.enviarOEncolar({ tipo: 'alerta-leida', contratoId: 3, alertaId: 2 })
    await app.cola.enviarOEncolar({ tipo: 'alerta-leida', contratoId: 3, alertaId: 3 })

    const otra = await abrirLaAplicacion()
    await otra.cola.colaDe('7')
    const ids = otra.cola.cambiosDeLaCola().map((c) => (c.intencion as { alertaId: number }).alertaId)
    expect(ids).toEqual([1, 2, 3])
  })

  it('la cola de una cuenta no se le muestra a otra que entra en el mismo equipo', async () => {
    const app = await abrirLaAplicacion()
    await app.cola.colaDe('7')
    await app.cola.enviarOEncolar({ tipo: 'alerta-leida', contratoId: 3, alertaId: 41 })

    const otra = await abrirLaAplicacion()
    await otra.cola.colaDe('8')
    expect(otra.cola.cambiosDeLaCola()).toHaveLength(0)
    // Pero sigue guardada: es trabajo de la otra cuenta que no llegó al servidor.
    expect(await otra.cola.cambiosGuardadosEnEsteEquipo()).toBe(1)
  })

  it('descartar un cambio lo borra también del equipo', async () => {
    const app = await abrirLaAplicacion()
    await app.cola.colaDe('7')
    const r = await app.cola.enviarOEncolar({ tipo: 'alerta-leida', contratoId: 3, alertaId: 41 })
    if (!r.enCola) throw new Error('debía quedar en la cola')

    await app.cola.descartarCambio(r.cambio.id)

    const otra = await abrirLaAplicacion()
    await otra.cola.colaDe('7')
    expect(otra.cola.cambiosDeLaCola()).toHaveLength(0)
    expect(await otra.cola.cambiosGuardadosEnEsteEquipo()).toBe(0)
  })
})

describe('copia local guardada en IndexedDB', () => {
  it('lo que se leyó con red se puede ver sin red después de volver a abrir la aplicación', async () => {
    const conRed = await abrirLaAplicacion()
    await conRed.copia.copiaLocalDe('7')
    const leido = await conRed.copia.conCopiaLocal('contrato:3', async () => ({ numero: 'CO1.PCCNTR.1' }))
    expect(leido).toEqual({ numero: 'CO1.PCCNTR.1' })

    const sinRed = await abrirLaAplicacion()
    await sinRed.copia.copiaLocalDe('7')
    const servido = await sinRed.copia.conCopiaLocal('contrato:3', async () => {
      throw new TypeError('Failed to fetch')
    })

    expect(servido).toEqual({ numero: 'CO1.PCCNTR.1' })
    expect(sinRed.copia.estadoDeLaCopia().sirviendoCopia).toBe(true)
  })

  it('cerrar sesión borra la copia del equipo', async () => {
    const app = await abrirLaAplicacion()
    await app.copia.copiaLocalDe('7')
    await app.copia.conCopiaLocal('contrato:3', async () => ({ numero: 'CO1.PCCNTR.1' }))
    await app.copia.copiaLocalDe(null)

    const otra = await abrirLaAplicacion()
    await otra.copia.copiaLocalDe('7')
    expect(await otra.copia.leerDeLaCopia('contrato:3')).toBeNull()
  })
})
