import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import CuerpoPlegable from './CuerpoPlegable'

describe('CuerpoPlegable', () => {
  // El 2.3 consulta el SECOP II al montarse: con los 21 montados de una vez
  // eran 21 consultas para mirar uno.
  it('no monta lo de dentro hasta que se abre por primera vez', () => {
    const alMontar = vi.fn(() => <p>Contenido</p>)
    const Contenido = () => alMontar()
    const { rerender } = render(
      <CuerpoPlegable id="c" abierto={false}>
        <Contenido />
      </CuerpoPlegable>,
    )
    expect(alMontar).not.toHaveBeenCalled()

    rerender(
      <CuerpoPlegable id="c" abierto>
        <Contenido />
      </CuerpoPlegable>,
    )
    expect(screen.getByText('Contenido')).toBeVisible()
  })

  // Pasar del 2.2 al 2.3 para mirar un correo en el SECOP no puede borrar el
  // borrador que se estaba escribiendo en el 2.2.
  it('al cerrarse conserva lo escrito', () => {
    const { rerender } = render(
      <CuerpoPlegable id="c" abierto>
        <input aria-label="Asunto" />
      </CuerpoPlegable>,
    )
    fireEvent.change(screen.getByLabelText('Asunto'), { target: { value: 'Contrato 123' } })

    rerender(
      <CuerpoPlegable id="c" abierto={false}>
        <input aria-label="Asunto" />
      </CuerpoPlegable>,
    )
    expect(screen.getByLabelText('Asunto')).not.toBeVisible()

    rerender(
      <CuerpoPlegable id="c" abierto>
        <input aria-label="Asunto" />
      </CuerpoPlegable>,
    )
    expect(screen.getByLabelText('Asunto')).toHaveValue('Contrato 123')
  })
})
