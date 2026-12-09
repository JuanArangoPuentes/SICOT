import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MARCA_DE_RECARGA, atenderTrozoPerdido, vigilarTrozosPerdidos } from './trozosPerdidos'

/**
 * Un trozo con hash que ya no existe tras un redespliegue. Se recarga UNA vez;
 * si vuelve a faltar enseguida, se deja pasar al límite de errores en vez de
 * entrar en un bucle de recargas que no deja leer nada.
 */
describe('trozos perdidos tras un redespliegue', () => {
  beforeEach(() => {
    sessionStorage.clear()
  })

  const evento = () => new Event('vite:preloadError', { cancelable: true })

  it('la primera vez recarga, anota la marca y evita que Vite relance el error', () => {
    const recargar = vi.fn()
    const e = evento()

    expect(atenderTrozoPerdido(e, recargar, 1_000_000)).toBe(true)

    expect(recargar).toHaveBeenCalledOnce()
    expect(e.defaultPrevented).toBe(true)
    expect(sessionStorage.getItem(MARCA_DE_RECARGA)).toBe('1000000')
  })

  it('si vuelve a faltar justo después de recargar, no recarga otra vez', () => {
    const recargar = vi.fn()
    atenderTrozoPerdido(evento(), recargar, 1_000_000)

    const segundo = evento()
    expect(atenderTrozoPerdido(segundo, recargar, 1_005_000)).toBe(false)

    expect(recargar).toHaveBeenCalledOnce()
    // El error sigue su camino hasta el límite de errores.
    expect(segundo.defaultPrevented).toBe(false)
  })

  it('un redespliegue posterior, con la marca ya vieja, vuelve a recargar', () => {
    const recargar = vi.fn()
    atenderTrozoPerdido(evento(), recargar, 1_000_000)

    expect(atenderTrozoPerdido(evento(), recargar, 1_000_000 + 2 * 60_000)).toBe(true)
    expect(recargar).toHaveBeenCalledTimes(2)
  })

  it('sin sessionStorage no recarga: nunca un bucle', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    const recargar = vi.fn()

    expect(atenderTrozoPerdido(evento(), recargar)).toBe(false)
    expect(recargar).not.toHaveBeenCalled()
  })

  it('escucha el evento de Vite en la ventana y deja de hacerlo al soltarlo', () => {
    // Con la marca recién puesta no se llega a recargar jsdom; basta con ver
    // que el oyente está y que se quita.
    sessionStorage.setItem(MARCA_DE_RECARGA, String(Date.now()))
    const poner = vi.spyOn(window, 'addEventListener')
    const quitar = vi.spyOn(window, 'removeEventListener')

    const soltar = vigilarTrozosPerdidos()
    window.dispatchEvent(evento())
    soltar()

    expect(poner).toHaveBeenCalledWith('vite:preloadError', expect.any(Function))
    expect(quitar).toHaveBeenCalledWith('vite:preloadError', expect.any(Function))
  })
})
