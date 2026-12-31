import { fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import FilaDeSubPaso, { idDeLaFila } from './FilaDeSubPaso'
import type { SubStep } from '@/types/domain'

const sub = (cambios: Partial<SubStep> = {}): SubStep => ({
  id: '3.4',
  label: 'Diligenciar Informe de Supervisión',
  responsible: 'Supervisor',
  document: 'Informe de Supervisión (GCCON-F-031)',
  completed: false,
  explicacion: {
    queEs: 'Es el informe que respalda el pago.',
    paraQue: 'Deja constancia de lo que se recibió.',
    deDondeSale: 'Tenga a mano la factura.',
  },
  ...cambios,
})

function montar(props: Partial<ComponentProps<typeof FilaDeSubPaso>> = {}) {
  const alternar = vi.fn()
  const accion = vi.fn()
  const { container } = render(
    <FilaDeSubPaso
      sub={sub()}
      abierto
      esElSiguiente={false}
      etiquetaAccion="Marcar completado"
      ocupado={false}
      onAlternar={alternar}
      onAccion={accion}
      {...props}
    />,
  )
  return { alternar, accion, container }
}

describe('FilaDeSubPaso', () => {
  it('es un botón que dice si está abierto y qué abre', () => {
    const { alternar } = montar({ abierto: false })
    const cabecera = screen.getByRole('button', { name: /3\.4.*Diligenciar Informe/ })

    expect(cabecera).toHaveAttribute('aria-expanded', 'false')
    expect(cabecera).toHaveAttribute('aria-controls', `${idDeLaFila('3.4')}-cuerpo`)
    fireEvent.click(cabecera)
    expect(alternar).toHaveBeenCalledTimes(1)
  })

  it('abierta explica qué es y dónde se consigue lo que pide; para qué sirve, si se pregunta', () => {
    montar()

    expect(screen.getByText('Es el informe que respalda el pago.')).toBeVisible()
    expect(screen.getByText(/Tenga a mano la factura/)).toBeVisible()
    const paraQue = screen.getByText('Deja constancia de lo que se recibió.')
    expect(paraQue).not.toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: '¿Para qué sirve?' }))
    expect(paraQue).toBeVisible()
  })

  // Un servidor que todavía no manda la explicación, y las etapas guardadas en
  // el equipo antes de actualizar.
  it('sin explicación enseña la descripción del procedimiento', () => {
    montar({ sub: sub({ explicacion: null, description: 'Diligenciar el formato.' }) })

    expect(screen.getByText('Diligenciar el formato.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '¿Para qué sirve?' })).not.toBeInTheDocument()
  })

  it('sin documento no lo menciona', () => {
    montar({ sub: sub({ document: '' }) })

    expect(screen.getByText(/Responsable: Supervisor/)).not.toHaveTextContent('Documento')
  })

  // El botón iba arriba, antes de las fotos o del correo que había que mandar.
  it('el botón que lo cierra va después de las herramientas', () => {
    const { accion } = montar({ children: <p>Las herramientas del sub-paso</p> })
    const boton = screen.getByRole('button', { name: 'Marcar completado' })

    expect(
      screen.getByText('Las herramientas del sub-paso').compareDocumentPosition(boton) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    fireEvent.click(boton)
    expect(accion).toHaveBeenCalledTimes(1)
  })

  it('dice por qué no se pudo cerrar, junto al botón', () => {
    montar({ fallo: 'No pude registrar el sub-paso: falta el acta firmada. Vuelva a intentarlo.' })

    expect(screen.getByRole('alert')).toHaveTextContent('falta el acta firmada')
  })

  it('cerrado dice «Completado», o «Firmado» si llevaba documento, y ya no ofrece cerrarlo', () => {
    montar({ sub: sub({ completed: true }), documentoFormal: { nombre: 'Informe de Supervisión' } })

    expect(screen.getByText('Firmado')).toBeInTheDocument()
    expect(screen.queryByText('Completado')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Marcar completado' })).not.toBeInTheDocument()
  })

  it('solo ofrece corregir si quien lo monta lo permite', () => {
    const corregir = vi.fn()
    montar({ sub: sub({ completed: true }), onCorregir: corregir })

    fireEvent.click(screen.getByRole('button', { name: 'Corregir' }))
    expect(corregir).toHaveBeenCalledTimes(1)
  })

  // ADR-015: hecho sin red, todavía sin aceptar por el servidor.
  it('dice si el cierre está pendiente de enviar', () => {
    montar({ sub: sub({ completed: true, pendienteDeEnviar: true }) })

    expect(screen.getByText('Pendiente de enviar')).toBeInTheDocument()
  })
})
