import { describe, expect, it } from 'vitest'
import {
  displayAIso,
  fechaDisplayValida,
  mismaPersona,
  motivoDeFechaMalEscrita,
  parseValor,
  parseVigencia,
} from './lecturaDeLaFicha'

// Lo que Gestión registra sale de aquí: un valor mal leído o una fecha
// cruzada llegan tal cual a la ficha del contrato y a sus documentos.
describe('parseValor', () => {
  it('lee el número que devuelve la API, con o sin centavos', () => {
    expect(parseValor('45900300')).toBe(45900300)
    expect(parseValor('45900300.5')).toBe(45900300.5)
    expect(parseValor('45900300.50')).toBe(45900300.5)
  })

  it('lee el valor como se escribe en Colombia, sin multiplicar los centavos', () => {
    expect(parseValor('45.900.300,50')).toBe(45900300.5)
    expect(parseValor('$ 1.500.000,5')).toBe(1500000.5)
    expect(parseValor('1.234')).toBe(1234)
  })

  it('lee la coma de miles y el punto decimal, como lo muestra el SECOP, sin multiplicar por cien', () => {
    expect(parseValor('45,900,300.00')).toBe(45900300)
    expect(parseValor('$ 29,462.51')).toBe(29462.51)
    expect(parseValor('$45,900,300')).toBe(45900300)
    expect(parseValor('1,500')).toBe(1500)
  })

  it('saca la cifra del texto que trae la extracción', () => {
    expect(parseValor('DIEZ MILLONES DE PESOS ($10.000.000 COP)')).toBe(10000000)
  })

  it('sin una cifra mayor que cero no hay valor', () => {
    expect(parseValor('')).toBeNull()
    expect(parseValor('   ')).toBeNull()
    expect(parseValor('sin valor')).toBeNull()
    expect(parseValor('0')).toBeNull()
    expect(parseValor('0,00')).toBeNull()
  })
})

describe('parseVigencia', () => {
  it('lee el inicio y el fin a cada lado del guion', () => {
    expect(parseVigencia('01/03/2026 – 15/12/2026')).toEqual({ inicio: '2026-03-01', fin: '2026-12-15' })
    expect(parseVigencia('01/03/2026 - 15/12/2026')).toEqual({ inicio: '2026-03-01', fin: '2026-12-15' })
  })

  it('conserva la fecha que sí se conoce aunque falte la otra', () => {
    expect(parseVigencia('— – 15/12/2026')).toEqual({ inicio: null, fin: '2026-12-15' })
    expect(parseVigencia('01/03/2026 – —')).toEqual({ inicio: '2026-03-01', fin: null })
  })

  it('sin guion, toma las dos primeras fechas del texto', () => {
    expect(parseVigencia('del 01/03/2026 al 15/12/2026')).toEqual({ inicio: '2026-03-01', fin: '2026-12-15' })
  })

  it('con una sola fecha y sin guion no adivina cuál es', () => {
    expect(parseVigencia('15/12/2026')).toEqual({ inicio: null, fin: null })
    expect(parseVigencia('')).toEqual({ inicio: null, fin: null })
  })

  it('displayAIso pasa dd/mm/aaaa a aaaa-mm-dd', () => {
    expect(displayAIso('09/10/2026')).toBe('2026-10-09')
  })
})

describe('mismaPersona', () => {
  it('reconoce el nombre corto dentro del completo, sin tildes ni mayúsculas', () => {
    expect(mismaPersona('Alex Zapata', 'ALEX FERNANDO ZAPATA RÍOS')).toBe(true)
    expect(mismaPersona('Álex Zapata', 'alex zapata')).toBe(true)
  })

  it('un solo nombre en común no basta para identificar a nadie', () => {
    expect(mismaPersona('Alex', 'Alex Zapata')).toBe(false)
  })

  it('dos personas distintas con un nombre igual no son la misma', () => {
    expect(mismaPersona('Alex Pérez', 'Alex Zapata Ríos')).toBe(false)
  })
})

describe('fechaDisplayValida y motivoDeFechaMalEscrita', () => {
  it('distingue una fecha que existe de una que solo tiene el formato', () => {
    expect(fechaDisplayValida('28/02/2027')).toBe(true)
    expect(fechaDisplayValida('29/02/2028')).toBe(true)
    expect(fechaDisplayValida('29/02/2027')).toBe(false)
    expect(fechaDisplayValida('31/04/2027')).toBe(false)
    expect(fechaDisplayValida('12/13/2027')).toBe(false)
    expect(fechaDisplayValida('2027-01-12')).toBe(false)
  })

  it('dice qué revisar, y nada si la fecha está bien o vacía', () => {
    const campo = 'la fecha de aprobación de las garantías'
    expect(motivoDeFechaMalEscrita('', campo)).toBeNull()
    expect(motivoDeFechaMalEscrita('  ', campo)).toBeNull()
    expect(motivoDeFechaMalEscrita(' 12/01/2027 ', campo)).toBeNull()
    expect(motivoDeFechaMalEscrita('2027-01-12', campo)).toBe(`Escriba ${campo} como dd/mm/aaaa.`)
    expect(motivoDeFechaMalEscrita('31/02/2027', campo)).toBe(
      `El 31/02/2027 no existe en el calendario: revise ${campo}.`,
    )
  })
})

// ── Pruebas de mutación (Stryker, 30-12-2026) ───────────────────────────────
// Cierran mutantes que sobrevivían: una fecha con texto pegado que pasaba por
// buena, un fin de vigencia que se perdía si el inicio no tenía fecha, y un
// supervisor que no se reconocía según el orden o las tildes de su nombre.

describe('fechaDisplayValida con texto pegado o fechas imposibles', () => {
  it('exige la fecha entera y nada más', () => {
    expect(fechaDisplayValida('01/02/2026')).toBe(true)
    expect(fechaDisplayValida('01/02/2026x')).toBe(false)
    expect(fechaDisplayValida('x01/02/2026')).toBe(false)
    expect(fechaDisplayValida('01/02/20261')).toBe(false)
  })

  it('cada parte tiene que existir: día, mes y año bisiesto', () => {
    expect(fechaDisplayValida('29/02/2028')).toBe(true)
    expect(fechaDisplayValida('29/02/2026')).toBe(false)
    expect(fechaDisplayValida('31/04/2026')).toBe(false)
    expect(fechaDisplayValida('01/13/2026')).toBe(false)
    expect(fechaDisplayValida('00/01/2026')).toBe(false)
  })

  it('el motivo pide el formato si sobra o falta algo alrededor', () => {
    expect(motivoDeFechaMalEscrita('01/02/2026x', 'la fecha')).toBe('Escriba la fecha como dd/mm/aaaa.')
    expect(motivoDeFechaMalEscrita('x01/02/2026', 'la fecha')).toBe('Escriba la fecha como dd/mm/aaaa.')
    expect(motivoDeFechaMalEscrita('  01/02/2026  ', 'la fecha')).toBeNull()
  })
})

describe('parseVigencia con un lado sin fecha', () => {
  it('con guion entre espacios conserva el fin aunque el inicio sea texto', () => {
    expect(parseVigencia('pendiente - 31/12/2026')).toEqual({ inicio: null, fin: '2026-12-31' })
    expect(parseVigencia('01/02/2026 - por definir')).toEqual({ inicio: '2026-02-01', fin: null })
  })
})

describe('parseValor sin cifra', () => {
  it('solo puntos o comas no son un valor, y cero tampoco', () => {
    expect(parseValor('...')).toBeNull()
    expect(parseValor(',')).toBeNull()
    expect(parseValor('$ 0')).toBeNull()
    expect(parseValor('  $ 12.000  ')).toBe(12000)
  })
})

describe('mismaPersona sin importar orden, tildes ni guiones', () => {
  it('reconoce el nombre corto aunque venga segundo', () => {
    expect(mismaPersona('Alex Fernando Zapata Rios', 'Alex Zapata')).toBe(true)
    expect(mismaPersona('Alex Zapata', 'Alex Fernando Zapata Rios')).toBe(true)
  })

  it('quita tildes y signos antes de comparar', () => {
    expect(mismaPersona('JOSÉ PÉREZ', 'jose perez')).toBe(true)
    expect(mismaPersona('Zapata-Rios Alex', 'Alex Zapata Rios')).toBe(true)
  })
})
