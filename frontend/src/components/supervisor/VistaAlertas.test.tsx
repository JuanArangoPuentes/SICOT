import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import VistaAlertas from './VistaAlertas'
import { alerta, contrato } from '@/test/dobles'
import type { LiveAlert } from '@/components/ui'
import type { DestinoDeAlerta } from './destinoDeAlerta'

/**
 * La vista de Alertas tiene una sola regla que no se puede romper: «no se
 * pudieron consultar» y «no hay alertas» son estados distintos. Las demás
 * pruebas fijan qué etiqueta lleva cada prioridad y cuándo una tarjeta lleva
 * botón, porque un botón que lleva a un paso ajeno a la alerta es peor que
 * ninguno.
 */

const alPaso: DestinoDeAlerta = { vista: 'contrato', paso: 3, etiqueta: 'Ir al paso 3' }

function montar(props: Partial<React.ComponentProps<typeof VistaAlertas>> = {}) {
  const onIrA = vi.fn()
  const destinoDe = vi.fn<(tipo: string) => DestinoDeAlerta | null>(() => null)
  render(
    <VistaAlertas
      contrato={contrato()}
      alertaCronograma={null}
      alertasApi={[]}
      errorAlertas={false}
      destinoDe={destinoDe}
      onIrA={onIrA}
      {...props}
    />,
  )
  return { onIrA, destinoDe }
}

const cronograma = (severity: LiveAlert['severity']): LiveAlert => ({
  id: 'cronograma',
  severity,
  text: `Cronograma en estado ${severity}`,
})

describe('VistaAlertas', () => {
  it('sin alertas y sin error dice que no hay alertas activas', () => {
    montar()
    expect(screen.getByText('Sin alertas activas')).toBeInTheDocument()
    expect(screen.queryByText('No se pudieron consultar las alertas')).not.toBeInTheDocument()
  })

  it('si la consulta falló, no dice «Sin alertas activas» aunque la lista venga vacía', () => {
    montar({ errorAlertas: true })
    expect(screen.getByText('No se pudieron consultar las alertas')).toBeInTheDocument()
    expect(screen.queryByText('Sin alertas activas')).not.toBeInTheDocument()
  })

  it('si la consulta falló, deja volver a consultar en vez de pedir recargar la página', () => {
    const onReintentarAlertas = vi.fn()
    montar({ errorAlertas: true, onReintentarAlertas })
    expect(screen.queryByText(/Recargue la página/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Volver a consultar' }))
    expect(onReintentarAlertas).toHaveBeenCalled()
  })

  it('con error sigue mostrando las alertas que sí llegaron y el cronograma', () => {
    montar({
      errorAlertas: true,
      alertaCronograma: cronograma('leve'),
      alertasApi: [alerta({ mensaje: 'Factura pendiente' })],
    })
    expect(screen.getByText('Factura pendiente')).toBeInTheDocument()
    expect(screen.getByText('Cronograma en estado leve')).toBeInTheDocument()
    expect(screen.getByText('No se pudieron consultar las alertas')).toBeInTheDocument()
  })

  it('no muestra las alertas ya leídas, y si todas lo están dice que no hay alertas activas', () => {
    montar({ alertasApi: [alerta({ id: 1, mensaje: 'Ya vista', leida: true })] })
    expect(screen.queryByText('Ya vista')).not.toBeInTheDocument()
    expect(screen.getByText('Sin alertas activas')).toBeInTheDocument()
  })

  it.each([
    ['ALTA', 'URGENTE'],
    ['MEDIA', 'ATENCIÓN'],
    ['BAJA', 'INFORMATIVO'],
  ] as const)('una alerta de prioridad %s se marca como %s', (prioridad, etiqueta) => {
    montar({ alertasApi: [alerta({ prioridad })] })
    expect(screen.getByText(etiqueta)).toBeInTheDocument()
  })

  it.each([
    ['ok', 'A TIEMPO'],
    ['leve', 'ATENCIÓN'],
    ['critica', 'URGENTE'],
  ] as const)('el cronograma en estado %s se marca como %s', (severity, etiqueta) => {
    montar({ alertaCronograma: cronograma(severity) })
    expect(screen.getByText('Cronograma del paso activo')).toBeInTheDocument()
    expect(screen.getByText(etiqueta)).toBeInTheDocument()
    expect(screen.queryByText('Sin alertas activas')).not.toBeInTheDocument()
  })

  it('el título de la alerta es su tipo en minúsculas con la primera en mayúscula', () => {
    montar({ alertasApi: [alerta({ tipo: 'VENCIMIENTO' })] })
    expect(screen.getByText('Vencimiento')).toBeInTheDocument()
  })

  it('el título de la vista lleva el número del contrato', () => {
    montar({ contrato: contrato({ numeroContrato: 'CTMA-2026-0999' }) })
    expect(screen.getByText('Alertas del contrato CTMA-2026-0999')).toBeInTheDocument()
  })

  it('si la alerta tiene destino, su botón lleva a ese destino', () => {
    const { onIrA } = montar({ alertasApi: [alerta({ tipo: 'SOLICITUD' })], destinoDe: () => alPaso })
    fireEvent.click(screen.getByRole('button', { name: /Ir al paso 3/ }))
    expect(onIrA).toHaveBeenCalledWith(alPaso)
  })

  it('el cronograma pregunta el destino del tipo CRONOGRAMA y su botón lleva allí', () => {
    const onIrA = vi.fn()
    const destinoDe = vi.fn(() => alPaso)
    render(
      <VistaAlertas
        contrato={contrato()}
        alertaCronograma={cronograma('critica')}
        alertasApi={[]}
        errorAlertas={false}
        destinoDe={destinoDe}
        onIrA={onIrA}
      />,
    )
    expect(destinoDe).toHaveBeenCalledWith('CRONOGRAMA')
    fireEvent.click(screen.getByRole('button', { name: /Ir al paso 3/ }))
    expect(onIrA).toHaveBeenCalledWith(alPaso)
  })

  it('si la alerta no tiene destino, la tarjeta va sin botón', () => {
    const { destinoDe } = montar({ alertasApi: [alerta({ tipo: 'FACTURA' })] })
    expect(destinoDe).toHaveBeenCalledWith('FACTURA')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
