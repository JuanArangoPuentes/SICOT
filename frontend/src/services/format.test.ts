import { describe, expect, it } from 'vitest'
import { describirCaptura, fechaDelCentro } from './format'

describe('fechaDelCentro', () => {
  // Un documento generado el 30/09 a las 20:15 en Colombia llega como 01:15Z
  // del 01/10. Cortar el texto daba el 01/10; la fecha del Centro es el 30/09.
  it('da la fecha en la hora del Centro, no en UTC', () => {
    expect(fechaDelCentro('2026-10-01T01:15:00Z')).toBe('30/09/2026')
    expect(fechaDelCentro('2026-10-01T05:00:00Z')).toBe('01/10/2026')
  })

  it('sin fecha, o con una que no se puede leer, no inventa ninguna', () => {
    expect(fechaDelCentro(null)).toBe('—')
    expect(fechaDelCentro('no es una fecha')).toBe('—')
  })
})

describe('describirCaptura', () => {
  // Hallazgo M13: la fecha y el GPS los escribe el teléfono en el archivo y se
  // pueden editar. Se dicen como lo que dice el archivo, no como un hecho, y al
  // lado de la hora en que el servidor la recibió.
  const foto = {
    tipo: 'IMAGEN',
    capturaFecha: '2026-09-23T19:03:00Z',
    capturaLatitud: 6.17194,
    capturaLongitud: -75.61139,
    fechaSubida: '2026-09-24T13:30:00Z',
  }

  it('dice que el dato sale de los metadatos y que no está verificado', () => {
    expect(describirCaptura(foto)).toBe(
      'Según los metadatos del archivo (no verificados): tomada el 23/09/2026 a las 14:03 en 6.17194, -75.61139. ' +
        'Recibida por el servidor el 24/09/2026 a las 08:30',
    )
  })

  it('nunca lo presenta como un hecho («Tomada el…» a secas)', () => {
    for (const doc of [
      foto,
      { ...foto, capturaLatitud: null, capturaLongitud: null },
      { ...foto, capturaFecha: null },
    ]) {
      expect(describirCaptura(doc)).toMatch(/^Según los metadatos del archivo \(no verificados\): tomada /)
    }
  })

  it('sin hora de recepción no la inventa', () => {
    expect(describirCaptura({ ...foto, fechaSubida: undefined })).not.toContain('Recibida')
  })

  it('si no trae nada lo dice, con la hora de recepción igual', () => {
    expect(describirCaptura({ ...foto, capturaFecha: null, capturaLatitud: null, capturaLongitud: null })).toBe(
      'La foto no trae fecha ni ubicación en sus metadatos. Recibida por el servidor el 24/09/2026 a las 08:30',
    )
  })

  it('un documento que no es foto no tiene captura', () => {
    expect(describirCaptura({ ...foto, tipo: 'PDF' })).toBeNull()
  })
})
