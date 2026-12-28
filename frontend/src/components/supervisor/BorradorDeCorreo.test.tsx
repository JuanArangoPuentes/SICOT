import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import BorradorDeCorreo, { armarBorrador } from './BorradorDeCorreo'
import { contrato } from '@/test/dobles'
import type { ContactoDelContrato, EntregaAcordada } from '@/services/api/types'

/**
 * Los cuatro correos de arranque con los datos que más faltan en un contrato
 * real: sin contratista, sin representante, sin supervisor, de servicios en
 * vez de suministro, sin contactos de SST o con el mismo correo en los dos
 * roles. Lo que SICOT no sabe tiene que ir entre corchetes o en un aviso,
 * nunca como «null» o como una línea vacía en el cuerpo (MDL-152).
 */
const SERVICIOS = contrato({
  numeroContrato: 'CO1.PCCNTR.555',
  objeto: 'Prestar el servicio de mantenimiento preventivo de los equipos del taller',
  tipoContrato: 'Prestación de servicios',
  fechaInicio: '2026-02-02',
  fechaFin: '2026-06-30',
  contratista: null,
  representanteLegal: null,
  correoContratista: null,
  supervisorNombre: null,
})

const ENTREGAS: EntregaAcordada[] = [
  { numero: 1, fecha: '2026-03-02', descripcion: 'Primera visita de mantenimiento' },
  { numero: 2, fecha: '2026-05-04', descripcion: 'Segunda visita' },
]

const CONTACTOS: ContactoDelContrato[] = [
  { rol: 'SST', nombre: 'Ana', correo: 'sst@sena.edu.co' },
  { rol: 'AMBIENTAL', nombre: 'Ana', correo: 'sst@sena.edu.co' },
  { rol: 'AMBIENTAL', nombre: null, correo: 'ambiental@sena.edu.co' },
]

describe('BorradorDeCorreo — datos que faltan', () => {
  it('a un contratista de servicios le pide las fechas y no anuncia una solicitud de pedido', () => {
    const b = armarBorrador('CORREO_CONTRATISTA', SERVICIOS)
    expect(b.cuerpo).toContain('Por favor indíquenme en qué fechas prestarían el servicio.')
    expect(b.cuerpo).not.toContain('solicitud de pedido')
    expect(b.avisos.join(' ')).not.toContain('solicitud de pedido')
  })

  it('lo que SICOT no sabe va entre corchetes, sin «null» ni renglón de representante', () => {
    for (const tipo of ['CORREO_CONTRATISTA', 'CONFIRMACION_ENTREGAS'] as const) {
      const b = armarBorrador(tipo, SERVICIOS, { entregas: ENTREGAS })
      expect(b.cuerpo, tipo).toContain('Señores [contratista]')
      expect(b.cuerpo, tipo).toContain('[Su nombre]')
      expect(b.cuerpo, tipo).not.toContain('Atn.')
      expect(b.cuerpo, tipo).not.toMatch(/null|undefined/)
      expect(b.para, tipo).toBe('')
      expect(b.avisos.join(' '), tipo).toContain('SICOT no tiene el correo del contratista')
    }
  })

  it('la confirmación al contratista lista las fechas acordadas, una por renglón', () => {
    const b = armarBorrador('CONFIRMACION_ENTREGAS', contrato({ correoContratista: 'c@empresa.co' }), {
      entregas: ENTREGAS,
    })
    expect(b.para).toBe('c@empresa.co')
    expect(b.avisos).toEqual([])
    expect(b.cuerpo).toContain('1. 02/03/2026 — Primera visita de mantenimiento\n2. 04/05/2026 — Segunda visita')
  })

  it('a SST y ambiental va una sola vez cada correo, aunque esté en los dos roles', () => {
    const b = armarBorrador('ENTREGAS_SST', SERVICIOS, { entregas: ENTREGAS, contactos: CONTACTOS })
    expect(b.para).toBe('sst@sena.edu.co, ambiental@sena.edu.co')
    expect(b.avisos).toEqual([])
    expect(b.cuerpo).toContain('acordadas con el contratista:')
    expect(b.cuerpo).toContain('2. 04/05/2026 — Segunda visita')
  })

  it('el aviso de inicio a SST sin fechas promete enviarlas, y con fechas las trae', () => {
    const sinFechas = armarBorrador('CORREO_SST', SERVICIOS, { contactos: CONTACTOS })
    expect(sinFechas.cuerpo).toContain('Les compartiré las fechas de entrega en cuanto queden acordadas')
    // Sin contratista no queda «, suscrito con null,».
    expect(sinFechas.cuerpo).toContain('del contrato CO1.PCCNTR.555 cuyo objeto es')
    expect(sinFechas.cuerpo).not.toContain('suscrito con')

    const conFechas = armarBorrador('CORREO_SST', contrato({ contratista: 'TALLERES S.A.S.' }), {
      contactos: CONTACTOS,
      entregas: ENTREGAS,
    })
    expect(conFechas.cuerpo).toContain(', suscrito con TALLERES S.A.S.,')
    expect(conFechas.cuerpo).toContain('Las fechas de entrega acordadas con el contratista son:')
    expect(conFechas.cuerpo).toContain('1. 02/03/2026 — Primera visita de mantenimiento')
  })

  it('sin contactos registrados dice dónde están y el borrador muestra el hueco del destinatario', () => {
    const b = armarBorrador('CORREO_SST', SERVICIOS)
    expect(b.para).toBe('')
    expect(b.avisos[0]).toContain('Regístrelos en el paso 2.2')

    render(<BorradorDeCorreo tipo="CORREO_SST" contrato={SERVICIOS} />)
    fireEvent.click(screen.getByRole('button', { name: /Ver el borrador/ }))
    expect(screen.getByText(/Para: \[destinatarios\]/)).toBeTruthy()
  })
})
