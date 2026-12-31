import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlantillaDocumento } from '@/services/api/types'
import {
  borrarBorradorDelDocumento,
  guardarBorradorDelDocumento,
  leerBorradorDelDocumento,
} from './borradorDelDocumento'

const campo = (clave: string, personal?: boolean) => ({
  clave,
  etiqueta: clave,
  ejemplo: '',
  opcional: false,
  dependeDe: null,
  porDocumento: false,
  personal,
})
const plantilla = (...campos: PlantillaDocumento['campos']): PlantillaDocumento => ({
  tipo: 'X',
  codigo: 'X',
  nombre: 'X',
  llevaObservaciones: true,
  campos,
})

describe('borradorDelDocumento', () => {
  beforeEach(() => localStorage.clear())

  it('se lee tal como se guardó, por contrato y sub-paso, y se borra', () => {
    const p = plantilla(campo('numeroFactura', false))
    const escrito = { datos: { numeroFactura: ' FE 1 ' }, tablas: { t: [['a']], vacia: [] }, notas: 'Revisé.' }
    expect(guardarBorradorDelDocumento(1, '3.4', p, escrito)).toBe(true)

    expect(leerBorradorDelDocumento(1, '3.4')).toEqual({
      datos: { numeroFactura: 'FE 1' },
      tablas: { t: [['a']] },
      notas: 'Revisé.',
      guardadoEn: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
    })
    expect(leerBorradorDelDocumento(1, '6.3')).toBeNull()
    expect(leerBorradorDelDocumento(2, '3.4')).toBeNull()
    borrarBorradorDelDocumento(1, '3.4')
    expect(leerBorradorDelDocumento(1, '3.4')).toBeNull()
  })

  // El equipo puede ser compartido: ni cédulas ni cuentas en su almacenamiento.
  it('no guarda lo personal, ni cuando el servidor es anterior y no lo marca', () => {
    const datos = { cedulaSupervisor: '1020304050', numeroCuenta: '331-000', formaDePago: 'Único pago' }
    for (const marca of [true, undefined]) {
      const p = plantilla(campo('cedulaSupervisor', marca), campo('numeroCuenta', marca), campo('formaDePago'))
      guardarBorradorDelDocumento(1, '5.3', p, { datos, tablas: {} })
      expect(leerBorradorDelDocumento(1, '5.3')?.datos).toEqual({ formaDePago: 'Único pago' })
      expect(JSON.stringify({ ...localStorage })).not.toContain('1020304050')
    }
  })

  it('con todo vacío no queda borrador', () => {
    const p = plantilla(campo('a'))
    guardarBorradorDelDocumento(1, '3.4', p, { datos: { a: 'x' }, tablas: {} })
    expect(guardarBorradorDelDocumento(1, '3.4', p, { datos: { a: ' ' }, tablas: { t: [] } })).toBe(false)
    expect(leerBorradorDelDocumento(1, '3.4')).toBeNull()
  })

  it('un almacenamiento lleno o dañado no rompe nada', () => {
    localStorage.setItem('sicot.borradorDocumento.1.3.4', '{no es json')
    expect(leerBorradorDelDocumento(1, '3.4')).toBeNull()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('lleno')
    })
    expect(guardarBorradorDelDocumento(1, '3.4', plantilla(campo('a')), { datos: { a: 'x' }, tablas: {} })).toBe(false)
  })
})
