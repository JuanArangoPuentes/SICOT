import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buscarActualizacion, esMasNueva, reiniciarParaTerminar, type EstadoDeActualizacion } from './autoactualizacion'

// El entorno y los plugins de Tauri se sustituyen: en jsdom no hay WebView, y
// lo que se prueba es qué se le cuenta al supervisor en cada caso, no Tauri.
const entorno = vi.hoisted(() => ({ empaquetada: false, windows: true }))
vi.mock('./entorno', () => ({
  enAplicacionEmpaquetada: () => entorno.empaquetada,
  enWindows: () => entorno.windows,
}))

const updater = vi.hoisted(() => ({ check: vi.fn() }))
vi.mock('@tauri-apps/plugin-updater', () => ({ check: updater.check }))

const proceso = vi.hoisted(() => ({ relaunch: vi.fn() }))
vi.mock('@tauri-apps/plugin-process', () => ({ relaunch: proceso.relaunch }))

/** Corre la búsqueda y devuelve, en orden, todo lo que se le fue contando a la pantalla. */
async function estados(): Promise<EstadoDeActualizacion[]> {
  const vistos: EstadoDeActualizacion[] = []
  await buscarActualizacion((estado) => vistos.push(estado))
  return vistos
}

// La comparación de versiones es donde está el error que de verdad cuesta: si
// se compara como texto, «0.10.0» es menor que «0.9.0» y el aviso de
// actualización deja de salir justo cuando el proyecto pasa de la 0.9.
describe('esMasNueva', () => {
  it('reconoce una versión posterior', () => {
    expect(esMasNueva('0.9.1', '0.9.0')).toBe(true)
    expect(esMasNueva('0.10.0', '0.9.0')).toBe(true)
    expect(esMasNueva('1.0.0', '0.9.9')).toBe(true)
  })

  it('no avisa cuando ya está al día o es anterior', () => {
    expect(esMasNueva('0.9.0', '0.9.0')).toBe(false)
    expect(esMasNueva('0.8.0', '0.9.0')).toBe(false)
    expect(esMasNueva('0.9.0', '0.10.0')).toBe(false)
  })

  it('admite la «v» de la etiqueta de GitHub', () => {
    expect(esMasNueva('v0.9.1', '0.9.0')).toBe(true)
    expect(esMasNueva('v0.9.0', 'v0.9.0')).toBe(false)
  })

  it('completa con ceros lo que no está escrito', () => {
    expect(esMasNueva('0.9', '0.9.0')).toBe(false)
    expect(esMasNueva('0.9.1', '0.9')).toBe(true)
    expect(esMasNueva('1', '0.9.9')).toBe(true)
  })

  it('no avisa cuando alguna versión no se entiende', () => {
    // Un descriptor servido a medias, o un `latest.json` de otra cosa: callar
    // es lo correcto. Mandar a descargar algo que no hace falta gasta el
    // tiempo de un supervisor y la credibilidad del aviso.
    expect(esMasNueva('', '0.9.0')).toBe(false)
    expect(esMasNueva('0.9.1-beta', '0.9.0')).toBe(false)
    expect(esMasNueva('última', '0.9.0')).toBe(false)
    expect(esMasNueva('0.9.1', 'desconocida')).toBe(false)
  })
})

describe('buscarActualizacion', () => {
  beforeEach(() => {
    entorno.empaquetada = false
    entorno.windows = true
    updater.check.mockReset()
    proceso.relaunch.mockReset()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('en el navegador no hace nada: nginx ya sirve la versión del servidor', async () => {
    const fetchEspia = vi.fn()
    vi.stubGlobal('fetch', fetchEspia)

    expect(await estados()).toEqual([{ fase: 'al-dia' }])
    expect(fetchEspia).not.toHaveBeenCalled()
    expect(updater.check).not.toHaveBeenCalled()
  })

  describe('en Android, Mac y Linux', () => {
    beforeEach(() => {
      entorno.empaquetada = true
      entorno.windows = false
    })

    it('avisa de la versión nueva y no intenta instalarla', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ tag_name: 'v999.0.0' }))))

      expect(await estados()).toEqual([{ fase: 'hay-que-bajarla', version: '999.0.0' }])
      expect(updater.check).not.toHaveBeenCalled()
    })

    it('calla si la publicada no es posterior a la instalada', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ tag_name: 'v0.0.1' }))))

      expect(await estados()).toEqual([{ fase: 'al-dia' }])
    })

    it('calla si el descriptor no trae una versión legible', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ tag_name: 12 }))))

      expect(await estados()).toEqual([{ fase: 'al-dia' }])
    })

    it('calla si GitHub responde con error', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('no está', { status: 404 })))

      expect(await estados()).toEqual([{ fase: 'al-dia' }])
    })

    it('calla sin conexión: un supervisor en una bodega sin señal no tiene nada que hacer con ese aviso', async () => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

      expect(await estados()).toEqual([{ fase: 'al-dia' }])
    })
  })

  describe('en Windows', () => {
    beforeEach(() => {
      entorno.empaquetada = true
    })

    it('calla cuando no hay versión nueva', async () => {
      updater.check.mockResolvedValue(null)

      expect(await estados()).toEqual([{ fase: 'al-dia' }])
    })

    it('calla sin conexión, igual que en Android', async () => {
      // Hasta el 21-12-2026 este caso mostraba «No se pudo actualizar» cada vez
      // que se abría la aplicación sin Internet, aunque no hubiera ninguna
      // versión nueva. Sin el arreglo, esta prueba ve un estado `fallo`.
      const consola = vi.spyOn(console, 'warn').mockImplementation(() => {})
      updater.check.mockRejectedValue(new Error('error sending request for url'))

      expect(await estados()).toEqual([{ fase: 'al-dia' }])
      expect(consola).toHaveBeenCalledOnce()
    })

    it('cuenta la descarga con su porcentaje y termina en instalada', async () => {
      updater.check.mockResolvedValue({
        version: '9.9.9',
        downloadAndInstall: async (alProgresar: (evento: unknown) => void) => {
          alProgresar({ event: 'Started', data: { contentLength: 200 } })
          alProgresar({ event: 'Progress', data: { chunkLength: 50 } })
          alProgresar({ event: 'Progress', data: { chunkLength: 150 } })
          alProgresar({ event: 'Finished' })
        },
      })

      expect(await estados()).toEqual([
        { fase: 'descargando', version: '9.9.9', porcentaje: null },
        { fase: 'descargando', version: '9.9.9', porcentaje: 25 },
        { fase: 'descargando', version: '9.9.9', porcentaje: 100 },
        { fase: 'instalada', version: '9.9.9' },
      ])
    })

    it('sin tamaño conocido no inventa un porcentaje', async () => {
      updater.check.mockResolvedValue({
        version: '9.9.9',
        downloadAndInstall: async (alProgresar: (evento: unknown) => void) => {
          alProgresar({ event: 'Started', data: {} })
          alProgresar({ event: 'Progress', data: { chunkLength: 50 } })
        },
      })

      const vistos = await estados()
      expect(vistos[1]).toEqual({ fase: 'descargando', version: '9.9.9', porcentaje: null })
      expect(vistos.at(-1)).toEqual({ fase: 'instalada', version: '9.9.9' })
    })

    it('si la instalación falla lo dice, con la versión que no se pudo poner', async () => {
      updater.check.mockResolvedValue({
        version: '9.9.9',
        downloadAndInstall: () => Promise.reject(new Error('la firma no coincide')),
      })

      expect((await estados()).at(-1)).toEqual({ fase: 'fallo', version: '9.9.9', motivo: 'la firma no coincide' })
    })

    it('un fallo que no es un Error también llega como texto', async () => {
      updater.check.mockResolvedValue({
        version: '9.9.9',
        downloadAndInstall: () => Promise.reject('disco lleno'),
      })

      expect((await estados()).at(-1)).toEqual({ fase: 'fallo', version: '9.9.9', motivo: 'disco lleno' })
    })
  })

  it('reiniciarParaTerminar relanza la aplicación', async () => {
    await reiniciarParaTerminar()

    expect(proceso.relaunch).toHaveBeenCalledOnce()
  })
})
