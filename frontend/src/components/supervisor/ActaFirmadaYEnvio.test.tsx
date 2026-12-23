import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ActaFirmadaYEnvio from './ActaFirmadaYEnvio'

vi.mock('@/services/documentoService', () => ({ subirDocumento: vi.fn() }))

/** Un archivo que dice pesar `megas` MB sin ocupar esa memoria en la prueba. */
function archivo(nombre: string, tipo: string, megas: number): File {
  const f = new File(['%PDF'], nombre, { type: tipo })
  Object.defineProperty(f, 'size', { value: Math.round(megas * 1024 * 1024) })
  return f
}

function montar(onCargado = vi.fn()) {
  const vista = render(<ActaFirmadaYEnvio contratoId={7} subetapaApiId={21} documentos={[]} onCargado={onCargado} />)
  const [campoActa, campoEvidencia] = Array.from(
    vista.container.querySelectorAll<HTMLInputElement>('input[type="file"]'),
  )
  return { campoActa, campoEvidencia, onCargado }
}

describe('ActaFirmadaYEnvio', () => {
  beforeEach(async () => {
    vi.mocked((await import('@/services/documentoService')).subirDocumento).mockReset()
  })

  it('carga el acta firmada con su nombre y en su sub-paso', async () => {
    const { subirDocumento } = await import('@/services/documentoService')
    vi.mocked(subirDocumento).mockResolvedValue(undefined as never)
    const { campoActa, onCargado } = montar()

    fireEvent.change(campoActa, { target: { files: [archivo('acta.pdf', 'application/pdf', 2)] } })

    await waitFor(() => expect(onCargado).toHaveBeenCalled())
    expect(subirDocumento).toHaveBeenCalledWith(7, expect.any(File), {
      nombre: 'Acta de Inicio firmada',
      subetapaId: 21,
    })
  })

  it('un acta que no es PDF no se sube y dice qué se espera', async () => {
    const { subirDocumento } = await import('@/services/documentoService')
    const { campoActa } = montar()

    fireEvent.change(campoActa, { target: { files: [archivo('acta.docx', 'application/msword', 1)] } })

    expect(await screen.findByText(/tiene que ser el PDF/)).toBeInTheDocument()
    expect(subirDocumento).not.toHaveBeenCalled()
  })

  /**
   * Un escaneo de 30 MB viajaba entero por los datos del teléfono para que el
   * servidor lo rechazara al final (revisión del 23-12-2026).
   */
  it('un archivo de más de 20 MB no se sube y dice cuánto pesa y cuánto se admite', async () => {
    const { subirDocumento } = await import('@/services/documentoService')
    const { campoActa, campoEvidencia } = montar()

    fireEvent.change(campoActa, { target: { files: [archivo('acta.pdf', 'application/pdf', 31.4)] } })
    expect(await screen.findByText(/pesa 31\.4 MB y el máximo son 20 MB/)).toBeInTheDocument()

    fireEvent.change(campoEvidencia, { target: { files: [archivo('correo.png', 'image/png', 25)] } })
    expect(await screen.findByText(/pesa 25\.0 MB y el máximo son 20 MB/)).toBeInTheDocument()

    expect(subirDocumento).not.toHaveBeenCalled()
  })

  it('justo 20 MB sí se sube', async () => {
    const { subirDocumento } = await import('@/services/documentoService')
    vi.mocked(subirDocumento).mockResolvedValue(undefined as never)
    const { campoEvidencia, onCargado } = montar()

    fireEvent.change(campoEvidencia, { target: { files: [archivo('correo.pdf', 'application/pdf', 20)] } })

    await waitFor(() => expect(onCargado).toHaveBeenCalled())
    expect(subirDocumento).toHaveBeenCalledWith(7, expect.any(File), {
      nombre: 'Evidencia del envío del acta',
      subetapaId: 21,
    })
  })

  it('si el servidor rechaza el archivo, dice su motivo y deja volver a intentar', async () => {
    const { subirDocumento } = await import('@/services/documentoService')
    const { ApiError } = await import('@/services/api/client')
    vi.mocked(subirDocumento).mockRejectedValue(new ApiError(400, 'El PDF está dañado o no se puede abrir.'))
    const { campoActa, onCargado } = montar()

    fireEvent.change(campoActa, { target: { files: [archivo('acta.pdf', 'application/pdf', 1)] } })

    expect(await screen.findByText('El PDF está dañado o no se puede abrir.')).toBeInTheDocument()
    expect(onCargado).not.toHaveBeenCalled()
    expect(screen.getAllByRole('button', { name: 'Cargar' })[0]).toBeEnabled()
  })
})
