import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import AppShell, { type NavGroup } from './AppShell'
import { IconSettings } from './icons'

const GRUPOS: NavGroup[] = [
  {
    label: 'Supervisión',
    items: [
      { id: 'bandeja', label: 'Bandeja', icon: <IconSettings />, count: 3 },
      { id: 'alertas', label: 'Alertas', icon: <IconSettings />, count: 0, countTone: 'alert' },
      {
        id: 'documentos',
        label: 'Documentos',
        icon: <IconSettings />,
        disabled: true,
        title: 'Se abre cuando tenga un contrato asignado',
      },
    ],
  },
]

function armazon(props: { onNavigate?: (id: string) => void; subtitle?: string } = {}) {
  return render(
    <AppShell
      roleBadge="Supervisor"
      groups={GRUPOS}
      activeId="bandeja"
      onNavigate={props.onNavigate ?? vi.fn()}
      usuario={{ nombre: 'Ana Supervisora', email: 'ana@sicot.test' }}
      onLogout={vi.fn()}
      onOpenSettings={vi.fn()}
      title="Bandeja de entrada"
      subtitle={props.subtitle}
    >
      <p>contenido</p>
    </AppShell>,
  )
}

const menu = () => within(screen.getByRole('navigation', { name: 'Navegación principal' }))

/**
 * El armazón común de los tres paneles. Lo que se vigila: que el menú lateral
 * se pueda usar con lector de pantalla y teclado tanto abierto como contraído,
 * y que la preferencia de contraerlo se recuerde en esta máquina.
 */
describe('AppShell', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => localStorage.clear())

  it('marca la entrada activa y navega al pulsar otra', () => {
    const onNavigate = vi.fn()
    armazon({ onNavigate })
    expect(menu().getByRole('button', { name: /Bandeja/ })).toHaveAttribute('aria-current', 'page')
    fireEvent.click(menu().getByRole('button', { name: /Alertas/ }))
    expect(onNavigate).toHaveBeenCalledWith('alertas')
  })

  it('abierto, el nombre lleva el contador solo cuando hay algo que contar, separado del rótulo', () => {
    armazon()
    expect(menu().getByRole('button', { name: 'Bandeja 3' })).toBeInTheDocument()
    expect(menu().getByRole('button', { name: 'Alertas' })).toBeInTheDocument()
  })

  it('una entrada inactiva sigue recibiendo el foco, explica por qué y no navega', () => {
    const onNavigate = vi.fn()
    armazon({ onNavigate })
    const documentos = menu().getByRole('button', { name: 'Documentos' })
    expect(documentos).not.toBeDisabled()
    expect(documentos).toHaveAttribute('aria-disabled', 'true')
    expect(documentos).toHaveAccessibleDescription('Se abre cuando tenga un contrato asignado')
    documentos.focus()
    expect(documentos).toHaveFocus()
    fireEvent.click(documentos)
    expect(onNavigate).not.toHaveBeenCalled()
  })

  it('contraído, cada icono conserva su nombre y su contador para el lector de pantalla', () => {
    armazon()
    fireEvent.click(screen.getByRole('button', { name: 'Contraer el menú' }))

    expect(screen.getByRole('navigation', { name: 'Navegación principal' })).toHaveClass('collapsed')
    expect(screen.queryByText('Bandeja')).not.toBeInTheDocument()
    expect(menu().getByRole('button', { name: 'Bandeja, 3' })).toBeInTheDocument()
    expect(menu().getByRole('button', { name: 'Alertas' })).toBeInTheDocument()
    // El `title` de la inactiva es su explicación, no su nombre.
    const documentos = menu().getByRole('button', { name: 'Documentos' })
    expect(documentos).toHaveAccessibleDescription('Se abre cuando tenga un contrato asignado')
  })

  it('recuerda en esta máquina que el menú quedó contraído', () => {
    const { unmount } = armazon()
    fireEvent.click(screen.getByRole('button', { name: 'Contraer el menú' }))
    expect(localStorage.getItem('sicot.rail.collapsed')).toBe('1')
    unmount()

    armazon()
    expect(screen.getByRole('button', { name: 'Expandir el menú' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Expandir el menú' }))
    expect(localStorage.getItem('sicot.rail.collapsed')).toBe('0')
    expect(menu().getByRole('button', { name: 'Bandeja 3' })).toBeInTheDocument()
  })

  it('en un teléfono muestra los rótulos aunque en el escritorio se haya contraído', () => {
    localStorage.setItem('sicot.rail.collapsed', '1')
    const original = window.matchMedia
    window.matchMedia = ((query: string) => ({
      matches: query === '(max-width: 767px)',
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia
    try {
      armazon()
      expect(screen.getByRole('navigation', { name: 'Navegación principal' })).not.toHaveClass('collapsed')
      expect(menu().getByText('Bandeja')).toBeInTheDocument()
    } finally {
      window.matchMedia = original
    }
  })

  // A 8,5 px y en dos renglones, los rótulos completos no se leían en un
  // teléfono. Se ve una palabra y el lector de pantalla oye el nombre entero.
  it('en un teléfono se ve la palabra corta y se nombra la completa', () => {
    const original = window.matchMedia
    window.matchMedia = ((query: string) => ({
      matches: query === '(max-width: 767px)',
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia
    try {
      render(
        <AppShell
          roleBadge="Administrador"
          groups={[
            {
              items: [
                {
                  id: 'seguimiento',
                  label: 'Avance de los supervisores',
                  labelCorto: 'Avance',
                  icon: <IconSettings />,
                  count: 2,
                },
                { id: 'bandeja', label: 'Bandeja de entrada', icon: <IconSettings /> },
              ],
            },
          ]}
          activeId="seguimiento"
          onNavigate={vi.fn()}
          usuario={{ nombre: 'Ana', email: 'ana@sicot.test' }}
          onLogout={vi.fn()}
          onOpenSettings={vi.fn()}
          title="Avance"
        >
          <p>contenido</p>
        </AppShell>,
      )
      expect(menu().getByText('Avance')).toBeInTheDocument()
      // El contador también se lee: el nombre empieza por lo que se ve, «Avance 2».
      expect(menu().getByRole('button', { name: 'Avance 2: Avance de los supervisores' })).toBeInTheDocument()
      expect(menu().getByText('Bandeja')).toBeInTheDocument()
      expect(menu().getByRole('button', { name: 'Bandeja de entrada' })).toBeInTheDocument()
      // «Ajustes» no está dentro de «Configuración»: se dicen las dos.
      expect(menu().getByRole('button', { name: 'Ajustes: Configuración' })).toBeInTheDocument()
    } finally {
      window.matchMedia = original
    }
  })

  it('muestra el subtítulo solo cuando lo hay', () => {
    const { unmount } = armazon()
    expect(screen.getByRole('heading', { level: 1, name: 'Bandeja de entrada' })).toBeInTheDocument()
    expect(screen.queryByText('Contrato 12-2026')).not.toBeInTheDocument()
    unmount()
    armazon({ subtitle: 'Contrato 12-2026' })
    expect(screen.getByText('Contrato 12-2026')).toBeInTheDocument()
  })

  it('los iconos son decorativos: no se leen ni reciben el foco', () => {
    const { container } = armazon()
    const iconos = container.querySelectorAll('svg')
    expect(iconos.length).toBeGreaterThan(0)
    for (const svg of iconos) {
      expect(svg).toHaveAttribute('aria-hidden', 'true')
      expect(svg).toHaveAttribute('focusable', 'false')
    }
  })
})
