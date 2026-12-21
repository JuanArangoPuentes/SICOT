import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ContratoInfo from './ContratoInfo'
import { INGRESO_SECOP } from './CargaEnSecop'
import { contrato } from '@/test/dobles'

/**
 * La ficha del contrato ya no ofrece «Abrir el proceso en el SECOP II»
 * (21-12-2026): el enlace de la designación abre el aviso del proceso de
 * selección, de meses antes, y no el contrato. En su lugar van los pasos de
 * Alex para llegar al contrato con el usuario del supervisor.
 */
describe('ContratoInfo · el contrato en el SECOP II', () => {
  const conEnlace = contrato({
    numeroContrato: 'CO1.PCCNTR.10057820',
    enlaceSecop:
      'https://community.secop.gov.co/Public/Tendering/OpportunityDetail/Index?noticeUID=CO1.NTC.10815297&isFromPublicArea=True&isModal=False',
  })

  it('no enlaza el proceso aunque el contrato traiga el enlace de la designación', () => {
    render(<ContratoInfo contrato={conEnlace} />)

    expect(screen.queryByText('Abrir el proceso en el SECOP II')).not.toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('da los pasos para abrir el contrato, con el número para buscar y solo el ingreso oficial como enlace', () => {
    render(<ContratoInfo contrato={conEnlace} />)
    fireEvent.click(screen.getByRole('button', { name: /cómo abrir este contrato en el secop ii/i }))

    expect(screen.getAllByRole('listitem')).toHaveLength(4)
    expect(screen.getByText('10057820')).toBeInTheDocument()
    const enlaces = screen.getAllByRole('link')
    expect(enlaces.map((a) => a.getAttribute('href'))).toEqual([INGRESO_SECOP])
  })

  it('sin enlace registrado muestra lo mismo: los pasos no dependen de él', () => {
    render(<ContratoInfo contrato={contrato({ numeroContrato: 'CO1.PCCNTR.1', enlaceSecop: null })} />)

    expect(screen.getByRole('button', { name: /cómo abrir este contrato en el secop ii/i })).toBeInTheDocument()
  })
})
