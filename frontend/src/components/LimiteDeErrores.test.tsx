import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import LimiteDeErrores, { esTrozoPerdido } from './LimiteDeErrores'

/**
 * Sin el límite, un error al pintar dejaba la pantalla en blanco: sin nada que
 * leer ni que pulsar. Ahora se dice qué pasó y hay dos salidas que funcionan.
 */
function Rompe({ error }: { error: Error }): never {
  throw error
}

describe('LimiteDeErrores', () => {
  it('cambia la pantalla en blanco por un aviso honesto con «Recargar» y «Cerrar sesión»', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const recargar = vi.fn()

    render(
      <LimiteDeErrores onCerrarSesion={vi.fn()} recargar={recargar}>
        <Rompe error={new Error('fallo cualquiera')} />
      </LimiteDeErrores>,
    )

    expect(screen.getByRole('alert')).toHaveTextContent(/algo falló al mostrar esta pantalla/i)
    fireEvent.click(screen.getByRole('button', { name: 'Recargar' }))
    expect(recargar).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument()
  })

  it('un panel que ya no existe tras un redespliegue se explica como una versión nueva', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})

    render(
      <LimiteDeErrores>
        <Rompe error={new TypeError('Failed to fetch dynamically imported module: /assets/SupervisorPanel-abc.js')} />
      </LimiteDeErrores>,
    )

    expect(screen.getByRole('alert')).toHaveTextContent(/SICOT se actualizó mientras estaba abierto/)
    // Sin sesión no se ofrece cerrarla.
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).not.toBeInTheDocument()
  })

  it('«Cerrar sesión» cierra y vuelve a pintar lo de dentro', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})

    function Envoltorio() {
      const [roto, setRoto] = useState(true)
      return (
        <LimiteDeErrores onCerrarSesion={() => setRoto(false)}>
          {roto ? <Rompe error={new Error('x')} /> : <p>Pantalla de acceso</p>}
        </LimiteDeErrores>
      )
    }
    render(<Envoltorio />)

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    expect(screen.getByText('Pantalla de acceso')).toBeInTheDocument()
  })

  it('reconoce los mensajes de import() fallido de cada navegador', () => {
    expect(esTrozoPerdido(new TypeError('Failed to fetch dynamically imported module: x'))).toBe(true)
    expect(esTrozoPerdido(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(esTrozoPerdido(new TypeError('error loading dynamically imported module: x'))).toBe(true)
    expect(esTrozoPerdido(new Error('Cannot read properties of undefined'))).toBe(false)
    expect(esTrozoPerdido('texto suelto')).toBe(false)
  })
})
