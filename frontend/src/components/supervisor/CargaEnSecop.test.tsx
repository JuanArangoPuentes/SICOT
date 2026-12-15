import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CargaEnSecop, { INGRESO_SECOP } from './CargaEnSecop'
import * as entorno from '@/services/entorno'

/**
 * Los pasos para cargar un documento en el SECOP II, tal como los documentó
 * Alex Zapata el 01-12-2026 (docs/producto/CARGAR_EN_SECOP.md). El Copiloto da
 * los mismos (CargaEnSecopTest en el backend).
 */
describe('CargaEnSecop', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('empieza plegada: los pasos no ocupan la pantalla hasta que se piden', () => {
    render(<CargaEnSecop numeroContrato="CO1.PCCNTR.10057820" />)

    expect(screen.getByRole('button', { name: /cómo cargar un documento firmado en el secop ii/i })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it('al abrirla muestra los ocho pasos de Alex, en orden, con el número del contrato para copiar', () => {
    render(<CargaEnSecop numeroContrato=" CO1.PCCNTR.10057820 " />)
    fireEvent.click(screen.getByRole('button', { name: /cómo cargar un documento firmado en el secop ii/i }))

    const pasos = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(pasos.map((p) => p.textContent)).toEqual([
      expect.stringContaining('Entre al SECOP II con su usuario y contraseña.'),
      'Haga clic en «Contratos».',
      expect.stringContaining('Escriba en la caja de búsqueda el número del contrato, CO1.PCCNTR.10057820.'),
      'Haga clic en «Detalle».',
      'Haga clic en «Ejecución del contrato».',
      'Haga clic en «Cargar nuevo».',
      'Haga clic en «Buscar documento» y elija el PDF que descargó.',
      'Haga clic en «Anexar».',
    ])
    expect(within(pasos[2]).getByRole('button', { name: 'Copiar el número' })).toBeInTheDocument()
  })

  it('en el navegador enlaza el ingreso oficial al SECOP II; siempre deja copiarlo', () => {
    render(<CargaEnSecop numeroContrato="CO1.PCCNTR.1" />)
    fireEvent.click(screen.getByRole('button', { name: /cómo cargar un documento firmado en el secop ii/i }))

    expect(screen.getByRole('link', { name: 'Ingresar al SECOP II' })).toHaveAttribute('href', INGRESO_SECOP)
    expect(screen.getByRole('button', { name: 'Copiar enlace' })).toBeInTheDocument()
  })

  it('en la aplicación empaquetada no ofrece un enlace que no abriría nada, solo copiarlo', () => {
    vi.spyOn(entorno, 'enAplicacionEmpaquetada').mockReturnValue(true)
    render(<CargaEnSecop numeroContrato="CO1.PCCNTR.1" />)
    fireEvent.click(screen.getByRole('button', { name: /cómo cargar un documento firmado en el secop ii/i }))

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copiar enlace' })).toBeInTheDocument()
  })

  it('sin número de contrato no inventa uno ni ofrece copiar nada vacío', () => {
    render(<CargaEnSecop numeroContrato="  " />)
    fireEvent.click(screen.getByRole('button', { name: /cómo cargar un documento firmado en el secop ii/i }))

    expect(screen.getByText('Escriba en la caja de búsqueda el número del contrato.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Copiar el número' })).not.toBeInTheDocument()
  })

  it('cada paso trae su captura de pantalla', () => {
    render(<CargaEnSecop numeroContrato="CO1.PCCNTR.10057820" />)
    fireEvent.click(screen.getByRole('button', { name: /cómo cargar un documento firmado en el secop ii/i }))

    const pasos = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(pasos).toHaveLength(8)
    for (const p of pasos) {
      expect(within(p).getByRole('img')).toBeInTheDocument()
    }
  })

  it('al tocar una captura se abre de tamaño completo, y se puede cerrar', () => {
    render(<CargaEnSecop numeroContrato="CO1.PCCNTR.10057820" />)
    fireEvent.click(screen.getByRole('button', { name: /cómo cargar un documento firmado en el secop ii/i }))
    const pasos = within(screen.getByRole('list')).getAllByRole('listitem')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(within(pasos[3]).getByRole('img')) // «Haga clic en «Detalle».»

    const dialogo = screen.getByRole('dialog')
    expect(within(dialogo).getByRole('img')).toHaveAttribute('alt', expect.stringContaining('«Detalle»'))

    fireEvent.keyDown(dialogo, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
