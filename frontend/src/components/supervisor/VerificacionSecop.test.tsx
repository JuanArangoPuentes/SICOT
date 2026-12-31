import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import VerificacionSecop, { queSeComparo } from './VerificacionSecop'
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

  /**
   * El backend solo compara lo que el SECOP publica. Hasta el 24-12-2026, sin
   * diferencias, la pantalla decía que coincidían los seis datos aunque el
   * SECOP no publicara el representante legal ni el supervisor: un visto bueno
   * sobre datos que nadie había comparado.
   */
  describe('qué dice que coincide', () => {
    const base = (ficha: Partial<FichaSecop>): VerificacionSecopResponse => ({
      disponible: true,
      motivo: null,
      consultadoEn: '2026-12-24T15:00:00Z',
      enlaceProceso: null,
      ficha: { estado: 'En ejecución', ...ficha } as FichaSecop,
      diferencias: [],
      documentos: [],
      avisoDocumentos: null,
      garantias: [],
    })
    const completa: Partial<FichaSecop> = {
      valor: 48_000_000,
      fechaFin: '2027-06-30',
      proveedor: 'Maderas del Norte S.A.S.',
      documentoProveedor: '900123456',
      representanteLegal: 'María Restrepo',
      supervisor: 'Alex Fernando Zapata',
    }

    it('con todo publicado, nombra los seis datos', async () => {
      const { verificarEnSecop } = await import('@/services/contratoService')
      vi.mocked(verificarEnSecop).mockResolvedValue(base(completa))

      render(<VerificacionSecop contratoId={7} numeroContrato="CO1.PCCNTR.1" />)

      expect(
        await screen.findByText(
          'Lo registrado en SICOT coincide con lo publicado: valor, fecha de terminación, contratista, NIT, representante legal y supervisor.',
        ),
      ).toBeInTheDocument()
      expect(screen.queryByText(/no publica/)).not.toBeInTheDocument()
    })

    it('lo que el SECOP no publica no se da por coincidente y se dice', async () => {
      const { verificarEnSecop } = await import('@/services/contratoService')
      vi.mocked(verificarEnSecop).mockResolvedValue(base({ ...completa, representanteLegal: null, supervisor: null }))

      render(<VerificacionSecop contratoId={7} numeroContrato="CO1.PCCNTR.1" />)

      expect(
        await screen.findByText(
          'Lo registrado en SICOT coincide con lo publicado: valor, fecha de terminación, contratista y NIT.',
        ),
      ).toBeInTheDocument()
      expect(
        screen.getByText(
          'El SECOP II no publica representante legal y supervisor: no se compararon, verifíquelos usted en el contrato.',
        ),
      ).toBeInTheDocument()
    })

    it('si no publica ninguno, no dice que algo coincide', async () => {
      const { verificarEnSecop } = await import('@/services/contratoService')
      vi.mocked(verificarEnSecop).mockResolvedValue(base({}))

      render(<VerificacionSecop contratoId={7} numeroContrato="CO1.PCCNTR.1" />)

      expect(await screen.findByText(/no publica ninguno de los datos que SICOT compara/)).toBeInTheDocument()
      expect(screen.queryByText(/coincide con lo publicado/)).not.toBeInTheDocument()
    })

    it('con diferencias, también dice lo que no se pudo comparar', async () => {
      const { verificarEnSecop } = await import('@/services/contratoService')
      vi.mocked(verificarEnSecop).mockResolvedValue({
        ...base({ ...completa, supervisor: null }),
        diferencias: [{ campo: 'Valor', enSicot: '$40.000.000', enSecop: '$48.000.000' }],
      })

      render(<VerificacionSecop contratoId={7} numeroContrato="CO1.PCCNTR.1" />)

      expect(await screen.findByText('Un dato no coincide con lo publicado:')).toBeInTheDocument()
      expect(
        screen.getByText('El SECOP II no publica supervisor: no se comparó, verifíquelo usted en el contrato.'),
      ).toBeInTheDocument()
    })

    it('una cadena vacía cuenta como no publicada', () => {
      expect(queSeComparo({ ...completa, proveedor: '  ' } as FichaSecop).sinPublicar).toEqual(['contratista'])
    })
  })

  it('si la consulta falla, dice el motivo del servidor y deja volver a consultar', async () => {
    const { verificarEnSecop } = await import('@/services/contratoService')
    const { ApiError } = await import('@/services/api/client')
    vi.mocked(verificarEnSecop)
      .mockRejectedValueOnce(
        new ApiError(503, 'Los datos abiertos del SECOP II no responden. Intente en unos minutos.'),
      )
      .mockResolvedValueOnce({
        disponible: false,
        motivo: 'El SECOP II no publica este contrato todavía.',
        consultadoEn: '2026-12-24T15:00:00Z',
        enlaceProceso: null,
        ficha: null,
        diferencias: [],
        documentos: [],
        avisoDocumentos: null,
        garantias: [],
      })

    render(<VerificacionSecop contratoId={7} numeroContrato="CO1.PCCNTR.1" />)

    expect(await screen.findByText(/no responden. Intente en unos minutos/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Volver a consultar' }))
    expect(await screen.findByText('El SECOP II no publica este contrato todavía.')).toBeInTheDocument()
    expect(screen.queryByText(/coincide/)).not.toBeInTheDocument()
  })

  // El expediente del Lote 4 trae 110 archivos y salían todos, en el orden del
  // SECOP: la oferta económica quedaba perdida varias pantallas más abajo.
  it('de un expediente largo muestra primero lo que sirve para el paso, y el resto a pedido', async () => {
    const { verificarEnSecop } = await import('@/services/contratoService')
    const archivo = (nombre: string) => ({ nombre, tamanoBytes: 1024, fechaCarga: '2026-10-09', url: null })
    vi.mocked(verificarEnSecop).mockResolvedValue({
      disponible: true,
      motivo: null,
      consultadoEn: '2026-12-24T15:00:00Z',
      enlaceProceso: null,
      ficha: { estado: 'En ejecución' } as unknown as FichaSecop,
      diferencias: [],
      documentos: [
        ...Array.from({ length: 8 }, (_, i) => archivo(`Constancia ${i + 1}.pdf`)),
        archivo('OFERTA ECONÓMICA.pdf'),
      ] as unknown as VerificacionSecopResponse['documentos'],
      avisoDocumentos: null,
      garantias: [],
    })

    render(<VerificacionSecop contratoId={7} numeroContrato="CO1.PCCNTR.1" />)

    expect(await screen.findByText(/OFERTA ECONÓMICA\.pdf/)).toBeInTheDocument()
    expect(screen.queryByText(/Constancia 8\.pdf/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Ver los 9 documentos' }))
    expect(screen.getByText(/Constancia 8\.pdf/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ver menos documentos' }))
    expect(screen.queryByText(/Constancia 8\.pdf/)).not.toBeInTheDocument()
  })
})
