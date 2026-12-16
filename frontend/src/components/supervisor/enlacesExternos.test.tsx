// Pruebas de los enlaces externos y del botón de copiar.
//
// Lo que importa aquí es la diferencia entre el navegador y la aplicación
// empaquetada (ADR-012): en la segunda un enlace no abre nada, así que no se
// ofrece, y copiar tiene que funcionar también donde navigator.clipboard no
// existe (el WebView de Android no es un contexto seguro).

import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BotonCopiar, EnlaceExterno, copiarAlPortapapeles, sePuedenAbrirEnlaces } from './enlacesExternos'

const ventana = window as unknown as Record<string, unknown>
const documento = document as unknown as { execCommand?: (cmd: string) => boolean }

function ponerPortapapeles(writeText: ((t: string) => Promise<void>) | undefined, seguro: boolean) {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: writeText ? { writeText } : undefined,
  })
  Object.defineProperty(window, 'isSecureContext', { configurable: true, value: seguro })
}

let execCommandOriginal: typeof documento.execCommand

beforeEach(() => {
  execCommandOriginal = documento.execCommand
})

afterEach(() => {
  delete ventana.__TAURI_INTERNALS__
  documento.execCommand = execCommandOriginal
  vi.useRealTimers()
})

describe('sePuedenAbrirEnlaces', () => {
  it('en el navegador sí', () => {
    expect(sePuedenAbrirEnlaces()).toBe(true)
  })

  it('en la aplicación empaquetada no', () => {
    ventana.__TAURI_INTERNALS__ = {}
    expect(sePuedenAbrirEnlaces()).toBe(false)
  })
})

describe('copiarAlPortapapeles', () => {
  it('en un contexto seguro usa navigator.clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    ponerPortapapeles(writeText, true)
    documento.execCommand = vi.fn()

    await expect(copiarAlPortapapeles('hola')).resolves.toBe(true)
    expect(writeText).toHaveBeenCalledWith('hola')
    expect(documento.execCommand).not.toHaveBeenCalled()
  })

  it('fuera de un contexto seguro usa el camino antiguo y no deja rastro en la página', async () => {
    ponerPortapapeles(vi.fn(), false)
    let copiado = ''
    documento.execCommand = vi.fn(() => {
      copiado = document.querySelector('textarea')?.value ?? ''
      return true
    })

    await expect(copiarAlPortapapeles('CO1.PCCNTR.1')).resolves.toBe(true)
    expect(documento.execCommand).toHaveBeenCalledWith('copy')
    expect(copiado).toBe('CO1.PCCNTR.1')
    expect(document.querySelector('textarea')).toBeNull()
  })

  it('si navigator.clipboard falla, intenta el camino antiguo', async () => {
    ponerPortapapeles(vi.fn().mockRejectedValue(new Error('denegado')), true)
    documento.execCommand = vi.fn(() => true)

    await expect(copiarAlPortapapeles('x')).resolves.toBe(true)
    expect(documento.execCommand).toHaveBeenCalledWith('copy')
  })

  it('si los dos caminos fallan, lo dice en vez de callar', async () => {
    ponerPortapapeles(undefined, false)
    documento.execCommand = vi.fn(() => {
      throw new Error('no soportado')
    })

    await expect(copiarAlPortapapeles('x')).resolves.toBe(false)
    expect(document.querySelector('textarea')).toBeNull()
  })
})

describe('BotonCopiar', () => {
  it('dice «Copiado» y vuelve a su etiqueta al rato', async () => {
    vi.useFakeTimers()
    ponerPortapapeles(vi.fn().mockResolvedValue(undefined), true)
    render(<BotonCopiar texto="hola" />)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copiar' }))
    })
    expect(screen.getByRole('button', { name: 'Copiado' })).toBeInTheDocument()

    act(() => vi.advanceTimersByTime(2500))
    expect(screen.getByRole('button', { name: 'Copiar' })).toBeInTheDocument()
  })

  it('si no se pudo copiar, lo dice', async () => {
    ponerPortapapeles(undefined, false)
    documento.execCommand = vi.fn(() => false)
    render(<BotonCopiar texto="hola" etiqueta="Copiar correo" />)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copiar correo' }))
    })
    expect(screen.getByRole('button', { name: 'No se pudo copiar' })).toBeInTheDocument()
  })
})

describe('EnlaceExterno', () => {
  it('en el navegador es un enlace que abre otra pestaña sin dar acceso a SICOT', () => {
    render(<EnlaceExterno href="https://www.secop.gov.co/proceso/1">Ver en el SECOP II</EnlaceExterno>)

    const enlace = screen.getByRole('link', { name: 'Ver en el SECOP II' })
    expect(enlace).toHaveAttribute('href', 'https://www.secop.gov.co/proceso/1')
    expect(enlace).toHaveAttribute('target', '_blank')
    expect(enlace).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getByRole('button', { name: 'Copiar enlace' })).toBeInTheDocument()
  })

  it('en la aplicación empaquetada no ofrece un enlace muerto, solo copiarlo', () => {
    ventana.__TAURI_INTERNALS__ = {}
    render(<EnlaceExterno href="https://www.secop.gov.co/proceso/1">Ver en el SECOP II</EnlaceExterno>)

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByText('Ver en el SECOP II')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copiar enlace' })).toBeInTheDocument()
  })
})
