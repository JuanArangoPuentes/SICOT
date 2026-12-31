import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Settings from './Settings'
import { PrefsProvider } from '@/prefs'

function abrir(
  seccion: 'manual' | 'copiloto' | 'servidor',
  extra: { haySesion?: boolean; onCambioDeServidor?: () => void } = {},
) {
  render(
    <PrefsProvider>
      <Settings open onClose={vi.fn()} initialSection={seccion} {...extra} />
    </PrefsProvider>,
  )
}

/** La aplicación de escritorio: empaquetada, pero no Android. */
function simularAplicacionEmpaquetada() {
  ;(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {}
}

function simularApkAndroid() {
  ;(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {}
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
    'Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
  )
}

afterEach(() => {
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__
})

// Todo control de Configuración tiene que hacer lo que dice. Hasta el
// 02-10-2026 había una sección de notificaciones, parpadeo, efectos hover, tono
// del copiloto, un avatar personalizado y un modo «Guide» que no movían nada.
describe('Configuración no ofrece controles sin función', () => {
  it('personalización manual: sin notificaciones, parpadeo ni efectos hover', () => {
    abrir('manual')

    for (const texto of [/notificaciones/i, /sonido/i, /duración de alertas/i, /parpadeo/i, /efectos hover/i]) {
      expect(screen.queryByText(texto)).not.toBeInTheDocument()
    }
  })

  it('copiloto: sin tono, sin avatar personalizado y sin modo Guide', () => {
    abrir('copiloto')

    expect(screen.queryByText(/tono de comunicación/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/avatar personalizado/i)).not.toBeInTheDocument()
    expect(screen.queryByText('Guide')).not.toBeInTheDocument()
    expect(screen.getByText(/al pulsarlo abre el copiloto/i)).toBeInTheDocument()
  })
})

describe('Configuración · servidor', () => {
  // --alert-alta no existe: la declaración `border` quedaba inválida y el aviso
  // se veía como un párrafo gris más.
  it('el aviso de tráfico sin cifrar lleva el borde de alerta', () => {
    simularApkAndroid()
    abrir('servidor')

    fireEvent.change(screen.getByLabelText(/dirección del servidor/i), {
      target: { value: 'http://192.168.1.50:8080' },
    })

    expect(screen.getByRole('status').getAttribute('style')).toContain('var(--alert-leve)')
  })

  // Hallazgo M11: la aplicación de escritorio aceptaba http:// en silencio, y
  // con él la contraseña viajaba sin cifrar. Ahora avisa, pero deja guardar.
  it('en el escritorio avisa de un http:// público y aun así deja guardarlo', () => {
    simularAplicacionEmpaquetada()
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
    )
    abrir('servidor')

    fireEvent.change(screen.getByLabelText(/dirección del servidor/i), {
      target: { value: 'http://sicot.ejemplo.com' },
    })
    expect(screen.getByRole('status')).toHaveTextContent(/NO va cifrada/)

    fireEvent.click(screen.getByRole('button', { name: 'Guardar dirección' }))
    expect(screen.getByText(/^Guardada\./)).toBeInTheDocument()
    localStorage.clear()
  })

  it('en el APK no dice que vacío sea «el mismo origen»', () => {
    simularApkAndroid()
    abrir('servidor')

    expect(screen.queryByText(/déjelo vacío para usar el mismo origen/i)).not.toBeInTheDocument()
    expect(screen.getByText(/propio teléfono/i)).toBeInTheDocument()
  })

  it('el ejemplo de dirección es https://, el único que el APK deja salir', () => {
    simularAplicacionEmpaquetada()
    abrir('servidor')

    expect(screen.getByLabelText(/dirección del servidor/i)).toHaveAttribute(
      'placeholder',
      expect.stringMatching(/^https:\/\//),
    )
  })

  // En la web la API es el mismo origen y la CSP no deja hablar con otro: la
  // sección solo servía para dejar la aplicación sin servidor.
  it('en la versión web no se ofrece la sección Servidor', () => {
    abrir('servidor')

    expect(screen.queryByRole('button', { name: 'Servidor' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/dirección del servidor/i)).not.toBeInTheDocument()
    // Cae en la sección por defecto, no en un hueco vacío.
    expect(screen.getByRole('button', { name: 'Apariencia' })).toHaveClass('btn-green')
  })

  // Con la sesión abierta, la siguiente petición llevaba el token y la cola de
  // cambios de un servidor al otro.
  it('cambiar de servidor con la sesión abierta la cierra en este equipo y lo dice', () => {
    simularAplicacionEmpaquetada()
    const onCambioDeServidor = vi.fn()
    abrir('servidor', { haySesion: true, onCambioDeServidor })

    fireEvent.change(screen.getByLabelText(/dirección del servidor/i), {
      target: { value: 'https://otro-servidor.example' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar dirección' }))

    expect(onCambioDeServidor).toHaveBeenCalledOnce()
    expect(localStorage.getItem('sicot.servidor')).toBe('https://otro-servidor.example')
    expect(screen.getByText(/se cerró la sesión en este equipo porque cambió el servidor/i)).toBeInTheDocument()
  })

  it('guardar la misma dirección no cierra la sesión', () => {
    simularAplicacionEmpaquetada()
    localStorage.setItem('sicot.servidor', 'https://servidor.example')
    const onCambioDeServidor = vi.fn()
    abrir('servidor', { haySesion: true, onCambioDeServidor })

    fireEvent.click(screen.getByRole('button', { name: 'Guardar dirección' }))

    expect(onCambioDeServidor).not.toHaveBeenCalled()
    expect(screen.getByText(/se usará en la próxima consulta/i)).toBeInTheDocument()
  })

  it('sin sesión abierta, cambiar de servidor no cierra nada', () => {
    simularAplicacionEmpaquetada()
    const onCambioDeServidor = vi.fn()
    abrir('servidor', { haySesion: false, onCambioDeServidor })

    fireEvent.change(screen.getByLabelText(/dirección del servidor/i), {
      target: { value: 'https://otro-servidor.example' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar dirección' }))

    expect(onCambioDeServidor).not.toHaveBeenCalled()
  })
})

/** Lo que Configuración dejó guardado en este equipo. */
const guardadas = () => JSON.parse(localStorage.getItem('sicot.prefs') ?? '{}') as Record<string, unknown>

function abrirEn(seccion?: 'presets' | 'manual' | 'copiloto' | 'servidor') {
  render(
    <PrefsProvider>
      <Settings open onClose={vi.fn()} initialSection={seccion} />
    </PrefsProvider>,
  )
}

// Cada control hace lo que dice y queda guardado: el supervisor lo ajusta una
// vez y lo encuentra igual al volver a abrir SICOT.
describe('Configuración guarda lo que se cambia', () => {
  afterEach(() => {
    localStorage.clear()
  })

  it('cerrada no pinta nada', () => {
    const { container } = render(
      <PrefsProvider>
        <Settings open={false} onClose={vi.fn()} />
      </PrefsProvider>,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('un tema cambia la apariencia entero y se marca como activo', () => {
    abrirEn('presets')
    fireEvent.click(screen.getByRole('button', { name: /Alto Contraste/ }))

    expect(guardadas().preset).toBe('alto-contraste')
    expect(screen.getByRole('button', { name: /Alto Contraste/ })).toHaveTextContent('En uso')
  })

  it('se puede pasar de una sección a otra con sus pestañas', () => {
    abrirEn('presets')
    fireEvent.click(screen.getByRole('button', { name: 'Mi Copiloto IA' }))
    expect(screen.getByLabelText('Nombre del asistente')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Personalizar' }))
    expect(screen.getByLabelText('Tipo de letra')).toBeInTheDocument()
  })

  it('la personalización manual guarda colores, letra, grosor y velocidad', () => {
    abrirEn('manual')

    fireEvent.change(screen.getByLabelText('Color principal — código hexadecimal'), { target: { value: '#123456' } })
    expect(guardadas().colorPrimary).toBe('#123456')
    fireEvent.input(screen.getByLabelText('Color principal, más intenso — selector de color'), {
      target: { value: '#abcdef' },
    })
    expect(guardadas().colorEmphasis).toBe('#abcdef')

    const fuente = screen.getByLabelText('Tipo de letra') as HTMLSelectElement
    const otra = Array.from(fuente.options).find((o) => o.value !== fuente.value)!.value
    fireEvent.change(fuente, { target: { value: otra } })
    expect(guardadas().fontFamily).toBe(otra)

    fireEvent.click(screen.getByLabelText('Negrita'))
    expect(guardadas().fontWeight).toBe(700)

    fireEvent.change(screen.getByLabelText(/^Velocidad:/), { target: { value: '0' } })
    expect(guardadas().transitionMs).toBe(0)
    expect(screen.getByText('Velocidad: sin animaciones')).toBeInTheDocument()
  })

  it('dice cómo instalar SICOT, salvo en la aplicación ya instalada', async () => {
    abrirEn('presets')
    fireEvent.click(screen.getByRole('button', { name: 'Instalar' }))
    expect(await screen.findByText(/SICOT queda con su icono/)).toBeInTheDocument()
    cleanup()

    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true })
    try {
      abrirEn('presets')
      expect(screen.queryByRole('button', { name: 'Instalar' })).not.toBeInTheDocument()
    } finally {
      delete (navigator as unknown as Record<string, unknown>).standalone
    }
  })

  it('el tamaño de la letra se elige entre tres y un tema no lo achica', () => {
    abrirEn('presets')

    fireEvent.click(screen.getByRole('button', { name: 'Muy grande' }))
    expect(screen.getByRole('button', { name: 'Muy grande' })).toHaveAttribute('aria-pressed', 'true')
    expect(guardadas().fontSize).toBe(19)

    fireEvent.click(screen.getByRole('button', { name: /Grafito Oscuro/ }))
    expect(guardadas().preset).toBe('oscuro-grafito')
    expect(guardadas().fontSize).toBe(19)
  })

  it('volver a los valores de fábrica pide confirmación y conserva el Copiloto', () => {
    abrirEn('manual')
    fireEvent.change(screen.getByLabelText('Color principal — código hexadecimal'), { target: { value: '#123456' } })
    fireEvent.click(screen.getByRole('button', { name: 'Mi Copiloto IA' }))
    fireEvent.change(screen.getByLabelText('Nombre del asistente'), { target: { value: 'Lucía' } })
    fireEvent.click(screen.getByRole('button', { name: 'Personalizar' }))

    fireEvent.click(screen.getByRole('button', { name: 'Volver a los valores de fábrica' }))
    expect(guardadas().colorPrimary).toBe('#123456')
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(guardadas().colorPrimary).toBe('#123456')

    fireEvent.click(screen.getByRole('button', { name: 'Volver a los valores de fábrica' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sí, volver a los de fábrica' }))
    expect(guardadas().colorPrimary).toBe('#3FC55A')
    expect(guardadas().avatarName).toBe('Lucía')
  })

  it('Mi Copiloto IA guarda el avatar, el nombre y el modo', () => {
    abrirEn('copiloto')

    fireEvent.click(screen.getByRole('button', { name: /Experto Legal/ }))
    expect(guardadas().avatarId).toBe('legal')

    fireEvent.change(screen.getByLabelText('Nombre del asistente'), { target: { value: 'Lucía' } })
    expect(guardadas().avatarName).toBe('Lucía')

    fireEvent.click(screen.getByRole('button', { name: /Siempre visible/ }))
    expect(guardadas().avatarMode).toBe('follower')
  })
})

describe('Configuración · servidor mal escrito o sin poder guardar', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('una dirección sin http:// ni https:// no se guarda y dice cómo escribirla', () => {
    simularAplicacionEmpaquetada()
    abrir('servidor')
    fireEvent.change(screen.getByLabelText(/dirección del servidor/i), { target: { value: 'sicot.ejemplo.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar dirección' }))

    expect(screen.getByText('Escriba una dirección completa, empezando por http:// o https://')).toBeInTheDocument()
    expect(localStorage.getItem('sicot.servidor')).toBeNull()
  })

  it('vaciar el campo vuelve a la dirección de fábrica', () => {
    localStorage.setItem('sicot.servidor', 'https://servidor.example')
    simularAplicacionEmpaquetada()
    abrir('servidor')
    fireEvent.change(screen.getByLabelText(/dirección del servidor/i), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar dirección' }))

    expect(localStorage.getItem('sicot.servidor')).toBeNull()
  })

  it('si el equipo no deja guardar, lo dice en vez de fingir que guardó', () => {
    simularAplicacionEmpaquetada()
    abrir('servidor')
    fireEvent.change(screen.getByLabelText(/dirección del servidor/i), {
      target: { value: 'https://sicot.ejemplo.com' },
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Sin espacio', 'QuotaExceededError')
    })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar dirección' }))

    expect(
      screen.getByText('No se pudo guardar en este equipo. Revise los permisos del navegador.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/^Guardada\./)).not.toBeInTheDocument()
  })

  it('si el equipo no deja leer lo guardado, abre con el campo vacío', () => {
    simularAplicacionEmpaquetada()
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Bloqueado', 'SecurityError')
    })
    abrir('servidor')

    expect(screen.getByLabelText(/dirección del servidor/i)).toHaveValue('')
  })
})
