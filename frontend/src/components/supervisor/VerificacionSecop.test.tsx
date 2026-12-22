import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import VerificacionSecop from './VerificacionSecop'
import type { FichaSecop, VerificacionSecopResponse } from '@/services/api/types'

vi.mock('@/services/contratoService', () => ({ verificarEnSecop: vi.fn() }))

// La hora de la consulta es un instante: cortarlo daba la fecha de UTC, y una
// verificación hecha a las 9 de la noche decía «consultado» al día siguiente
// (22-12-2026).
describe('VerificacionSecop', () => {
  it('dice el día de la consulta en la hora del Centro', async () => {
    const { verificarEnSecop } = await import('@/services/contratoService')
    const datos: VerificacionSecopResponse = {
      disponible: true,
      motivo: null,
      consultadoEn: '2026-12-23T02:00:00Z',
      enlaceProceso: null,
      ficha: { estado: 'En ejecución' } as unknown as FichaSecop,
      diferencias: [],
      documentos: [],
      avisoDocumentos: null,
      garantias: [],
    }
    vi.mocked(verificarEnSecop).mockResolvedValue(datos)

    render(<VerificacionSecop contratoId={7} numeroContrato="CO1.PCCNTR.9100457" />)

    expect(await screen.findByText(/consultado 22\/12\/2026/)).toBeInTheDocument()
    expect(screen.queryByText(/23\/12\/2026/)).not.toBeInTheDocument()
  })
})
