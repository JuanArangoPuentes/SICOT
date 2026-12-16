import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { colaDe, reenviarLaCola } from './colaDeCambios'
import { copiaLocalDe } from './copiaLocal'
import { clearSession, saveSession } from './session'
import type { AuthResponse } from './api/types'

/**
 * Lo que pasa con la cola y la copia local en el momento de entrar.
 *
 * - Hallazgo M9: entrar con conexión ya NO envía la cola guardada en el
 *   equipo. Lo de otra sesión espera a que el supervisor pulse «Enviar N
 *   cambios» (ver `confirmados` en colaDeCambios.ts).
 * - Hallazgo B19: lo que `adoptar` lanza sin esperar tiene su `catch`; un fallo
 *   de la copia o de la cola se anota en la consola y no deja un rechazo
 *   suelto.
 */

vi.mock('./colaDeCambios', async (original) => ({
  ...(await original<typeof import('./colaDeCambios')>()),
  colaDe: vi.fn(),
  reenviarLaCola: vi.fn(),
}))

vi.mock('./copiaLocal', async (original) => ({
  ...(await original<typeof import('./copiaLocal')>()),
  copiaLocalDe: vi.fn(),
}))

const AUTH: AuthResponse = {
  token: 'cabecera.e30.firma',
  usuarioId: 3,
  nombre: 'Alex Fernando Zapata',
  email: 'supervisor@soy.sena.edu.co',
  rol: 'SUPERVISOR',
}

describe('session: al entrar', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.mocked(colaDe).mockReset().mockResolvedValue(undefined)
    vi.mocked(reenviarLaCola).mockReset()
    vi.mocked(copiaLocalDe).mockReset().mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('carga la cola de la cuenta pero no la envía', async () => {
    saveSession(AUTH)
    await Promise.resolve()
    await Promise.resolve()

    // La cola es de esta cuenta en este servidor (`claveDeLaCola`).
    expect(colaDe).toHaveBeenCalledWith(expect.stringMatching(/::3$/))
    expect(reenviarLaCola).not.toHaveBeenCalled()
  })

  it('un fallo de la copia local o de la cola se anota en la consola, sin rechazo suelto', async () => {
    const consola = vi.spyOn(console, 'error').mockImplementation(() => {})
    const sueltos: unknown[] = []
    const anotarSuelto = (e: unknown) => sueltos.push(e)
    process.on('unhandledRejection', anotarSuelto)
    vi.mocked(copiaLocalDe).mockRejectedValue(new Error('IndexedDB no disponible'))
    vi.mocked(colaDe).mockRejectedValue(new Error('IndexedDB no disponible'))

    try {
      expect(() => saveSession(AUTH)).not.toThrow()
      expect(() => clearSession()).not.toThrow()
      await new Promise((r) => setTimeout(r, 0))

      expect(consola).toHaveBeenCalledWith(expect.stringContaining('copia local'), expect.any(Error))
      expect(consola).toHaveBeenCalledWith(expect.stringContaining('cola de cambios'), expect.any(Error))
      expect(sueltos).toEqual([])
    } finally {
      process.off('unhandledRejection', anotarSuelto)
    }
  })
})
