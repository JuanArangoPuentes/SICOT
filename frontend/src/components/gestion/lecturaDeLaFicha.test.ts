import { describe, expect, it } from 'vitest'
import { mismaPersona, parseValor } from './lecturaDeLaFicha'

// Lo que Gestión registra sale de aquí: un valor mal leído llega tal cual a la ficha del contrato y a sus documentos.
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

// ── Pruebas de mutación (Stryker, 30-12-2026) ───────────────────────────────
// Cierran mutantes que sobrevivían: un valor sin cifra, y un supervisor que no
// se reconocía según el orden o las tildes de su nombre.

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
