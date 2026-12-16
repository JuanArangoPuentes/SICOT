import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import EvidenciaFotografica from './EvidenciaFotografica'
import { documento } from '@/test/dobles'

/**
 * Lo que se comprueba aquí es lo que hace evidencia a una evidencia: que la
 * foto llegue al servidor <b>asociada a su subetapa</b> y <b>tal como salió de
 * la cámara</b>. Si se enviara sin subetapa, la foto quedaría colgando del
 * contrato y nadie la encontraría en el paso; si se reenvasara en el navegador,
 * perdería la fecha y la ubicación que el teléfono escribe dentro.
 */
vi.mock('@/services/documentoService', () => ({
  subirDocumento: vi.fn(),
}))

const { subirDocumento } = await import('@/services/documentoService')

function fotoDePrueba(nombre = 'entrega.jpg', bytes = 1024) {
  return new File([new Uint8Array(bytes)], nombre, { type: 'image/jpeg' })
}

describe('EvidenciaFotografica', () => {
  beforeEach(() => {
    vi.mocked(subirDocumento).mockReset()
    // jsdom no implementa las URL de objeto, que son las de la vista previa.
    URL.createObjectURL = vi.fn(() => 'blob:vista-previa')
    URL.revokeObjectURL = vi.fn()
  })

  it('ofrece tomar la foto con la cámara y elegir una ya tomada', () => {
    render(<EvidenciaFotografica contratoId={1} subetapaApiId={77} codigoSubetapa="3.2" onCargada={() => {}} />)

    expect(screen.getByRole('button', { name: /Tomar foto de la entrega/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Elegir una foto/i })).toBeTruthy()
  })

  it('envía la foto sin modificarla y asociada a la subetapa', async () => {
    vi.mocked(subirDocumento).mockResolvedValue({ id: 9, nombre: 'Evidencia fotográfica 3.2 — entrega.jpg' } as never)
    const onCargada = vi.fn()
    const { container } = render(
      <EvidenciaFotografica contratoId={4} subetapaApiId={77} codigoSubetapa="3.2" onCargada={onCargada} />,
    )

    const foto = fotoDePrueba()
    const campos = container.querySelectorAll('input[type="file"]')
    fireEvent.change(campos[0], { target: { files: [foto] } })
    fireEvent.click(screen.getByRole('button', { name: /Cargar evidencia/i }))

    await waitFor(() => expect(subirDocumento).toHaveBeenCalledTimes(1))
    const [contratoId, archivo, opciones] = vi.mocked(subirDocumento).mock.calls[0]
    expect(contratoId).toBe(4)
    // El mismo objeto File que entregó la cámara: ni recomprimido ni recortado.
    expect(archivo).toBe(foto)
    expect(opciones?.subetapaId).toBe(77)
    await waitFor(() => expect(onCargada).toHaveBeenCalled())
  })

  // `image/*` es lo que hace que la app de Android abra la cámara: wry solo la
  // abre si esa cadena está literalmente entre los tipos aceptados. Con
  // `image/jpeg,image/png` abría el selector de la galería (emulador de Android
  // 14, 23-09-2026). El tipo real lo valida el backend por los bytes.
  it('el campo de la cámara pide la cámara trasera con el tipo que la app de Android sabe abrir', () => {
    const { container } = render(
      <EvidenciaFotografica contratoId={1} subetapaApiId={77} codigoSubetapa="3.1" onCargada={() => {}} />,
    )

    const [campoCamara, campoGaleria] = container.querySelectorAll('input[type="file"]')
    expect(campoCamara.getAttribute('capture')).toBe('environment')
    expect(campoCamara.getAttribute('accept')).toBe('image/*')
    expect(campoGaleria.getAttribute('accept')).toBe('image/jpeg,image/png')
  })

  it('dice qué pasó cuando el servidor rechaza la foto, sin dar por cargada la evidencia', async () => {
    vi.mocked(subirDocumento).mockRejectedValue(new Error('sin conexión'))
    const { container } = render(
      <EvidenciaFotografica contratoId={1} subetapaApiId={77} codigoSubetapa="3.2" onCargada={() => {}} />,
    )

    fireEvent.change(container.querySelectorAll('input[type="file"]')[0], {
      target: { files: [fotoDePrueba()] },
    })
    fireEvent.click(screen.getByRole('button', { name: /Cargar evidencia/i }))

    await screen.findByText(/No se pudo cargar la foto/i)
    expect(screen.queryByText(/Evidencia cargada/i)).toBeNull()
  })

  it('rechaza en el teléfono una foto mayor que el tope del servidor, sin gastar la subida', () => {
    const { container } = render(
      <EvidenciaFotografica contratoId={1} subetapaApiId={77} codigoSubetapa="3.2" onCargada={() => {}} />,
    )

    const enorme = fotoDePrueba('panoramica.jpg', 21 * 1024 * 1024)
    fireEvent.change(container.querySelectorAll('input[type="file"]')[0], { target: { files: [enorme] } })

    expect(screen.getByText(/el máximo son 20 MB/i)).toBeTruthy()
    // Revisión del 25-09-2026: el botón seguía activo y la subía igual.
    const cargar = screen.getByRole('button', { name: /Cargar evidencia/i })
    expect((cargar as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(cargar)
    expect(subirDocumento).not.toHaveBeenCalled()
  })

  // Lo que el backend leyó del EXIF al cargarla (MDL-205). Las fechas se escriben
  // en UTC y se muestran en la hora del Centro: 19:03 UTC son las 14:03 de Bogotá.
  async function cargarDesde(campo: 0 | 1, respuesta: Parameters<typeof documento>[0]) {
    vi.mocked(subirDocumento).mockResolvedValue(
      documento({ tipo: 'IMAGEN', nombre: 'Evidencia fotográfica 3.2 — entrega.jpg', ...respuesta }),
    )
    const { container } = render(
      <EvidenciaFotografica contratoId={1} subetapaApiId={77} codigoSubetapa="3.2" onCargada={() => {}} />,
    )
    fireEvent.change(container.querySelectorAll('input[type="file"]')[campo], { target: { files: [fotoDePrueba()] } })
    fireEvent.click(screen.getByRole('button', { name: /Cargar evidencia/i }))
    await screen.findByText(/Evidencia cargada/i)
  }

  it('después de cargarla dice cuándo y dónde se tomó la foto según sus metadatos, y cuándo la recibió el servidor', async () => {
    await cargarDesde(0, {
      capturaFecha: '2026-09-23T19:03:00Z',
      capturaLatitud: 6.17194,
      capturaLongitud: -75.61139,
    })

    // Hallazgo M13: el EXIF lo escribe el teléfono y se puede editar; no se
    // presenta como un hecho, sino como lo que dice el archivo.
    expect(
      screen.getByText(
        /Según los metadatos del archivo \(no verificados\): tomada el 23\/09\/2026 a las 14:03 en 6\.17194, -75\.61139/,
      ),
    ).toBeTruthy()
    // La hora de recepción sí la pone el servidor (10:00 UTC son las 05:00 en Bogotá).
    expect(screen.getByText(/Recibida por el servidor el 05\/03\/2026 a las 05:00/)).toBeTruthy()
  })

  it('si la foto no trae los datos lo dice, en vez de callarlo', async () => {
    await cargarDesde(0, {})

    expect(screen.getByText(/La foto no trae fecha ni ubicación/)).toBeTruthy()
    // Salió de la cámara: la galería no tiene nada que ver con que falte.
    expect(screen.queryByText(/Android puede haberle quitado la ubicación/)).toBeNull()
  })

  it('a una foto de la galería sin ubicación le explica por qué y cómo conservarla', async () => {
    await cargarDesde(1, { capturaFecha: '2026-09-23T19:03:00Z' })

    expect(screen.getByText(/tomada el 23\/09\/2026 a las 14:03; no trae ubicación/)).toBeTruthy()
    expect(screen.getByText(/Android puede haberle quitado la ubicación/)).toBeTruthy()
  })

  // En la app de Android, negar el permiso de cámara cierra el selector sin foto
  // y sin ningún mensaje. El navegador lo anuncia con el evento `cancel`.
  it('si la cámara se cierra sin foto, lo dice y ofrece una salida', () => {
    const { container } = render(
      <EvidenciaFotografica contratoId={1} subetapaApiId={77} codigoSubetapa="3.2" onCargada={() => {}} />,
    )

    fireEvent(container.querySelectorAll('input[type="file"]')[0], new Event('cancel'))

    expect(screen.getByText(/No se tomó ninguna foto/)).toBeTruthy()
    expect(screen.getByText(/Aplicaciones › SICOT › Permisos/)).toBeTruthy()
  })

  it('después de «Agregar otra» sigue avisando si la cámara se cierra sin foto', async () => {
    await cargarDesde(0, {})
    fireEvent.click(screen.getByRole('button', { name: /Agregar otra/i }))

    fireEvent(document.querySelectorAll('input[type="file"]')[0], new Event('cancel'))

    expect(screen.getByText(/No se tomó ninguna foto/)).toBeTruthy()
  })
})
