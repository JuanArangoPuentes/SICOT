import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PanelCopiloto, { type RevisionPaso } from './PanelCopiloto'
import type { AccionCopiloto, ContratoResponse } from '@/services/api/types'

function montar(revisionPaso: RevisionPaso | null, props: Partial<ComponentProps<typeof PanelCopiloto>> = {}) {
  render(
    <PanelCopiloto
      prefs={{ avatarId: 'a', avatarName: 'Copiloto' }}
      contrato={{ id: 1, numeroContrato: 'CO1.PCCNTR.1' } as ContratoResponse}
      chatMsgs={[]}
      pensando={false}
      tutorialMode={false}
      revisionPaso={revisionPaso}
      activeStep={undefined}
      chatInput=""
      sugerencias={[]}
      onCerrar={vi.fn()}
      onCambiarEntrada={vi.fn()}
      onEnviar={vi.fn()}
      onSugerencia={vi.fn()}
      onIniciarPaso={vi.fn()}
      onConfirmarRevision={vi.fn()}
      onCancelarRevision={vi.fn()}
      onAccion={vi.fn()}
      {...props}
    />,
  )
}

/**
 * Confirmar el último sub-paso de un paso con documento también firma ese
 * documento con la firma electrónica del supervisor. Hasta el 24-09-2026 el
 * botón solo decía «Confirmar Paso N como completado»: el supervisor firmaba
 * un acta sin que nada se lo dijera.
 */
describe('PanelCopiloto — confirmar un paso', () => {
  it('dice que se firma el documento cuando el sub-paso lo lleva', () => {
    montar({ stepId: 2, subStepId: '2.7', listaParaConfirmar: true, documento: 'Acta de Inicio' })

    expect(screen.getByRole('button', { name: 'Confirmar Paso 2 y firmar Acta de Inicio' })).toBeInTheDocument()
  })

  it('sin documento, solo confirma el paso', () => {
    montar({ stepId: 1, subStepId: '1.6', listaParaConfirmar: true })

    expect(screen.getByRole('button', { name: 'Confirmar Paso 1 como completado' })).toBeInTheDocument()
  })

  /**
   * Confirmar y cancelar solo aparecían cuando el modelo ya había revisado:
   * para salir de la revisión había que describir algo y esperar minutos.
   */
  it('antes de describir nada ya se puede cancelar o confirmar sin revisión', () => {
    montar({ stepId: 1, subStepId: '1.6', listaParaConfirmar: false })

    expect(screen.getByRole('button', { name: /cancelar, quiero revisar algo antes/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirmar Paso 1 como completado sin revisión' })).toBeInTheDocument()
  })

  it('mientras el Copiloto revisa, confirmar dice que no se espera la revisión', () => {
    montar(
      { stepId: 2, subStepId: '2.7', listaParaConfirmar: false, documento: 'Acta de Inicio' },
      { pensando: true, revisando: true },
    )

    expect(
      screen.getByRole('button', { name: 'Confirmar Paso 2 y firmar Acta de Inicio sin esperar la revisión' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /cancelar, quiero revisar algo antes/i })).toBeInTheDocument()
  })

  /** Con una pregunta suelta en curso, la espera es la de esa pregunta: no se ofrece confirmar. */
  it('con una pregunta suelta en curso solo deja cancelar', () => {
    montar({ stepId: 1, subStepId: '1.6', listaParaConfirmar: false }, { pensando: true })

    expect(screen.queryByRole('button', { name: /confirmar paso 1/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /cancelar, quiero revisar algo antes/i })).toBeInTheDocument()
  })

  it('el campo y el botón de enviar tienen nombre para un lector de pantalla', () => {
    montar({ stepId: 1, subStepId: '1.6', listaParaConfirmar: true })

    expect(screen.getByRole('textbox', { name: 'Mensaje para el Copiloto' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enviar al Copiloto' })).toBeInTheDocument()
  })
})

describe('PanelCopiloto — el campo de texto', () => {
  /**
   * Decía «Escriba una orden o pregunta a la IA», y no había órdenes: el
   * supervisor escribía «firma el acta» y el modelo podía contestar que ya lo
   * había hecho. Ahora invita a lo que se atiende de verdad: preguntas y las
   * órdenes de ir a una pantalla, que el servidor resuelve sin el modelo.
   */
  it('invita a preguntar o a pedir ir a un paso', () => {
    montar(null)

    expect(screen.getByRole('textbox', { name: 'Mensaje para el Copiloto' })).toHaveAttribute(
      'placeholder',
      'Pregunte, o pida «llévame al paso 3»…',
    )
  })
})

describe('PanelCopiloto — lo que ofrece una respuesta', () => {
  const abrirActa: AccionCopiloto = {
    tipo: 'ABRIR_DOCUMENTO',
    paso: 2,
    subpaso: '2.7',
    documentoTipo: 'ACTA_INICIO',
    documentoId: null,
    etiqueta: 'Abrir el sub-paso 2.7 · Acta de Inicio',
  }

  /**
   * El Copiloto no puede abrir ni firmar nada por su cuenta: la respuesta trae
   * a dónde llevar, y es el supervisor quien decide ir pulsando el botón.
   */
  it('pinta la acción como un botón con su etiqueta y la pasa solo al pulsarlo', () => {
    const onAccion = vi.fn()
    montar(null, {
      onAccion,
      chatMsgs: [{ role: 'ai', text: 'El Acta de Inicio se firma en el 2.7.', origen: 'sistema', accion: abrirActa }],
    })

    expect(onAccion).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /abrir el sub-paso 2\.7 · acta de inicio/i }))
    expect(onAccion).toHaveBeenCalledExactlyOnceWith(abrirActa)
  })

  /** Una ficha armada con el catálogo no es una respuesta de la IA, y no se presenta como tal. */
  it('marca las respuestas del sistema, y solo esas', () => {
    montar(null, {
      chatMsgs: [
        { role: 'ai', text: 'Acta de Inicio (GCCON-F-018)…', origen: 'sistema' },
        { role: 'ai', text: 'Le recomiendo revisar la póliza.', origen: 'modelo' },
      ],
    })

    expect(screen.getAllByText('Respuesta del sistema')).toHaveLength(1)
  })
})

describe('PanelCopiloto — la conversación', () => {
  it('ocultar el panel avisa a quien lo abrió', () => {
    const onCerrar = vi.fn()
    montar(null, { onCerrar })

    fireEvent.click(screen.getByRole('button', { name: 'Ocultar el panel del Copiloto' }))
    expect(onCerrar).toHaveBeenCalledOnce()
  })

  it('lo escrito, Enter y el botón de enviar llegan a quien lleva el chat', () => {
    const onCambiarEntrada = vi.fn()
    const onEnviar = vi.fn()
    montar(null, { onCambiarEntrada, onEnviar, chatInput: '¿Qué póliza falta?' })
    const campo = screen.getByRole('textbox', { name: 'Mensaje para el Copiloto' })

    fireEvent.change(campo, { target: { value: '¿Qué póliza falta? ' } })
    expect(onCambiarEntrada).toHaveBeenCalledWith('¿Qué póliza falta? ')

    fireEvent.keyDown(campo, { key: 'Enter' })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar al Copiloto' }))
    expect(onEnviar).toHaveBeenCalledTimes(2)
  })

  /** Mientras piensa no se puede escribir encima ni lanzar otra pregunta. */
  it('mientras piensa deja escribir la siguiente, pero no mandarla', () => {
    const onEnviar = vi.fn()
    const onCambiarEntrada = vi.fn()
    montar(null, {
      pensando: true,
      onEnviar,
      onCambiarEntrada,
      sugerencias: [{ label: 'Pólizas', question: '¿Qué pólizas tiene?' }],
    })

    const campo = screen.getByRole('textbox', { name: 'Mensaje para el Copiloto' })
    expect(campo).toHaveAttribute('placeholder', 'Puede ir escribiendo la siguiente…')
    fireEvent.change(campo, { target: { value: '¿Y la factura?' } })
    expect(onCambiarEntrada).toHaveBeenCalledWith('¿Y la factura?')
    fireEvent.keyDown(campo, { key: 'Enter' })
    expect(onEnviar).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Enviar al Copiloto' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Pólizas' })).toBeDisabled()
  })

  it('«Dejar de esperar» sale con una pregunta en curso, y no con la revisión del paso', () => {
    const onDejarDeEsperar = vi.fn()
    montar(null, { pensando: true, onDejarDeEsperar })
    fireEvent.click(screen.getByRole('button', { name: 'Dejar de esperar' }))
    expect(onDejarDeEsperar).toHaveBeenCalledTimes(1)
  })

  it('durante la revisión del paso se sale confirmando o cancelando, no con «Dejar de esperar»', () => {
    montar(
      { stepId: 1, subStepId: '1.6', listaParaConfirmar: false },
      { pensando: true, revisando: true, onDejarDeEsperar: vi.fn() },
    )
    expect(screen.queryByRole('button', { name: 'Dejar de esperar' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /sin esperar la revisión/i })).toBeInTheDocument()
  })

  it('muestra lo que lleva escrito de la respuesta en curso en vez de «Pensando…»', () => {
    montar(null, { pensando: true, respuestaEnCurso: 'La póliza de cumplimiento' })

    expect(screen.getByTestId('respuesta-en-curso')).toHaveTextContent('La póliza de cumplimiento')
    expect(screen.queryByText(/Pensando…/)).not.toBeInTheDocument()
  })

  it('una sugerencia manda su pregunta, no su rótulo', () => {
    const onSugerencia = vi.fn()
    montar(null, { onSugerencia, sugerencias: [{ label: 'Pólizas', question: '¿Qué pólizas tiene?' }] })

    fireEvent.click(screen.getByRole('button', { name: 'Pólizas' }))
    expect(onSugerencia).toHaveBeenCalledWith('¿Qué pólizas tiene?')
  })

  it('pinta los mensajes de las dos partes', () => {
    montar(null, {
      chatMsgs: [
        { role: 'user', text: '¿Cuándo vence?' },
        { role: 'ai', text: 'El 30 de junio.', origen: 'modelo' },
      ],
    })

    expect(screen.getByText('¿Cuándo vence?')).toBeInTheDocument()
    expect(screen.getByText('El 30 de junio.')).toBeInTheDocument()
  })
})

describe('PanelCopiloto — empezar y revisar un paso', () => {
  const paso = { id: 3, title: 'Acta de inicio', subSteps: [], status: 'active' } as const

  it('ofrece iniciar el paso activo', () => {
    const onIniciarPaso = vi.fn()
    montar(null, { activeStep: { ...paso, subSteps: [] }, onIniciarPaso })

    fireEvent.click(screen.getByRole('button', { name: /iniciar paso 3/i }))
    expect(onIniciarPaso).toHaveBeenCalledWith(3)
  })

  it('en un paso ya empezado dice continuar, no iniciar', () => {
    const cerrado = { id: '3.1', label: 'Entrega en bodega', responsible: 'Supervisor', document: '', completed: true }
    montar(null, { activeStep: { ...paso, subSteps: [cerrado] } })

    expect(screen.getByRole('button', { name: 'Continuar el Paso 3' })).toBeInTheDocument()
  })

  it('en el recorrido guiado no ofrece iniciar el paso', () => {
    montar(null, { activeStep: { ...paso, subSteps: [] }, tutorialMode: true })

    expect(screen.queryByRole('button', { name: /iniciar paso/i })).not.toBeInTheDocument()
  })

  it('con la revisión abierta pide describir el paso, y confirmar y cancelar avisan', () => {
    const onConfirmarRevision = vi.fn()
    const onCancelarRevision = vi.fn()
    montar(
      { stepId: 1, subStepId: '1.6', listaParaConfirmar: false },
      { onConfirmarRevision, onCancelarRevision, activeStep: { ...paso, subSteps: [] } },
    )

    expect(screen.getByRole('textbox', { name: 'Mensaje para el Copiloto' })).toHaveAttribute(
      'placeholder',
      'Describa qué hizo o verificó en este paso…',
    )
    expect(screen.queryByRole('button', { name: /iniciar paso/i })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar Paso 1 como completado sin revisión' }))
    fireEvent.click(screen.getByRole('button', { name: /cancelar, quiero revisar algo antes/i }))
    expect(onConfirmarRevision).toHaveBeenCalledOnce()
    expect(onCancelarRevision).toHaveBeenCalledOnce()
  })
})

/**
 * En un equipo sin tarjeta gráfica la primera respuesta sobre un contrato puede
 * tardar minutos. «Pensando…» a secas, sin nada que se mueva, no se distingue de
 * una pantalla trabada (revisión del 31-12-2026).
 */
describe('PanelCopiloto — la espera se ve', () => {
  afterEach(() => vi.useRealTimers())

  it('cuenta el tiempo y, si se alarga, dice por qué', () => {
    vi.useFakeTimers()
    montar(null, { pensando: true })
    expect(screen.getByRole('status')).toHaveTextContent('Pensando…')
    expect(screen.queryByText(/puede tardar uno o varios minutos/i)).not.toBeInTheDocument()

    act(() => vi.advanceTimersByTime(3_000))
    expect(screen.getByText('3 s')).toBeInTheDocument()

    act(() => vi.advanceTimersByTime(72_000))
    expect(screen.getByText('1 min 15 s')).toBeInTheDocument()
    expect(screen.getByText(/puede tardar uno o varios minutos/i)).toBeInTheDocument()
  })

  it('donde el Copiloto tapa el contrato, volver a él se dice con todas las letras', () => {
    const onCerrar = vi.fn()
    montar(null, { onCerrar })
    fireEvent.click(screen.getByRole('button', { name: 'Volver al contrato' }))
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })
})
