import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import InstalarSicot from './InstalarSicot'

const AGENTES = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',
  linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
  android: 'Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
}

describe('InstalarSicot', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each([
    [AGENTES.iphone, 'En este equipo (iPhone o iPad)'],
    [AGENTES.mac, 'En este equipo (Mac)'],
    [AGENTES.linux, 'En este equipo (Linux)'],
    [AGENTES.windows, 'En este equipo (Windows)'],
    [AGENTES.android, 'En este equipo (Teléfono o tableta Android)'],
  ])('primero van los pasos del equipo en que se está', (agente, titulo) => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(agente)
    render(<InstalarSicot />)
    expect(screen.getAllByRole('heading')[0]).toHaveTextContent(titulo)
  })

  it('un iPad, que se presenta como un Mac, recibe los pasos del iPad', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(AGENTES.mac)
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true })
    try {
      render(<InstalarSicot />)
      expect(screen.getAllByRole('heading')[0]).toHaveTextContent('iPhone o iPad')
    } finally {
      delete (navigator as unknown as Record<string, unknown>).maxTouchPoints
    }
  })

  it('los demás sistemas quedan debajo, sin repetir el de este equipo', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(AGENTES.iphone)
    render(<InstalarSicot />)
    const titulos = screen.getAllByRole('heading', { hidden: true }).map((h) => h.textContent)
    expect(titulos).toHaveLength(5)
    expect(titulos).toContain('Windows')
  })
})
