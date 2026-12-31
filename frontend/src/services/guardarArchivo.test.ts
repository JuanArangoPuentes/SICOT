import { afterEach, describe, expect, it, vi } from 'vitest'

const save = vi.fn()
const writeFile = vi.fn()
vi.mock('@tauri-apps/plugin-dialog', () => ({ save }))
vi.mock('@tauri-apps/plugin-fs', () => ({ writeFile }))

import { abrirArchivo, ErrorAlGuardar, guardarArchivo } from './guardarArchivo'

// jsdom no implementa dos cosas que el WebView de Android (Chrome 124) sí tiene:
// `Blob.prototype.arrayBuffer` y `URL.createObjectURL`. Se completan aquí, en la
// prueba, para no meter en el código de producción caminos que solo existirían
// para contentar al entorno de pruebas.
if (!Blob.prototype.arrayBuffer) {
  Blob.prototype.arrayBuffer = function (this: Blob) {
    return new Promise<ArrayBuffer>((resolver) => {
      const lector = new FileReader()
      lector.onload = () => resolver(lector.result as ArrayBuffer)
      lector.readAsArrayBuffer(this)
    })
  }
}
if (!('createObjectURL' in URL)) {
  Object.assign(URL, { createObjectURL: () => '', revokeObjectURL: () => {} })
}

const UA_ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 7; wv) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36'

function simularApk() {
  ;(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {}
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(UA_ANDROID)
}

afterEach(() => {
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__
  vi.restoreAllMocks()
  save.mockReset()
  writeFile.mockReset()
})

describe('guardarArchivo', () => {
  it('en el APK abre el «Guardar como» del sistema y escribe los bytes donde el usuario elige', async () => {
    simularApk()
    save.mockResolvedValue('content://com.android.providers.downloads.documents/document/42')
    const pdf = new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], { type: 'application/pdf' })

    const resultado = await guardarArchivo(pdf, 'Acta de Inicio.pdf')

    expect(resultado).toBe('guardado')
    expect(save).toHaveBeenCalledWith({
      defaultPath: 'Acta de Inicio.pdf',
      filters: [{ name: 'Documento PDF', extensions: ['pdf'] }],
    })
    const [destino, bytes] = writeFile.mock.calls[0]
    expect(destino).toBe('content://com.android.providers.downloads.documents/document/42')
    expect(Array.from(bytes as Uint8Array)).toEqual([0x25, 0x50, 0x44, 0x46])
  })

  it('si el usuario cierra el diálogo no escribe nada y no lo trata como error', async () => {
    simularApk()
    save.mockResolvedValue(null)

    await expect(guardarArchivo(new Blob(['x']), 'registros.csv')).resolves.toBe('cancelado')
    expect(writeFile).not.toHaveBeenCalled()
  })

  // Auditoría del 02-10-2026: los plugins rechazan con un texto, y el panel lo
  // tomaba por un fallo pasajero y pedía «intente de nuevo en un momento».
  it('si el teléfono no deja escribir, lo dice con el motivo del sistema', async () => {
    simularApk()
    save.mockResolvedValue('content://descargas/42')
    writeFile.mockRejectedValue('No queda espacio en el dispositivo')

    const intento = guardarArchivo(new Blob(['x']), 'acta.pdf')

    await expect(intento).rejects.toBeInstanceOf(ErrorAlGuardar)
    await expect(intento).rejects.toThrow('No queda espacio en el dispositivo')
  })

  it('en el navegador conserva el gestor de descargas y no toca los plugins', async () => {
    // Sin la marca de Tauri: es la aplicación web, donde el patrón de siempre
    // funciona. Cambiarlo aquí sería añadir riesgo sin ningún beneficio.
    const crear = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:prueba')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    await expect(guardarArchivo(new Blob(['x']), 'formato.docx')).resolves.toBe('navegador')
    expect(crear).toHaveBeenCalled()
    expect(clic).toHaveBeenCalled()
    expect(save).not.toHaveBeenCalled()
  })

  it('no libera la dirección del archivo mientras el navegador aún no lo ha leído', async () => {
    // El clic solo pide la descarga; los bytes se leen después. Liberar la
    // dirección en el mismo tic se los quita de debajo y el archivo baja
    // vacío o a medias: así se abre «con error» un PDF que salió entero del
    // servidor.
    vi.useFakeTimers()
    try {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:prueba')
      const liberar = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

      await expect(guardarArchivo(new Blob(['x']), 'acta.pdf')).resolves.toBe('navegador')
      expect(liberar).not.toHaveBeenCalled()

      // Y se libera después, para no dejar los bytes retenidos en memoria.
      vi.advanceTimersByTime(60_000)
      expect(liberar).toHaveBeenCalledWith('blob:prueba')
    } finally {
      vi.useRealTimers()
    }
  })

  it('en el instalador de escritorio también conserva el patrón de navegador', async () => {
    // El WebView de escritorio sí descarga por sí mismo.
    ;(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {}
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
    )
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:prueba')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    await expect(guardarArchivo(new Blob(['x']), 'acta.pdf')).resolves.toBe('navegador')
    expect(save).not.toHaveBeenCalled()
  })
})

describe('abrirArchivo', () => {
  it('en el navegador abre el borrador en otra pestaña en vez de descargarlo', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:borrador')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const abrir = vi.spyOn(window, 'open').mockReturnValue({} as Window)
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    await expect(abrirArchivo(new Blob(['%PDF'], { type: 'application/pdf' }), 'BORRADOR Acta.pdf')).resolves.toBe(
      'abierto',
    )
    expect(abrir).toHaveBeenCalledWith('blob:borrador', '_blank')
    expect(clic).not.toHaveBeenCalled()
  })

  it('si el navegador bloquea la pestaña, lo descarga', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:borrador')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    vi.spyOn(window, 'open').mockReturnValue(null)
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    await expect(abrirArchivo(new Blob(['%PDF'], { type: 'application/pdf' }), 'BORRADOR Acta.pdf')).resolves.toBe(
      'navegador',
    )
    expect(clic).toHaveBeenCalled()
  })

  // Hallazgo B15: la URL blob: tiene el origen de SICOT. Abierto en una
  // pestaña, un HTML o un SVG con <script> correría como SICOT, con el token a
  // su alcance. Solo se abren PDF e imágenes rasterizadas; lo demás se descarga.
  it.each([
    ['text/html', 'informe.html'],
    ['image/svg+xml', 'plano.svg'],
    ['application/xhtml+xml', 'informe.xhtml'],
    ['text/plain', 'notas.txt'],
    ['', 'sin-tipo.bin'],
    ['application/octet-stream', 'acta.pdf'],
  ])('un archivo %s no se abre en una pestaña: se descarga', async (tipo, nombre) => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:archivo')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const abrir = vi.spyOn(window, 'open').mockReturnValue({} as Window)
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    await expect(abrirArchivo(new Blob(['<script>alert(1)</script>'], { type: tipo }), nombre)).resolves.toBe(
      'navegador',
    )
    expect(abrir).not.toHaveBeenCalled()
    expect(clic).toHaveBeenCalled()
  })

  it.each(['application/pdf', 'APPLICATION/PDF; charset=binary', 'image/png', 'image/jpeg', 'image/gif', 'image/webp'])(
    'un %s sí se abre, con el tipo limpio',
    async (tipo) => {
      const crear = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:archivo')
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
      const abrir = vi.spyOn(window, 'open').mockReturnValue({} as Window)

      await expect(abrirArchivo(new Blob(['x'], { type: tipo }), 'archivo')).resolves.toBe('abierto')
      expect(abrir).toHaveBeenCalledWith('blob:archivo', '_blank')
      const abierto = crear.mock.calls[0][0] as Blob
      expect(abierto.type).toBe(tipo.split(';')[0].trim().toLowerCase())
    },
  )

  it('en el APK lo guarda con el «Guardar como» del sistema', async () => {
    simularApk()
    save.mockResolvedValue('content://descargas/43')
    const abrir = vi.spyOn(window, 'open')

    await expect(abrirArchivo(new Blob(['%PDF']), 'BORRADOR Acta.pdf')).resolves.toBe('guardado')
    expect(abrir).not.toHaveBeenCalled()
  })
})

// El WebView de Mac cancela las descargas si la aplicación no pone un gestor
// propio (wry, navigation.rs): el enlace `download` no hacía nada.
describe('la aplicación instalada en Mac y en Linux', () => {
  it.each([
    ['Mac', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)'],
    ['Linux', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko)'],
  ])('en %s abre el «Guardar como» del sistema', async (_sistema, agente) => {
    ;(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {}
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(agente)
    save.mockResolvedValue('/Users/persona/Documents/acta.pdf')

    await expect(guardarArchivo(new Blob(['%PDF']), 'acta.pdf')).resolves.toBe('guardado')
    expect(writeFile.mock.calls[0][0]).toBe('/Users/persona/Documents/acta.pdf')
  })
})

describe('en un iPhone', () => {
  const UA_IPHONE =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'
  const navegador = navigator as unknown as Record<string, unknown>
  const compartir = vi.fn()

  function simularIphone({ instalada }: { instalada: boolean }) {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(UA_IPHONE)
    Object.defineProperty(navigator, 'standalone', { value: instalada, configurable: true })
    Object.defineProperty(navigator, 'share', { value: compartir, configurable: true })
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true })
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:acta')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    // jsdom no implementa los diálogos modales.
    HTMLDialogElement.prototype.showModal = function () {
      this.setAttribute('open', '')
    }
  }

  const pdf = () => new Blob(['%PDF'], { type: 'application/pdf' })
  const boton = (rotulo: string) =>
    Array.from(document.querySelectorAll<HTMLElement>('dialog a, dialog button')).find((b) => b.textContent === rotulo)

  afterEach(() => {
    for (const clave of ['standalone', 'share', 'canShare']) delete navegador[clave]
    compartir.mockReset()
    document.querySelectorAll('dialog').forEach((d) => d.remove())
  })

  it('instalada, entrega el archivo a la hoja de compartir', async () => {
    simularIphone({ instalada: true })
    compartir.mockResolvedValue(undefined)

    await expect(guardarArchivo(pdf(), 'Acta de Inicio.pdf')).resolves.toBe('compartido')
    const archivo = compartir.mock.calls[0][0].files[0] as File
    expect(archivo.name).toBe('Acta de Inicio.pdf')
    expect(archivo.type).toBe('application/pdf')
  })

  it('si cierra la hoja de compartir no es un error', async () => {
    simularIphone({ instalada: true })
    compartir.mockRejectedValue(new DOMException('Cerrada', 'AbortError'))

    await expect(guardarArchivo(pdf(), 'acta.pdf')).resolves.toBe('cancelado')
  })

  it('si el toque ya venció, muestra un botón y con ese toque lo entrega', async () => {
    simularIphone({ instalada: true })
    compartir.mockRejectedValueOnce(new DOMException('Sin toque', 'NotAllowedError')).mockResolvedValue(undefined)

    const entrega = abrirArchivo(pdf(), 'BORRADOR Acta.pdf')
    await vi.waitFor(() => expect(boton('Guardar o compartir')).toBeDefined())
    expect(document.querySelector('dialog')).toHaveTextContent('BORRADOR Acta.pdf')
    boton('Guardar o compartir')!.click()

    await expect(entrega).resolves.toBe('compartido')
    expect(document.querySelector('dialog')).toBeNull()
  })

  it('en una pestaña, si Safari bloquea la nueva, ofrece un enlace que la persona toca', async () => {
    simularIphone({ instalada: false })
    vi.spyOn(window, 'open').mockReturnValue(null)

    const entrega = abrirArchivo(pdf(), 'BORRADOR Acta.pdf')
    await vi.waitFor(() => expect(boton('Abrir el documento')).toBeDefined())
    expect(boton('Abrir el documento')).toHaveAttribute('href', 'blob:acta')
    boton('Abrir el documento')!.click()

    await expect(entrega).resolves.toBe('abierto')
  })

  it('cerrar el aviso no descarga nada por su cuenta', async () => {
    simularIphone({ instalada: false })
    vi.spyOn(window, 'open').mockReturnValue(null)

    const entrega = abrirArchivo(pdf(), 'BORRADOR Acta.pdf')
    await vi.waitFor(() => expect(boton('Cerrar')).toBeDefined())
    boton('Cerrar')!.click()

    await expect(entrega).resolves.toBe('cancelado')
  })

  it('en una pestaña, «Descargar» sigue usando el gestor de Safari', async () => {
    simularIphone({ instalada: false })
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    await expect(guardarArchivo(pdf(), 'acta.pdf')).resolves.toBe('navegador')
    expect(clic).toHaveBeenCalled()
    expect(compartir).not.toHaveBeenCalled()
  })
})
