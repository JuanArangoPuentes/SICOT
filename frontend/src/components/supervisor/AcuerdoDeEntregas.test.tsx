import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import AcuerdoDeEntregas from './AcuerdoDeEntregas'
import { contrato } from '@/test/dobles'

vi.mock('@/services/contratoService', () => ({
  obtenerEntregasAcordadas: vi.fn(),
  obtenerContactosSstAmbiental: vi.fn(),
  guardarEntregasAcordadas: vi.fn(),
}))

const { obtenerEntregasAcordadas, obtenerContactosSstAmbiental } = await import('@/services/contratoService')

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
