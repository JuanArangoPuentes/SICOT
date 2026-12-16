import { fireEvent, render, screen } from '@testing-library/react'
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
    expect(screen.getByRole('button', { name: 'Presets' })).toHaveClass('btn-green')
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
