import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Registros, { type Registro } from './Registros'
import { guardarArchivo } from '@/services/guardarArchivo'

vi.mock('@/services/guardarArchivo', () => ({
  guardarArchivo: vi.fn(),
}))

const registro: Registro = {
  id: 'r1',
  tipo: 'Documento',
  accion: 'Documento firmado',
  actor: 'Ana Gómez',
  fecha: '02/10/2026 15:15',
  asunto: 'Acta de Inicio firmada.',
}

function exportar() {
  render(<Registros extra={[registro]} />)
  fireEvent.click(screen.getByRole('button', { name: /descargar registros/i }))
}

// Exportar la bitácora descartaba el resultado y el error de guardarArchivo: en
// el APK, ni al guardar ni al fallar pasaba nada visible (el síntoma de MDL-184).
describe('Registros · descargar en CSV', () => {
  beforeEach(() => {
    vi.mocked(guardarArchivo).mockReset()
  })

  it('en el teléfono confirma que quedó guardado', async () => {
    vi.mocked(guardarArchivo).mockResolvedValue('guardado')

    exportar()

    expect(await screen.findByRole('status')).toHaveTextContent(
      /sicot-registros-.*\.csv» quedó guardado en el teléfono/,
    )
  })

  it('si no se pudo escribir, lo dice', async () => {
    vi.mocked(guardarArchivo).mockRejectedValue(new Error('permiso denegado'))

    exportar()

    expect(await screen.findByRole('alert')).toHaveTextContent(/no se pudo guardar/i)
  })

  it('en el navegador no añade nada: el gestor de descargas ya avisa', async () => {
    vi.mocked(guardarArchivo).mockResolvedValue('navegador')

    exportar()

    await vi.waitFor(() => expect(guardarArchivo).toHaveBeenCalled())
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

/** Exporta `registros` y devuelve el texto del CSV que se iba a guardar. */
async function csvDe(registros: Registro[]): Promise<string> {
  vi.mocked(guardarArchivo).mockResolvedValue('navegador')
  render(<Registros extra={registros} />)
  fireEvent.click(screen.getByRole('button', { name: /descargar registros/i }))
  await vi.waitFor(() => expect(guardarArchivo).toHaveBeenCalled())
  const blob = vi.mocked(guardarArchivo).mock.calls[0][0] as Blob
  return await new Promise<string>((resolver) => {
    const lector = new FileReader()
    lector.onload = () => resolver(String(lector.result))
    lector.readAsText(blob)
  })
}

describe('Registros · contenido del CSV', () => {
  beforeEach(() => {
    vi.mocked(guardarArchivo).mockReset()
  })

  it('va en columnas separadas por punto y coma, con las comillas dobladas', async () => {
    const csv = await csvDe([{ ...registro, asunto: 'Acta «de inicio» con "comillas".' }])
    const lineas = csv.replace(/^\uFEFF/, '').split('\r\n')

    expect(lineas[0]).toBe('"Fecha";"Tipo";"Acción";"Responsable";"Descripción"')
    expect(lineas[1]).toBe(
      '"02/10/2026 15:15";"Documento";"Documento firmado";"Ana Gómez";"Acta «de inicio» con ""comillas""."',
    )
  })

  /**
   * Excel ejecuta como fórmula una celda que empieza por =, +, -, @,
   * tabulador o retorno aunque vaya entre comillas. El nombre de quien actuó
   * lo escribe una persona (Gestión, al invitar a un supervisor). Hasta el
   * 21-12-2026 esas celdas salían tal cual.
   */
  it('una celda que Excel tomaría por fórmula sale como texto', async () => {
    const csv = await csvDe([
      { ...registro, actor: '=HIPERVINCULO("http://ejemplo.invalid";"clic")', asunto: '+57 300 1234567' },
      { ...registro, id: 'r2', actor: '@SUMA(A1:A9)', asunto: '-1+1' },
    ])
    const lineas = csv.replace(/^\uFEFF/, '').split('\r\n')

    expect(lineas[1]).toContain(`"'=HIPERVINCULO(""http://ejemplo.invalid"";""clic"")"`)
    expect(lineas[1]).toContain(`"'+57 300 1234567"`)
    expect(lineas[2]).toContain(`"'@SUMA(A1:A9)"`)
    expect(lineas[2]).toContain(`"'-1+1"`)
    // Lo demás no se toca.
    expect(lineas[1]).toContain('"Documento firmado"')
  })
})

// Con el servidor caído, o mientras la respuesta venía en camino, la bitácora
// decía «Aún no hay acciones registradas»: falso sobre un contrato con historia.
describe('Registros · cargando, error y vacío de verdad', () => {
  it('mientras consulta no dice que no haya acciones', () => {
    render(<Registros extra={[]} estado="cargando" />)

    expect(screen.getByRole('status')).toHaveTextContent(/consultando la bitácora/i)
    expect(screen.queryByText(/aún no hay acciones registradas/i)).not.toBeInTheDocument()
  })

  it('si la consulta falló lo dice y ofrece reintentar', () => {
    const reintentar = vi.fn()
    render(<Registros extra={[]} estado="error" onReintentar={reintentar} />)

    expect(screen.getByRole('alert')).toHaveTextContent(/no se pudo consultar la bitácora/i)
    expect(screen.queryByText(/aún no hay acciones registradas/i)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(reintentar).toHaveBeenCalledOnce()
  })

  it('solo con la respuesta en la mano dice que está vacía', () => {
    render(<Registros extra={[]} estado="listo" />)

    expect(screen.getByText(/aún no hay acciones registradas/i)).toBeInTheDocument()
  })

  it('un refresco fallido no tapa la lista que ya se veía', () => {
    render(<Registros extra={[registro]} estado="error" />)

    expect(screen.getByText('Acta de Inicio firmada.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
