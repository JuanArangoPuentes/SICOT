import { describe, expect, it } from 'vitest'
import { mapFirma } from './tipos'

// La fecha de asignación es un instante. Cortarlo daba la fecha de UTC: una
// firma asignada a las 8 de la noche en Colombia salía con la del día
// siguiente (22-12-2026).
describe('mapFirma', () => {
  it('muestra la fecha de asignación en la hora del Centro', () => {
    const fila = mapFirma({
      id: 4,
      usuarioId: 9,
      usuarioNombre: 'Alex Zapata',
      usuarioEmail: 'alex@ejemplo.co',
      firmaId: 'FIRMA-9',
      activa: true,
      asignadoPorId: null,
      asignadoPorNombre: null,
      fechaAsignacion: '2026-12-16T01:00:00Z',
    })
    expect(fila).toMatchObject({ id: '4', usuarioId: '9', usuario: 'Alex Zapata', fecha: '15/12/2026', activa: true })
  })
})
