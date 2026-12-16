import { afterEach, describe, expect, it, vi } from 'vitest'
import { anotarRechazoSuelto, vigilarRechazosSueltos } from './rechazosSueltos'

/**
 * La red de debajo de los `void promesa` (hallazgo B19): un rechazo que nadie
 * atendió se anota en la consola con etiqueta y no tumba nada.
 */
describe('rechazosSueltos', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  function eventoDeRechazo(motivo: unknown): PromiseRejectionEvent {
    const evento = new Event('unhandledrejection', { cancelable: true }) as PromiseRejectionEvent
    Object.defineProperty(evento, 'reason', { value: motivo })
    return evento
  }

  it('anota el motivo en la consola y quita el aviso duplicado del navegador', () => {
    const consola = vi.spyOn(console, 'error').mockImplementation(() => {})
    const motivo = new Error('IndexedDB no disponible')
    const evento = eventoDeRechazo(motivo)

    expect(() => anotarRechazoSuelto(evento)).not.toThrow()

    expect(consola).toHaveBeenCalledWith(expect.stringContaining('[SICOT]'), motivo)
    expect(evento.defaultPrevented).toBe(true)
  })

  it('queda escuchando en window, una sola vez aunque se llame dos veces', () => {
    const consola = vi.spyOn(console, 'error').mockImplementation(() => {})
    vigilarRechazosSueltos()
    vigilarRechazosSueltos()

    window.dispatchEvent(eventoDeRechazo('se cayó'))

    expect(consola).toHaveBeenCalledTimes(1)
  })
})
