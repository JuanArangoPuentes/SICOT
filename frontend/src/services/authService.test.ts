import { afterEach, describe, expect, it, vi } from 'vitest'
import { login, loginSinConexion } from './authService'
import { apiFetch } from './api/client'
import { entrarSinRed, recordarAcceso } from './accesoSinRed'
import { saveSession } from './session'
import type { AuthResponse } from './api/types'

vi.mock('./api/client', () => ({ apiFetch: vi.fn() }))
vi.mock('./accesoSinRed', () => ({ entrarSinRed: vi.fn(), recordarAcceso: vi.fn() }))
vi.mock('./session', () => ({ saveSession: vi.fn() }))

const pedir = vi.mocked(apiFetch)
const recordar = vi.mocked(recordarAcceso)
const entrarSinConexion = vi.mocked(entrarSinRed)
const guardar = vi.mocked(saveSession)

const AUTH: AuthResponse = {
  token: 'tok',
  usuarioId: 7,
  nombre: 'Ana',
  email: 'ana@soy.sena.edu.co',
  rol: 'SUPERVISOR',
}

afterEach(() => {
  vi.resetAllMocks()
})

describe('login', () => {
  it('manda las credenciales, guarda la sesión y recuerda el acceso para entrar sin red', async () => {
    pedir.mockResolvedValue(AUTH)
    recordar.mockResolvedValue(undefined)

    await expect(login('ana@soy.sena.edu.co', 'clave')).resolves.toEqual(AUTH)

    expect(pedir).toHaveBeenCalledWith('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'ana@soy.sena.edu.co', password: 'clave' }),
    })
    expect(guardar).toHaveBeenCalledWith(AUTH)
    expect(recordar).toHaveBeenCalledWith('ana@soy.sena.edu.co', 'clave', AUTH)
  })

  it('si no se puede recordar el acceso, la entrada sigue: solo se pierde entrar sin red esta vez', async () => {
    pedir.mockResolvedValue(AUTH)
    recordar.mockRejectedValue(new Error('sin almacenamiento'))

    await expect(login('ana@soy.sena.edu.co', 'clave')).resolves.toEqual(AUTH)
    expect(guardar).toHaveBeenCalledWith(AUTH)
  })

  it('con credenciales rechazadas no guarda nada', async () => {
    pedir.mockRejectedValue(new Error('Credenciales inválidas'))

    await expect(login('ana@soy.sena.edu.co', 'mal')).rejects.toThrow('Credenciales inválidas')
    expect(guardar).not.toHaveBeenCalled()
    expect(recordar).not.toHaveBeenCalled()
  })
})

describe('loginSinConexion', () => {
  it('si el equipo recuerda la cuenta abre la sesión marcada como sin conexión', async () => {
    entrarSinConexion.mockResolvedValue({ ok: true, auth: AUTH })

    await expect(loginSinConexion('ana@soy.sena.edu.co', 'clave')).resolves.toEqual({ ok: true, auth: AUTH })
    expect(guardar).toHaveBeenCalledWith({ ...AUTH, sinConexion: true })
  })

  it('si no la recuerda devuelve el motivo y no abre sesión', async () => {
    entrarSinConexion.mockResolvedValue({ ok: false, motivo: 'Este equipo no recuerda esa cuenta.' })

    await expect(loginSinConexion('otra@soy.sena.edu.co', 'clave')).resolves.toEqual({
      ok: false,
      motivo: 'Este equipo no recuerda esa cuenta.',
    })
    expect(guardar).not.toHaveBeenCalled()
  })
})
