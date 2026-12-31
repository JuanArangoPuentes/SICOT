// Pruebas de la pantalla de inicio de sesión.
//
// Hasta el 16-12-2026 esta pantalla estaba al 0 % de cobertura: las pruebas de
// App.tsx la sustituyen por un doble para hablar de lo que pasa DESPUÉS de
// entrar. Pero es la puerta de todo el sistema, y casi toda su lógica está en
// qué le dice a la persona cuando no puede entrar: credenciales malas, bloqueo
// por intentos (429), servidor inalcanzable, acceso sin red. Aquí se prueba eso.
//
// Se sustituyen solo los servicios que hablan con el servidor o con la base
// local del equipo. `ApiError`, `apiBase` y los mensajes de `entorno.ts` son
// los de verdad, para que un cambio en ellos se note también aquí.

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import LoginScreen from './LoginScreen'
import { login, loginSinConexion } from '@/services/authService'
import { cambiosGuardadosEnEsteEquipo } from '@/services/colaDeCambios'
import { CLAVE_SERVIDOR, ApiError } from '@/services/api/client'
import type { AuthResponse } from '@/services/api/types'

vi.mock('@/services/authService', () => ({
  login: vi.fn(),
  loginSinConexion: vi.fn(),
}))
vi.mock('@/services/colaDeCambios', () => ({
  cambiosGuardadosEnEsteEquipo: vi.fn(),
}))
vi.mock('@/services/accesoSinRed', () => ({
  hayAccesoSinRedRecordado: () => false,
}))

const SESION: AuthResponse = { token: 't', usuarioId: 7, nombre: 'Ana', email: 'ana@sena.edu.co', rol: 'SUPERVISOR' }

beforeEach(() => {
  vi.mocked(login).mockReset()
  vi.mocked(loginSinConexion).mockReset()
  vi.mocked(cambiosGuardadosEnEsteEquipo).mockReset().mockResolvedValue(0)
})

function montar(props: Partial<Parameters<typeof LoginScreen>[0]> = {}) {
  const onLogin = vi.fn()
  render(<LoginScreen onLogin={onLogin} {...props} />)
  return { onLogin }
}

function escribir(correo: string, contrasena: string) {
  fireEvent.change(screen.getByLabelText('Correo institucional'), { target: { value: correo } })
  fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: contrasena } })
}

const ingresar = () => fireEvent.click(screen.getByRole('button', { name: /ingresar/i }))

describe('LoginScreen — entrar', () => {
  it('sin correo o sin contraseña lo dice y no llama al servidor', async () => {
    montar()
    escribir('   ', 'clave')
    ingresar()

    expect(await screen.findByRole('alert')).toHaveTextContent('Ingrese correo y contraseña.')
    expect(login).not.toHaveBeenCalled()
  })

  it('manda el correo sin espacios y en minúsculas, y entrega la sesión', async () => {
    vi.mocked(login).mockResolvedValue(SESION)
    const { onLogin } = montar()
    escribir('  Ana@SENA.edu.co ', 'clave')
    ingresar()

    await waitFor(() => expect(onLogin).toHaveBeenCalledWith(SESION))
    expect(login).toHaveBeenCalledWith('ana@sena.edu.co', 'clave')
  })

  it('Enter en la contraseña también entra', async () => {
    vi.mocked(login).mockResolvedValue(SESION)
    const { onLogin } = montar()
    escribir('ana@sena.edu.co', 'clave')
    fireEvent.keyDown(screen.getByLabelText('Contraseña'), { key: 'Enter' })

    await waitFor(() => expect(onLogin).toHaveBeenCalledOnce())
  })

  it('mientras verifica, el botón lo dice y no deja enviar dos veces', async () => {
    let responder: (a: AuthResponse) => void = () => {}
    vi.mocked(login).mockReturnValue(new Promise((r) => (responder = r)))
    montar()
    escribir('ana@sena.edu.co', 'clave')
    ingresar()

    const boton = await screen.findByRole('button', { name: 'Verificando…' })
    expect(boton).toBeDisabled()
    fireEvent.keyDown(screen.getByLabelText('Contraseña'), { key: 'Enter' })
    expect(login).toHaveBeenCalledOnce()

    await act(async () => responder(SESION))
  })

  it('explica cómo instalar SICOT, y no lo ofrece en la aplicación instalada', async () => {
    const { unmount } = render(<LoginScreen onLogin={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Instalar SICOT en este equipo' }))
    expect(await screen.findByText(/SICOT queda con su icono/)).toBeInTheDocument()
    unmount()

    ;(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {}
    try {
      render(<LoginScreen onLogin={vi.fn()} />)
      expect(screen.queryByRole('button', { name: /Instalar SICOT/ })).not.toBeInTheDocument()
    } finally {
      delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__
    }
  })

  it('el ojo muestra y vuelve a ocultar la contraseña', () => {
    montar()
    const campo = screen.getByLabelText('Contraseña')
    expect(campo).toHaveAttribute('type', 'password')

    fireEvent.click(screen.getByRole('button', { name: 'Mostrar contraseña' }))
    expect(campo).toHaveAttribute('type', 'text')

    fireEvent.click(screen.getByRole('button', { name: 'Ocultar contraseña' }))
    expect(campo).toHaveAttribute('type', 'password')
  })
})

describe('LoginScreen — cuando no se puede entrar', () => {
  it('con credenciales malas muestra el mensaje del servidor', async () => {
    vi.mocked(login).mockRejectedValue(new ApiError(401, 'Correo o contraseña incorrectos.'))
    const { onLogin } = montar()
    escribir('ana@sena.edu.co', 'mala')
    ingresar()

    expect(await screen.findByRole('alert')).toHaveTextContent('Correo o contraseña incorrectos.')
    expect(onLogin).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /ingresar/i })).toBeEnabled()
  })

  /** Decir cuánto falta evita que la persona siga probando y alargue el bloqueo. */
  it('bloqueado por intentos, dice cuántos minutos faltan', async () => {
    vi.mocked(login).mockRejectedValue(new ApiError(429, 'Demasiados intentos.', undefined, 150))
    montar()
    escribir('ana@sena.edu.co', 'mala')
    ingresar()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Demasiados intentos. Podrá volver a intentarlo en unos 3 minutos.',
    )
  })

  it('con un solo minuto de espera lo dice en singular', async () => {
    vi.mocked(login).mockRejectedValue(new ApiError(429, 'Demasiados intentos.', undefined, 40))
    montar()
    escribir('ana@sena.edu.co', 'mala')
    ingresar()

    expect(await screen.findByRole('alert')).toHaveTextContent('en unos 1 minuto.')
  })

  it('bloqueado sin saber cuánto falta, solo muestra el mensaje', async () => {
    vi.mocked(login).mockRejectedValue(new ApiError(429, 'Demasiados intentos.'))
    montar()
    escribir('ana@sena.edu.co', 'mala')
    ingresar()

    expect(await screen.findByRole('alert')).toHaveTextContent(/^Demasiados intentos\.$/)
  })

  it('un error que no viene del servidor se presenta como falta de conexión', async () => {
    vi.mocked(login).mockRejectedValue(new Error('algo raro'))
    montar()
    escribir('ana@sena.edu.co', 'clave')
    ingresar()

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo conectar con el servidor.')
    expect(loginSinConexion).not.toHaveBeenCalled()
  })
})

describe('LoginScreen — sin camino al servidor', () => {
  it('abre la sesión sin conexión si este equipo la recuerda', async () => {
    vi.mocked(login).mockRejectedValue(new TypeError('Failed to fetch'))
    vi.mocked(loginSinConexion).mockResolvedValue({ ok: true, auth: SESION })
    const { onLogin } = montar()
    escribir('ana@sena.edu.co', 'clave')
    ingresar()

    await waitFor(() => expect(onLogin).toHaveBeenCalledWith({ ...SESION, sinConexion: true }))
    expect(loginSinConexion).toHaveBeenCalledWith('ana@sena.edu.co', 'clave')
  })

  it('si tampoco puede entrar sin red, dice por qué junto al aviso de conexión', async () => {
    vi.mocked(login).mockRejectedValue(new ApiError(502, 'Bad Gateway'))
    vi.mocked(loginSinConexion).mockResolvedValue({ ok: false, motivo: 'Este equipo no recuerda esa cuenta.' })
    const { onLogin } = montar()
    escribir('ana@sena.edu.co', 'clave')
    ingresar()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo conectar con el servidor. Este equipo no recuerda esa cuenta.',
    )
    expect(onLogin).not.toHaveBeenCalled()
  })
})

describe('LoginScreen — avisos', () => {
  it('muestra por qué se llegó aquí (la sesión vencida)', () => {
    montar({ aviso: 'Su sesión venció. Vuelva a entrar.' })

    expect(screen.getByRole('status')).toHaveTextContent('Su sesión venció. Vuelva a entrar.')
  })

  it('avisa de un cambio hecho sin conexión que espera en este equipo', async () => {
    vi.mocked(cambiosGuardadosEnEsteEquipo).mockResolvedValue(1)
    montar()

    expect(await screen.findByText(/Hay 1 cambio hecho sin conexión en este equipo/)).toBeInTheDocument()
  })

  it('con varios cambios guardados lo dice en plural', async () => {
    vi.mocked(cambiosGuardadosEnEsteEquipo).mockResolvedValue(4)
    montar()

    expect(await screen.findByText(/Hay 4 cambios hechos sin conexión en este equipo/)).toBeInTheDocument()
  })

  /** Sin esto, una instalación nueva que apunta al servidor equivocado no tiene salida. */
  it('deja abrir la configuración desde la dirección del servidor', () => {
    localStorage.setItem(CLAVE_SERVIDOR, 'https://sicot.ejemplo.co')
    const onOpenSettings = vi.fn()
    montar({ onOpenSettings })

    fireEvent.click(screen.getByRole('button', { name: 'https://sicot.ejemplo.co' }))
    expect(onOpenSettings).toHaveBeenCalledOnce()
  })

  it('sin quien abra la configuración, no muestra la dirección del servidor', () => {
    montar()

    expect(screen.queryByText(/Servidor:/)).not.toBeInTheDocument()
  })

  /** Hallazgo M11: la contraseña no debe viajar sin cifrar sin que nadie lo diga. */
  it('advierte antes de entrar si el servidor guardado es http:// fuera de la red local', () => {
    localStorage.setItem(CLAVE_SERVIDOR, 'http://sicot.ejemplo.co')
    montar()

    expect(screen.getByRole('status')).toHaveTextContent('la conexión con el servidor NO va cifrada')
  })
})
