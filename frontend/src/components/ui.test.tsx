import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { StageJourney, UserMenu, type Stage } from './ui'

// El menú de usuario es la única salida de la sesión en cada panel: tiene que
// abrirse, cerrarse al tocar fuera y hacer lo que dicen sus dos opciones.
describe('UserMenu', () => {
  function montar(onCambiarContrasena?: () => void) {
    const onLogout = vi.fn()
    render(
      <div>
        <p>Fuera del menú</p>
        <UserMenu
          label="Alex Zapata"
          email="supervisor@soy.sena.edu.co"
          onLogout={onLogout}
          onCambiarContrasena={onCambiarContrasena}
        />
      </div>,
    )
    // Dos botones lo abren: el círculo con la inicial y el nombre. El del
    // nombre se llama como lo que muestra, nombre y correo (WCAG 2.5.3).
    const boton = screen.getByRole('button', { name: 'Abrir menú de Alex Zapata' })
    const nombre = screen.getByRole('button', { name: /Alex Zapata.*supervisor@soy\.sena\.edu\.co/ })
    return { onLogout, boton, nombre }
  }

  it('se abre con el círculo y se cierra con el nombre, y dice si está abierto', () => {
    const { boton, nombre } = montar()
    expect(boton).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: /Cerrar sesión/ })).not.toBeInTheDocument()

    fireEvent.click(boton)
    expect(boton).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getAllByText('supervisor@soy.sena.edu.co')).toHaveLength(2)

    fireEvent.click(nombre)
    expect(nombre).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: /Cerrar sesión/ })).not.toBeInTheDocument()
  })

  it('un toque fuera lo cierra; uno dentro no', () => {
    const { boton } = montar()
    fireEvent.click(boton)
    fireEvent.mouseDown(screen.getAllByText('Alex Zapata')[1])
    expect(screen.getByRole('button', { name: /Cerrar sesión/ })).toBeInTheDocument()

    fireEvent.mouseDown(screen.getByText('Fuera del menú'))
    expect(screen.queryByRole('button', { name: /Cerrar sesión/ })).not.toBeInTheDocument()
  })

  it('«Cerrar sesión» cierra el menú y la sesión', () => {
    const { boton, onLogout } = montar()
    fireEvent.click(boton)
    fireEvent.click(screen.getByRole('button', { name: /Cerrar sesión/ }))

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: /Cerrar sesión/ })).not.toBeInTheDocument()
  })

  it('«Cambiar contraseña» aparece solo si alguien puede abrir el formulario', () => {
    const { boton } = montar()
    fireEvent.click(boton)
    expect(screen.queryByRole('button', { name: /Cambiar contraseña/ })).not.toBeInTheDocument()
  })

  it('«Cambiar contraseña» cierra el menú y abre el formulario', () => {
    const onCambiarContrasena = vi.fn()
    const { boton, onLogout } = montar(onCambiarContrasena)
    fireEvent.click(boton)
    fireEvent.click(screen.getByRole('button', { name: /Cambiar contraseña/ }))

    expect(onCambiarContrasena).toHaveBeenCalledTimes(1)
    expect(onLogout).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: /Cambiar contraseña/ })).not.toBeInTheDocument()
  })
})

const ETAPAS: Stage[] = [
  { key: '1', label: 'Designación', state: 'ok', pct: 100, detail: 'Completa' },
  { key: '2', label: 'Inicio', state: 'warning', pct: 50, detail: 'En curso' },
  { key: '3', label: 'Inspección', state: 'idle', pct: 0, detail: 'Pendiente' },
]

describe('StageJourney', () => {
  it('sin etapas dice que todavía no llegaron, en vez de una barra en 0', () => {
    render(<StageJourney stages={[]} />)
    expect(
      screen.getByText('Las etapas de este contrato todavía no se han cargado desde el servidor.'),
    ).toBeInTheDocument()
  })

  it('pulsar una etapa avisa cuál es', () => {
    const onStageClick = vi.fn()
    render(<StageJourney stages={ETAPAS} currentKey="2" onStageClick={onStageClick} />)

    fireEvent.click(screen.getByTitle('Inspección — 0% completado'))
    expect(onStageClick).toHaveBeenCalledWith('3')
  })

  it('en una barra que no cabe, desplaza hasta centrar la etapa actual', () => {
    const scrollTo = vi.fn()
    const descriptores = {
      scrollWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollWidth'),
      clientWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth'),
      offsetLeft: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetLeft'),
    }
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', { configurable: true, get: () => 900 })
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 300 })
    Object.defineProperty(HTMLElement.prototype, 'offsetLeft', { configurable: true, get: () => 500 })
    HTMLElement.prototype.scrollTo = scrollTo as unknown as typeof HTMLElement.prototype.scrollTo
    try {
      render(<StageJourney stages={ETAPAS} currentKey="2" />)
      // 500 − (300 − 300) / 2 = 500: el segmento actual queda centrado.
      expect(scrollTo).toHaveBeenCalledWith({ left: 500, behavior: 'smooth' })
    } finally {
      for (const [nombre, d] of Object.entries(descriptores)) {
        if (d) Object.defineProperty(HTMLElement.prototype, nombre, d)
      }
    }
  })
})
