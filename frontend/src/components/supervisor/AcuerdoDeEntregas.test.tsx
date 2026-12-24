import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AcuerdoDeEntregas from './AcuerdoDeEntregas'
import { contrato } from '@/test/dobles'
import { ApiError } from '@/services/api/client'

vi.mock('@/services/contratoService', () => ({
  obtenerEntregasAcordadas: vi.fn(),
  obtenerContactosSstAmbiental: vi.fn(),
  guardarEntregasAcordadas: vi.fn(),
}))

const { obtenerEntregasAcordadas, obtenerContactosSstAmbiental, guardarEntregasAcordadas } =
  await import('@/services/contratoService')

// Gestión puede acortar el plazo después de acordadas las fechas: la entrega
// que quedó fuera seguía en la tabla sin aviso (22-12-2026).
describe('AcuerdoDeEntregas · fechas fuera del plazo', () => {
  function montar(entregas: { numero: number; fecha: string; descripcion: string }[]) {
    vi.mocked(obtenerContactosSstAmbiental).mockResolvedValue({ contactos: [] } as never)
    vi.mocked(obtenerEntregasAcordadas).mockResolvedValue({
      entregas,
      inicioDelContrato: '2026-10-01',
      finDelContrato: '2026-12-15',
    })
    render(<AcuerdoDeEntregas contrato={contrato({ estado: 'ACTIVO' })} />)
  }

  it('avisa de la entrega que quedó fuera del plazo', async () => {
    montar([
      { numero: 1, fecha: '2026-11-10', descripcion: 'Entrega parcial' },
      { numero: 2, fecha: '2026-12-20', descripcion: 'Entrega total' },
    ])
    expect(
      await screen.findByText(
        /La entrega n\.º 2 \(20\/12\/2026\) quedó fuera del plazo del contrato \(del 01\/10\/2026 al 15\/12\/2026\)/,
      ),
    ).toBeInTheDocument()
  })

  it('con varias fuera las nombra todas, y con todas dentro no dice nada', async () => {
    montar([
      { numero: 1, fecha: '2026-09-20', descripcion: 'Anticipo' },
      { numero: 2, fecha: '2026-12-20', descripcion: 'Entrega total' },
    ])
    expect(await screen.findByText(/Las entregas n\.º 1, 2 quedaron fuera del plazo/)).toBeInTheDocument()
  })

  it('con todas las entregas dentro del plazo no avisa', async () => {
    montar([{ numero: 1, fecha: '2026-12-15', descripcion: 'Entrega total' }])
    expect(await screen.findByText('Entrega total')).toBeInTheDocument()
    expect(screen.queryByText(/fuera del plazo/)).not.toBeInTheDocument()
  })
})

// Corregir un acuerdo ya guardado: quitar una fila, y borrarlo entero solo
// después de confirmarlo (24-12-2026).
describe('AcuerdoDeEntregas · corregir un acuerdo guardado', () => {
  const ENTREGAS = [
    { numero: 1, fecha: '2026-11-10', descripcion: 'Entrega parcial' },
    { numero: 2, fecha: '2026-12-10', descripcion: 'Entrega total' },
  ]

  beforeEach(() => vi.mocked(guardarEntregasAcordadas).mockReset())

  async function montarYEditar() {
    vi.mocked(obtenerContactosSstAmbiental).mockResolvedValue({ contactos: [] } as never)
    vi.mocked(obtenerEntregasAcordadas).mockResolvedValue({
      entregas: ENTREGAS,
      inicioDelContrato: '2026-10-01',
      finDelContrato: '2026-12-15',
    })
    render(<AcuerdoDeEntregas contrato={contrato({ id: 7, estado: 'ACTIVO' })} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Cambiar las fechas' }))
  }

  it('cada «Quitar» dice qué fila quita, y quitar una guarda solo las demás', async () => {
    vi.mocked(guardarEntregasAcordadas).mockResolvedValue({
      entregas: [ENTREGAS[1]],
      inicioDelContrato: '2026-10-01',
      finDelContrato: '2026-12-15',
    })
    await montarYEditar()
    expect(screen.getByRole('button', { name: 'Quitar la entrega 2' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Quitar la entrega 1' }))
    expect(screen.getByLabelText<HTMLInputElement>('Fecha de la entrega 1').value).toBe('2026-12-10')
    expect(screen.queryByLabelText('Fecha de la entrega 2')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Guardar las fechas' }))
    await waitFor(() =>
      expect(guardarEntregasAcordadas).toHaveBeenCalledWith(7, [{ fecha: '2026-12-10', descripcion: 'Entrega total' }]),
    )
  })

  it('«Borrar el acuerdo» pide confirmación antes de dejar el contrato sin fechas', async () => {
    vi.mocked(guardarEntregasAcordadas).mockResolvedValue({
      entregas: [],
      inicioDelContrato: '2026-10-01',
      finDelContrato: '2026-12-15',
    })
    await montarYEditar()
    fireEvent.click(screen.getByRole('button', { name: 'Borrar el acuerdo' }))
    expect(guardarEntregasAcordadas).not.toHaveBeenCalled()

    const confirmacion = within(screen.getByRole('group', { name: 'Confirmar el borrado' }))
    expect(confirmacion.getByText(/Se borran las 2 fechas acordadas y SICOT deja de recordarlas/)).toBeInTheDocument()
    fireEvent.click(confirmacion.getByRole('button', { name: 'Sí, borrar el acuerdo' }))
    expect(confirmacion.getByRole('button', { name: 'Borrando…' })).toBeDisabled()

    await waitFor(() => expect(guardarEntregasAcordadas).toHaveBeenCalledWith(7, []))
    expect(await screen.findByText(/Todavía no hay fechas registradas/)).toBeInTheDocument()
  })

  it('«No borrar» y «Cancelar» dejan el acuerdo como estaba', async () => {
    await montarYEditar()
    fireEvent.click(screen.getByRole('button', { name: 'Borrar el acuerdo' }))
    fireEvent.click(screen.getByRole('button', { name: 'No borrar' }))
    expect(screen.queryByRole('group', { name: 'Confirmar el borrado' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Borrar el acuerdo' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Borrar el acuerdo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('group', { name: 'Confirmar el borrado' })).not.toBeInTheDocument()
    expect(screen.getByText('Entrega parcial')).toBeInTheDocument()
    // Volver a editar no arrastra la confirmación de antes.
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar las fechas' }))
    expect(screen.queryByRole('group', { name: 'Confirmar el borrado' })).not.toBeInTheDocument()
    expect(guardarEntregasAcordadas).not.toHaveBeenCalled()
  })

  it('si la consulta falla, dice el motivo del servidor y deja volver a consultar', async () => {
    vi.mocked(obtenerContactosSstAmbiental).mockResolvedValue({ contactos: [] } as never)
    vi.mocked(obtenerEntregasAcordadas)
      .mockRejectedValueOnce(
        new ApiError(400, 'Error de validación en los datos enviados.', {
          fieldErrors: { contratoId: 'El contrato no existe.' },
        } as never),
      )
      .mockResolvedValueOnce({ entregas: ENTREGAS, inicioDelContrato: '2026-10-01', finDelContrato: '2026-12-15' })
    render(<AcuerdoDeEntregas contrato={contrato({ id: 7, estado: 'ACTIVO' })} />)

    expect(await screen.findByText('El contrato no existe.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Volver a consultar' }))
    expect(await screen.findByText('Entrega parcial')).toBeInTheDocument()
  })
})
