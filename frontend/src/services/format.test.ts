import { describe, expect, it } from 'vitest'
import {
  describirCaptura,
  diasHasta,
  fechaDelCentro,
  formatBytes,
  formatCOP,
  formatFecha,
  hoyEnElCentro,
  vigenciaEnPalabras,
  diasEnPalabras,
} from './format'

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

// La víspera y el último día de un contrato, a las 8 de la noche en Colombia
// (ya el día siguiente en UTC). Hasta el 22-12-2026 la vigencia contaba horas
// desde la medianoche UTC y a esa hora decía un día de menos.
describe('diasHasta', () => {
  const enBogota = (fechaYHora: string) => new Date(`${fechaYHora}-05:00`).getTime()

  it('la víspera del vencimiento falta 1 día, también de noche', () => {
    expect(diasHasta('2026-12-15', enBogota('2026-12-14T08:00:00'))).toBe(1)
    expect(diasHasta('2026-12-15', enBogota('2026-12-14T20:00:00'))).toBe(1)
    expect(diasHasta('2026-12-15', enBogota('2026-12-14T23:59:00'))).toBe(1)
  })

  it('el último día es hoy hasta la medianoche de Colombia, y después ya pasó', () => {
    expect(diasHasta('2026-12-15', enBogota('2026-12-15T00:01:00'))).toBe(0)
    expect(diasHasta('2026-12-15', enBogota('2026-12-15T21:00:00'))).toBe(0)
    expect(diasHasta('2026-12-15', enBogota('2026-12-16T00:01:00'))).toBe(-1)
  })

  it('cuenta días de calendario aunque haya fin de mes o de año por medio', () => {
    expect(diasHasta('2027-01-09', enBogota('2026-12-22T10:00:00'))).toBe(18)
    expect(diasHasta('2026-03-01', enBogota('2026-02-27T10:00:00'))).toBe(2)
  })

  it('acepta la fecha con hora que mandan algunos datos y no inventa nada si no hay fecha', () => {
    expect(diasHasta('2026-12-28T12:00:00Z', enBogota('2026-12-18T07:00:00'))).toBe(10)
    expect(diasHasta(null)).toBeNull()
    expect(diasHasta('')).toBeNull()
    expect(diasHasta('sin fecha')).toBeNull()
  })
})

describe('hoyEnElCentro', () => {
  it('a las 8 de la noche en Colombia sigue siendo hoy, aunque en UTC ya sea mañana', () => {
    expect(hoyEnElCentro(new Date('2026-12-14T20:00:00-05:00').getTime())).toBe('2026-12-14')
  })
})

describe('vigenciaEnPalabras', () => {
  it('dice vencido, último día, 1 día en singular, N días o la raya sin dato', () => {
    expect(vigenciaEnPalabras(null)).toBe('—')
    expect(vigenciaEnPalabras(-3)).toBe('Vencido')
    expect(vigenciaEnPalabras(0)).toBe('Último día')
    expect(vigenciaEnPalabras(1)).toBe('1 día')
    expect(vigenciaEnPalabras(45)).toBe('45 días')
  })
})

describe('diasEnPalabras', () => {
  it('dice 1 día en singular y los demás en plural', () => {
    expect(diasEnPalabras(1)).toBe('1 día')
    expect(diasEnPalabras(0)).toBe('0 días')
    expect(diasEnPalabras(12)).toBe('12 días')
  })
})

// ── Pruebas de mutación (Stryker, 30-12-2026) ───────────────────────────────
// Lo que sigue cierra mutantes que sobrevivían: un valor del contrato sin
// formato o con decimales, una fecha a medias mostrada como si estuviera
// completa, o un tamaño de archivo mal contado en el aviso del límite de 20 MB.

describe('formatCOP', () => {
  it('escribe el valor en pesos, sin decimales y con puntos de miles', () => {
    expect(formatCOP(1_500_000)).toMatch(/^\$\s1\.500\.000$/)
    expect(formatCOP(1_500_000.6)).toMatch(/1\.500\.001$/)
    expect(formatCOP(0)).toMatch(/^\$\s0$/)
  })

  it('sin valor pone la raya, no «$ 0»', () => {
    expect(formatCOP(null)).toBe('—')
    expect(formatCOP(undefined)).toBe('—')
  })
})

describe('formatFecha', () => {
  it('pasa la fecha ISO a dd/mm/aaaa, también si trae hora', () => {
    expect(formatFecha('2026-12-30')).toBe('30/12/2026')
    expect(formatFecha('2026-12-30T22:15:00Z')).toBe('30/12/2026')
  })

  it('una fecha a medias o vacía pone la raya en vez de una fecha incompleta', () => {
    expect(formatFecha(null)).toBe('—')
    expect(formatFecha('')).toBe('—')
    expect(formatFecha('2026')).toBe('—')
    expect(formatFecha('2026-12')).toBe('—')
  })
})

describe('diasHasta con una fecha a medias', () => {
  it('sin el día o sin el mes no cuenta nada', () => {
    const ahora = Date.parse('2026-12-30T15:00:00Z')
    expect(diasHasta('2026-12', ahora)).toBeNull()
    expect(diasHasta('2026', ahora)).toBeNull()
    expect(diasHasta('2026-12-31', ahora)).toBe(1)
  })
})

describe('describirCaptura con la ubicación a medias', () => {
  it('con solo la latitud o solo la longitud dice que no trae ubicación', () => {
    const base = { tipo: 'IMAGEN', capturaFecha: '2026-12-30T15:00:00Z' }
    for (const doc of [
      { ...base, capturaLatitud: 6.2, capturaLongitud: null },
      { ...base, capturaLatitud: null, capturaLongitud: -75.6 },
    ]) {
      const texto = describirCaptura(doc)
      expect(texto).toContain('no trae ubicación')
      expect(texto).not.toMatch(/\ben -?\d/)
    }
  })
})

describe('formatBytes', () => {
  it('cuenta bytes, KB y MB en sus límites', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1023)).toBe('1023 B')
    expect(formatBytes(1024)).toBe('1.0 KB')
    expect(formatBytes(9 * 1024)).toBe('9.0 KB')
    expect(formatBytes(10 * 1024)).toBe('10 KB')
    expect(formatBytes(1024 * 1024 - 1)).toBe('1024 KB')
    expect(formatBytes(1024 * 1024)).toBe('1.0 MB')
    expect(formatBytes(20 * 1024 * 1024)).toBe('20.0 MB')
    expect(formatBytes(5.5 * 1024 * 1024)).toBe('5.5 MB')
  })
})
