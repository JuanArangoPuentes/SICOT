import { describe, expect, it } from 'vitest'
import type { VerificacionSecopResponse } from '@/services/api/types'
import { datosDelSecop, datosQueYaSabeElContrato } from './datosQueYaSabeElContrato'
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

  // El Informe Final los volvía a pedir aunque Gestión ya los hubiera registrado.
  it('ofrece el apoyo a la supervisión y la fecha de designación', () => {
    expect(
      datosQueYaSabeElContrato(
        contrato({
          plazo: null,
          fechaAprobacionGarantias: null,
          apoyoSupervision: 'Camila Torres',
          fechaDesignacion: '2026-10-14',
        }),
      ),
    ).toEqual({ apoyoSupervision: 'Camila Torres', fechaDesignacion: '14/10/2026' })
  })
})

describe('datosDelSecop', () => {
  const garantia = (numero: string, aseguradora = 'SEGUROS DEL ESTADO S.A.') => ({
    aseguradora,
    numero,
    tipo: 'Cumplimiento',
    valor: 9180060,
    vigenteHasta: null,
    estado: null,
  })
  const secop = (parcial: Partial<VerificacionSecopResponse>) =>
    ({
      disponible: true,
      ficha: { fechaFirma: '2026-10-14T00:00:00.000' },
      garantias: [],
      ...parcial,
    }) as unknown as VerificacionSecopResponse

  it('ofrece la fecha de firma y la póliza, aunque se repita por cada amparo', () => {
    expect(datosDelSecop(secop({ garantias: [garantia('14-44-101273910'), garantia('14-44-101273910')] }))).toEqual({
      fechaSuscripcion: '14/10/2026',
      numeroPoliza: '14-44-101273910',
      aseguradora: 'SEGUROS DEL ESTADO S.A.',
    })
  })

  it('con dos pólizas distintas no elige por el supervisor', () => {
    expect(datosDelSecop(secop({ garantias: [garantia('1'), garantia('2')] }))).toEqual({
      fechaSuscripcion: '14/10/2026',
    })
  })

  it('si el SECOP II no respondió no ofrece nada', () => {
    expect(datosDelSecop(secop({ disponible: false }))).toEqual({})
  })
})
