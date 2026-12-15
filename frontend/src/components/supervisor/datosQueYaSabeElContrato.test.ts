import { describe, expect, it } from 'vitest'
import { datosQueYaSabeElContrato } from './datosQueYaSabeElContrato'
import { contrato } from '@/test/dobles'

describe('datosQueYaSabeElContrato', () => {
  it('ofrece el plazo y la fecha de las garantías que guarda el contrato', () => {
    expect(
      datosQueYaSabeElContrato(contrato({ plazo: 'Seis (06) meses', fechaAprobacionGarantias: '2026-02-25' })),
    ).toEqual({ plazo: 'Seis (06) meses', fechaAprobacionGarantias: '25/02/2026' })
  })

  it('no mete una clave vacía: pisaría lo que el supervisor escribió en otro documento', () => {
    expect(datosQueYaSabeElContrato(contrato({ plazo: null, fechaAprobacionGarantias: null }))).toEqual({})
    expect(datosQueYaSabeElContrato(contrato({ plazo: '   ', fechaAprobacionGarantias: null }))).toEqual({})
  })

  it('sin contrato cargado no ofrece nada', () => {
    expect(datosQueYaSabeElContrato(null)).toEqual({})
    expect(datosQueYaSabeElContrato(undefined)).toEqual({})
  })

  it('una fecha que no es AAAA-MM-DD se descarta en vez de salir a medias', () => {
    expect(datosQueYaSabeElContrato(contrato({ plazo: null, fechaAprobacionGarantias: '2026' }))).toEqual({})
  })
})
