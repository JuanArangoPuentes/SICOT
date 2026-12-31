import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { documento } from '@/test/dobles'
import type { DocumentoResponse } from '@/services/api/types'
import ActaFirmadaYEnvio, { actaDeGestion, piezasCargadas } from './ActaFirmadaYEnvio'

vi.mock('@/services/documentoService', () => ({
  subirDocumento: vi.fn(),
  verDocumento: vi.fn(),
  asociarASubetapa: vi.fn(),
}))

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

/** El acta que Gestión cargó con el contrato: sin paso, con el nombre que le pone la carga. */
const DE_GESTION = documento({
  id: 40,
  subetapaId: null,
  nombre: 'Acta de Inicio (cargada por Gestión)',
  fechaSubida: '2027-01-12T14:00:00Z',
})

/**
 * Hasta el 31-12-2026 el supervisor cargaba otra vez el acta que Gestión ya
 * había subido: el paso no la reconocía y nadie le decía que estaba.
 */
describe('el acta que ya cargó Gestión', () => {
  const montarCon = (documentos: DocumentoResponse[], onCargado = vi.fn()) => {
    render(<ActaFirmadaYEnvio contratoId={7} subetapaApiId={21} documentos={documentos} onCargado={onCargado} />)
    return onCargado
  }

  it('dice cuándo la cargó, la abre y la usa sin volver a subirla', async () => {
    const { asociarASubetapa, subirDocumento, verDocumento } = await import('@/services/documentoService')
    vi.mocked(subirDocumento).mockReset()
    vi.mocked(verDocumento).mockResolvedValue('abierto')
    vi.mocked(asociarASubetapa).mockResolvedValue(undefined as never)
    const onCargado = montarCon([DE_GESTION])

    expect(screen.getByText(/Gestión ya cargó el acta el 12\/01\/2027/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ver el acta que cargó Gestión' }))
    await waitFor(() => expect(verDocumento).toHaveBeenCalledWith(7, 40, DE_GESTION.nombre))

    fireEvent.click(await screen.findByRole('button', { name: 'Usar esta, ya está firmada' }))
    await waitFor(() => expect(onCargado).toHaveBeenCalled())
    expect(asociarASubetapa).toHaveBeenCalledWith(7, 40, 21)
    expect(subirDocumento).not.toHaveBeenCalled()
  })

  it('una vez en el paso cuenta como el acta, no como la evidencia', () => {
    const { acta, evidencia } = piezasCargadas([{ ...DE_GESTION, subetapaId: 21 }], 21)
    expect(acta?.id).toBe(40)
    expect(evidencia).toBeUndefined()
  })

  it('si no se puede usar, dice por qué', async () => {
    const { asociarASubetapa } = await import('@/services/documentoService')
    const { ApiError } = await import('@/services/api/client')
    vi.mocked(asociarASubetapa).mockRejectedValue(new ApiError(409, 'Ese documento ya es de otro sub-paso.'))
    const onCargado = montarCon([DE_GESTION])
    fireEvent.click(screen.getByRole('button', { name: 'Usar esta, ya está firmada' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ese documento ya es de otro sub-paso.')
    expect(onCargado).not.toHaveBeenCalled()
  })

  it('no ofrece un acta redactada por SICOT, ni otra cosa, ni cuando el paso ya tiene la suya', () => {
    expect(actaDeGestion([{ ...DE_GESTION, generadoPorIa: true }])).toBeUndefined()
    expect(actaDeGestion([{ ...DE_GESTION, nombre: 'factura.pdf' }])).toBeUndefined()
    expect(actaDeGestion([{ ...DE_GESTION, nombre: 'escaneo.pdf', formatoCodigo: 'GCCON-F-018' }])?.id).toBe(40)

    montarCon([DE_GESTION, documento({ id: 41, subetapaId: 21, nombre: 'Acta de Inicio firmada' })])
    expect(screen.queryByText(/Gestión ya cargó/)).not.toBeInTheDocument()
  })
})

describe('cargar otra', () => {
  it('sube un archivo nuevo y muestra el más reciente, sin importar el orden en que lleguen', async () => {
    const { subirDocumento } = await import('@/services/documentoService')
    vi.mocked(subirDocumento)
      .mockReset()
      .mockResolvedValue(undefined as never)
    const vieja = documento({
      id: 1,
      subetapaId: 21,
      nombre: 'Acta de Inicio firmada',
      tamanioBytes: 1024,
      fechaSubida: '2027-01-12T14:00:00Z',
    })
    const nueva = { ...vieja, id: 2, tamanioBytes: 2048, fechaSubida: '2027-01-13T14:00:00Z' }
    expect(piezasCargadas([vieja, nueva], 21).acta?.id).toBe(2)
    expect(piezasCargadas([nueva, vieja], 21).acta?.id).toBe(2)
    // Dos actas no son el acta y la evidencia.
    expect(piezasCargadas([nueva, vieja], 21).evidencia).toBeUndefined()

    const { container } = render(
      <ActaFirmadaYEnvio contratoId={7} subetapaApiId={21} documentos={[vieja]} onCargado={vi.fn()} />,
    )
    const campo = container.querySelector<HTMLInputElement>('input[type="file"]')!
    const abrir = vi.spyOn(campo, 'click')
    fireEvent.click(screen.getByRole('button', { name: 'Cargar otra: Acta de Inicio firmada' }))
    expect(abrir).toHaveBeenCalled()
    fireEvent.change(campo, { target: { files: [archivo('acta-buena.pdf', 'application/pdf', 1)] } })
    await waitFor(() => expect(subirDocumento).toHaveBeenCalledTimes(1))
  })
})
