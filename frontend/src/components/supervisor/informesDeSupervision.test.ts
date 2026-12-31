import { describe, expect, it } from 'vitest'
import { contrato, documento } from '@/test/dobles'
import type { DocumentoResponse } from '@/services/api/types'
import { informeSiguiente, numeroDeInforme, propuestaDeInforme, yaEstaFirmado } from './informesDeSupervision'

const informe = (parcial: Partial<DocumentoResponse>) =>
  documento({ nombre: 'Informe de Supervisión — CO1', generadoPorIa: true, ...parcial })
const firmado = (parcial: Partial<DocumentoResponse>) => informe({ firmaId: 'F', estado: 'APROBADO', ...parcial })

describe('propuestaDeInforme', () => {
  it('el primero es el 01 y empieza con el contrato', () => {
    expect(propuestaDeInforme([informe({})], contrato({ fechaInicio: '2026-10-14' }))).toEqual({
      informeNumero: '01',
      periodoDesde: '14/10/2026',
    })
  })

  it('el siguiente empieza el día después del anterior, también al cambiar de mes y de año', () => {
    const docs = [
      firmado({ numeroInforme: '02', periodoHasta: '2026-12-31' }),
      firmado({ numeroInforme: '01', periodoHasta: '2026-11-20' }),
    ]
    expect(propuestaDeInforme(docs, contrato())).toEqual({ informeNumero: '03', periodoDesde: '01/01/2027' })
  })

  it('uno firmado sin número cuenta como el 01, y sin su periodo no se inventa el siguiente', () => {
    expect(propuestaDeInforme([firmado({})], contrato())).toEqual({ informeNumero: '02' })
  })

  it('no confunde el Informe Final ni uno cargado a mano', () => {
    const docs = [
      firmado({ nombre: 'Informe Final de Supervisión — CO1' }),
      firmado({ generadoPorIa: false, nombre: 'Informe de Supervisión viejo' }),
    ]
    expect(propuestaDeInforme(docs, null)).toEqual({ informeNumero: '01' })
    expect(informeSiguiente(docs)).toBeNull()
  })
})

describe('informeSiguiente', () => {
  it('ofrece hacer el que sigue, o terminarlo si ya se generó', () => {
    const uno = firmado({ numeroInforme: '01' })
    expect(informeSiguiente([uno])?.texto).toBe('Hacer el informe siguiente (Nro. 02)')
    expect(informeSiguiente([informe({ numeroInforme: '02' }), uno])?.texto).toBe('Terminar el informe Nro. 02')
  })
})

describe('numeroDeInforme y yaEstaFirmado', () => {
  it('leen el número igual que el servidor', () => {
    expect(['1', '01', 'No. 1', '12'].map(numeroDeInforme)).toEqual(['01', '01', '01', '12'])
    expect(['', '0', 'primero', '1 de 3', undefined].map(numeroDeInforme)).toEqual([null, null, null, null, null])
  })

  it('solo está firmado el que tiene firma y ese número', () => {
    const docs = [firmado({}), informe({ numeroInforme: '02' })]
    expect(yaEstaFirmado(docs, '01')).toBe(true)
    expect(yaEstaFirmado(docs, '02')).toBe(false)
    expect(yaEstaFirmado(docs, null)).toBe(false)
  })
})
