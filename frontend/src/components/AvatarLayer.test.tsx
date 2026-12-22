import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AvatarLayer from './AvatarLayer'
import { DEFAULT_PREFS, PrefsProvider, type ModoAvatar } from '@/prefs'

function montar(modo: ModoAvatar, onOpenChat?: () => void) {
  localStorage.setItem('sicot.prefs', JSON.stringify({ ...DEFAULT_PREFS, avatarMode: modo }))
  render(
    <PrefsProvider>
      <AvatarLayer tour={[]} tourActive={false} onTourEnd={vi.fn()} onOpenChat={onOpenChat} />
    </PrefsProvider>,
  )
}

// Hasta el 02-10-2026 el avatar flotante decía «abrir chat» y al pulsarlo solo
// mostraba un pulgar arriba, también en Gestión y Administración, donde no hay
// ningún chat.
describe('AvatarLayer', () => {
  it('en modo Follower, pulsar el avatar abre el Copiloto', () => {
    const onOpenChat = vi.fn()
    montar('follower', onOpenChat)

    fireEvent.click(screen.getByRole('button', { name: /abrir el copiloto/i }))

    expect(onOpenChat).toHaveBeenCalledTimes(1)
  })

  it('sin un Copiloto que abrir no pinta el avatar flotante', () => {
    montar('follower')

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('en modo Ghost no pinta el avatar flotante', () => {
    montar('ghost', vi.fn())

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})

const TOUR = [
  { selector: '#objetivo-uno', text: 'Aquí ve sus contratos.' },
  { selector: '#no-existe', text: 'Este paso no tiene elemento en pantalla.' },
  { selector: '#objetivo-uno', text: 'Y aquí termina.' },
]

function montarTutorial(onTourEnd = vi.fn(), activo = true) {
  localStorage.setItem('sicot.prefs', JSON.stringify({ ...DEFAULT_PREFS, avatarMode: 'follower' }))
  const vista = render(
    <PrefsProvider>
      <div id="objetivo-uno">Mis contratos</div>
      <AvatarLayer tour={TOUR} tourActive={activo} onTourEnd={onTourEnd} onOpenChat={vi.fn()} />
    </PrefsProvider>,
  )
  return { onTourEnd, vista }
}

// El recorrido guiado es lo primero que ve quien entra por primera vez: tiene
// que avanzar, retroceder y terminar, y no romperse si un paso señala algo que
// la pantalla no tiene.
describe('AvatarLayer · recorrido guiado', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn()
  })

  it('avanza, retrocede y en el último paso ofrece completarlo', () => {
    const { onTourEnd } = montarTutorial()

    expect(screen.getByText(/PASO 1\/3/)).toBeInTheDocument()
    expect(screen.getByText('Aquí ve sus contratos.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '← Anterior' })).toBeDisabled()
    // Durante el recorrido no hay avatar flotante que pulsar.
    expect(screen.queryByRole('button', { name: /abrir el copiloto/i })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Siguiente →' }))
    expect(screen.getByText(/PASO 2\/3/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '← Anterior' }))
    expect(screen.getByText(/PASO 1\/3/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Siguiente →' }))
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente →' }))
    expect(screen.getByText('Y aquí termina.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Siguiente →' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Completar tutorial ✓' }))
    expect(onTourEnd).toHaveBeenCalledTimes(1)
  })

  it('resalta el elemento del paso y lo sigue al cambiar el tamaño de la ventana', () => {
    const { vista } = montarTutorial()

    expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
    // El resalte es el único elemento que oscurece el resto con una sombra de 9999 px.
    const resalte = () => vista.container.ownerDocument.querySelector('div[style*="9999px"]')
    expect(resalte()).not.toBeNull()
    fireEvent(window, new Event('resize'))
    expect(resalte()).not.toBeNull()

    // Un paso sin elemento en pantalla se muestra igual, sin resalte.
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente →' }))
    expect(screen.getByText('Este paso no tiene elemento en pantalla.')).toBeInTheDocument()
    expect(resalte()).toBeNull()
  })

  it('la ✕ cierra el recorrido en cualquier paso', () => {
    const { onTourEnd } = montarTutorial()
    fireEvent.click(screen.getByRole('button', { name: '✕' }))
    expect(onTourEnd).toHaveBeenCalledTimes(1)
  })

  it('al volver a empezar, arranca desde el primer paso', () => {
    const onTourEnd = vi.fn()
    const { vista } = montarTutorial(onTourEnd)
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente →' }))
    expect(screen.getByText(/PASO 2\/3/)).toBeInTheDocument()

    const otraVez = (activo: boolean) => (
      <PrefsProvider>
        <div id="objetivo-uno">Mis contratos</div>
        <AvatarLayer tour={TOUR} tourActive={activo} onTourEnd={onTourEnd} onOpenChat={vi.fn()} />
      </PrefsProvider>
    )
    vista.rerender(otraVez(false))
    expect(screen.queryByText(/PASO/)).not.toBeInTheDocument()
    vista.rerender(otraVez(true))
    expect(screen.getByText(/PASO 1\/3/)).toBeInTheDocument()
  })
})

describe('AvatarLayer · avatar flotante', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('sigue el cursor y, quieto un momento, vuelve a la esquina', () => {
    vi.useFakeTimers()
    montar('follower', vi.fn())
    const avatar = screen.getByRole('button', { name: /abrir el copiloto/i })
    const esquina = { left: avatar.style.left, top: avatar.style.top }

    act(() => {
      fireEvent.mouseMove(window, { clientX: 100, clientY: 120 })
    })
    expect(avatar.style.left).toBe('126px')
    expect(avatar.style.top).toBe('146px')

    act(() => {
      vi.advanceTimersByTime(1600)
    })
    expect({ left: avatar.style.left, top: avatar.style.top }).toEqual(esquina)
  })
})
