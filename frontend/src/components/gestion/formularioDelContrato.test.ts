import { describe, expect, it } from 'vitest'
import type { ExtraccionContratoResponse } from '@/services/api/types'
import { camposQueFaltan, enumerar, legible, mismoDato, mismoNumero, propuestaDe } from './formularioDelContrato'

// Con estas reglas se decide qué se le propone a Gestión y qué se le muestra
// como distinto. Una comparación demasiado estricta llena la pantalla de
// diferencias falsas; una demasiado laxa esconde un valor equivocado.

const lectura = (parcial: Partial<ExtraccionContratoResponse>): ExtraccionContratoResponse => ({
  idContrato: null,
  objeto: null,
  proveedor: null,
  nit: null,
  representanteLegal: null,
  valor: null,
  vigenciaInicio: null,
  vigenciaFin: null,
  lugarEjecucion: null,
  registroPresupuestal: null,
  tipoContrato: null,
  ...parcial,
})

describe('propuestaDe', () => {
  it('pasa los nombres de la lectura a los del contrato y deja fuera lo que no venía', () => {
    const p = propuestaDe(
      lectura({ idContrato: 'CO1.PCCNTR.7986334', nit: '900123456-7', vigenciaFin: '2026-12-15', objeto: ' ' }),
    )
    expect(p.valores).toEqual({
      numeroContrato: 'CO1.PCCNTR.7986334',
      contratistaNit: '900123456-7',
      fechaFin: '2026-12-15',
    })
  })

  it('dice de dónde salió: de un solo tipo de documento, de varios, o del SECOP II', () => {
    const doc = (tipo: 'ACTA_INICIO' | 'DESIGNACION', aportaDatos = true) => ({
      nombre: 'a.pdf',
      tipo,
      codigo: null,
      version: null,
      leido: true,
      motivo: null,
      aportaDatos,
    })
    expect(propuestaDe(lectura({ documentos: [doc('ACTA_INICIO')] })).procedencia).toBe('del acta')
    expect(propuestaDe(lectura({ documentos: [doc('ACTA_INICIO'), doc('DESIGNACION', false)] })).procedencia).toBe(
      'del acta',
    )
    expect(propuestaDe(lectura({ documentos: [doc('ACTA_INICIO'), doc('DESIGNACION')] })).procedencia).toBe(
      'de los documentos',
    )
    const p = propuestaDe(
      lectura({
        completadoDesdeSecop: ['proveedor', 'supervisorDesignado'],
        diferenciasConSecop: [{ campo: 'nit', documento: '1', secop: '2' }],
      }),
    )
    expect(p.delSecop).toEqual(['contratista'])
    expect(p.diferencias).toEqual([{ campo: 'contratistaNit', aqui: '1', secop: '2' }])
  })

  it('un tipo de contrato que no está en la lista no se propone', () => {
    expect(propuestaDe(lectura({ tipoContrato: 'Consultoría' })).valores).toEqual({})
  })
})

describe('mismoDato', () => {
  it('no cuenta como distinto lo que solo está escrito de otra forma', () => {
    expect(mismoDato('contratista', 'Maderas del Norte S.A.S.', 'MADERAS DEL NORTE SAS')).toBe(true)
    expect(mismoDato('contratistaNit', '900.123.456-7', '900123456')).toBe(true)
    expect(mismoDato('valor', '45.900.300,00', '45900300')).toBe(true)
    expect(mismoDato('representanteLegal', 'Luz Mejía', 'LUZ MARINA MEJIA PEREZ')).toBe(true)
  })

  it('sí cuenta lo que de verdad cambia', () => {
    expect(mismoDato('valor', '45900300', '45900000')).toBe(false)
    expect(mismoDato('contratistaNit', '900123456-7', '900123465-7')).toBe(false)
    expect(mismoDato('fechaFin', '2026-12-15', '2026-12-31')).toBe(false)
  })
})

describe('mismoNumero', () => {
  it('reconoce el contrato aunque se haya registrado solo con sus dígitos', () => {
    expect(mismoNumero('CO1.PCCNTR.10057820', 'co1.pccntr.10057820')).toBe(true)
    expect(mismoNumero('10057820', 'CO1.PCCNTR.10057820')).toBe(true)
  })

  it('no confunde dos contratos, ni uno a medio escribir', () => {
    expect(mismoNumero('CO1.PCCNTR.10057820', 'CO1.PCCNTR.10057821')).toBe(false)
    expect(mismoNumero('820', 'CO1.PCCNTR.10057820')).toBe(false)
    expect(mismoNumero('', 'CO1.PCCNTR.10057820')).toBe(false)
  })
})

it('muestra el valor en pesos y la fecha como la escribe el Centro', () => {
  expect(legible('valor', '45900300')).toMatch(/45\.900\.300/)
  expect(legible('fechaFin', '2026-12-15')).toBe('15/12/2026')
})

it('enumera en una frase los datos que faltan por escribir', () => {
  expect(enumerar(['objeto', 'valor', 'plazo'])).toBe('objeto, valor y plazo')
  expect(camposQueFaltan({ numeroContrato: 'X' })).not.toContain('numeroContrato')
  expect(camposQueFaltan({ numeroContrato: 'X' })).toContain('valor')
})
