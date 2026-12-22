import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ContratoInfo from './ContratoInfo'
import { contrato } from '@/test/dobles'

// La vigencia de la ficha se cuenta en días de calendario del Centro. Desde
// las 7 de la noche ya es el día siguiente en UTC, y hasta el 22-12-2026 la
// víspera decía «Vence hoy» y el último día «Vencido hace 1 día(s)».
describe('ContratoInfo · vigencia', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  const a = (fechaYHora: string) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(`${fechaYHora}-05:00`))
    render(<ContratoInfo contrato={contrato({ fechaFin: '2026-12-15' })} />)
  }

  it('la víspera, a las 8 de la noche, falta 1 día', () => {
    a('2026-12-14T20:00:00')
    expect(screen.getByText('Faltan 1 día(s)')).toBeInTheDocument()
  })

  it('el último día, a las 9 de la noche, vence hoy', () => {
    a('2026-12-15T21:00:00')
    expect(screen.getByText('Vence hoy')).toBeInTheDocument()
  })

  it('al día siguiente ya está vencido', () => {
    a('2026-12-16T09:00:00')
    expect(screen.getByText('Vencido hace 1 día(s)')).toBeInTheDocument()
  })
})

// «Registrado en SICOT» es un instante: cortarlo daba la fecha de UTC
// (22-12-2026).
describe('ContratoInfo · fecha de registro', () => {
  it('muestra el día en que se registró en la hora del Centro', () => {
    render(<ContratoInfo contrato={contrato({ fechaCreacion: '2026-12-02T03:30:00Z' })} />)
    expect(screen.getByText('01/12/2026')).toBeInTheDocument()
  })
})
