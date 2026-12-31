import { describe, expect, it } from 'vitest'
import type { DocumentoLeido } from '@/services/api/types'
import { explicacionDe, motivoParaNoCargar, opcionesDeSubida } from './archivosDeLaCarga'

const leido = (parcial: Partial<DocumentoLeido> = {}): DocumentoLeido => ({
  nombre: 'archivo.pdf',
  tipo: 'ACTA_INICIO',
  codigo: 'GCCON-F-018',
  version: '06',
  leido: true,
  motivo: null,
  aportaDatos: true,
  ...parcial,
})
const pdf = (nombre: string, bytes = 10) => {
  const f = new File(['x'], nombre)
  Object.defineProperty(f, 'size', { value: bytes })
  return f
}

describe('explicacionDe', () => {
  it('da el visto bueno al acta con su código y su versión', () => {
    expect(explicacionDe(leido(), true)).toEqual({ sirve: true, texto: 'Acta de Inicio (GCCON-F-018 V.06)' })
  })

  it('a una factura le dice qué es y qué subir en su lugar', () => {
    const factura = leido({ tipo: 'FACTURA', codigo: null, version: null, aportaDatos: false })
    expect(explicacionDe(factura, false)).toEqual({
      sirve: false,
      texto:
        'Parece una factura electrónica. No sirve para registrar el contrato: suba el Acta de Inicio o la Designación.',
    })
    // Con el acta al lado no es un error: solo no aporta.
    expect(explicacionDe(factura, true).texto).toBe(
      'Parece una factura electrónica. De él no se toman datos del contrato.',
    )
  })

  it('de lo que no se pudo leer dice la causa y qué hacer', () => {
    const sinLeer = (motivo: string) =>
      explicacionDe(leido({ leido: false, tipo: 'NO_RECONOCIDO', aportaDatos: false, motivo }), false).texto
    expect(sinLeer('es una imagen escaneada')).toBe(
      'No pudimos leerlo porque es una imagen escaneada. Escriba a mano los datos que trae.',
    )
    expect(sinLeer('está protegido con contraseña')).toMatch(/Guárdelo sin contraseña/)
    expect(sinLeer('está dañado')).toMatch(/descargue el archivo otra vez/)
  })

  it('un acta en blanco no recibe el visto bueno', () => {
    expect(explicacionDe(leido({ aportaDatos: false }), false)).toMatchObject({
      sirve: false,
      texto: expect.stringContaining('está en blanco'),
    })
  })
})

describe('opcionesDeSubida', () => {
  const formatos = [{ id: 18, codigo: 'GCCON-F-018' }]
  const archivo = pdf('escaneo.pdf')

  it('guarda el acta con un nombre reconocible y su formato', () => {
    expect(opcionesDeSubida({ archivo, leido: leido() }, formatos)).toEqual({
      nombre: 'Acta de Inicio (cargada por Gestión)',
      formatoId: 18,
    })
    // Sin catálogo se guarda igual, sin la etiqueta.
    expect(opcionesDeSubida({ archivo, leido: leido() }, [])?.formatoId).toBeUndefined()
  })

  it('el acta escaneada también, si Gestión dice que lo es', () => {
    const sinLeer = leido({ leido: false, tipo: 'NO_RECONOCIDO', aportaDatos: false })
    expect(opcionesDeSubida({ archivo, leido: sinLeer }, formatos)).toBeUndefined()
    expect(opcionesDeSubida({ archivo, leido: sinLeer, dichoPorGestion: 'ACTA_INICIO' }, formatos)?.nombre).toBe(
      'Acta de Inicio (cargada por Gestión)',
    )
  })

  it('un formato en blanco o una factura conservan su nombre', () => {
    expect(opcionesDeSubida({ archivo, leido: leido({ aportaDatos: false }) }, formatos)).toBeUndefined()
    expect(opcionesDeSubida({ archivo, leido: leido({ tipo: 'FACTURA' }) }, formatos)).toBeUndefined()
  })
})

describe('motivoParaNoCargar', () => {
  it('acepta PDF y Word', () => {
    expect(motivoParaNoCargar([pdf('acta.PDF'), pdf('designacion.docx')])).toBeNull()
  })

  it('dice cuál archivo no sirve, o que son demasiados', () => {
    expect(motivoParaNoCargar([pdf('acta.pdf'), pdf('foto.jpg')])).toMatch(/«foto\.jpg» no se puede leer aquí/)
    expect(motivoParaNoCargar(Array.from({ length: 7 }, (_, i) => pdf(`${i}.pdf`)))).toMatch(/Eligió 7 archivos/)
  })
})
