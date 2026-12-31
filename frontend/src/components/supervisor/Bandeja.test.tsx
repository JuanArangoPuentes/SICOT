import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Bandeja, { type ItemBandeja } from './Bandeja'
import { contrato } from '@/test/dobles'
import type { Step, SubStep } from '@/types/domain'
import type { CronogramaResponse } from '@/services/api/types'
import type { Registro } from '@/components/Registros'

/**
 * La Bandeja es lo primero que ve el supervisor al entrar. Estas pruebas fijan
 * que nunca afirme algo que no sabe: sin etapas no dice en qué paso va, sin
 * cronograma no pinta barras en cero, y con el servicio de alertas caído no
 * dice que esté al día.
 */

const sub = (id: string, completed: boolean, label = `Sub-paso ${id}`): SubStep => ({
  id,
  label,
  responsible: 'Supervisor',
  document: '',
  completed,
})

const paso = (id: number, status: Step['status'], subSteps: SubStep[]): Step => ({
  id,
  title: `Título del paso ${id}`,
  status,
  subSteps,
})

/** Paso 1 cerrado, paso 2 en curso con el 2.2 pendiente, paso 3 sin empezar. */
const enCurso = (): Step[] => [
  paso(1, 'completed', [sub('1.1', true)]),
  paso(2, 'active', [sub('2.1', true), sub('2.2', false, 'Revisar la póliza')]),
  paso(3, 'pending', [sub('3.1', false)]),
]

const cerrado = (): Step[] => [paso(1, 'completed', [sub('1.1', true)]), paso(2, 'completed', [sub('2.1', true)])]

const cronograma = (parcial: Partial<CronogramaResponse> = {}): CronogramaResponse => ({
  semaforo: 'VERDE',
  fraccionDePlazo: 0.4,
  fraccionDeAvance: 0.5,
  brecha: 0.1,
  etapaActual: 2,
  cierreEsperado: null,
  diasDeAtraso: 0,
  mensaje: 'El avance va por delante del plazo.',
  ...parcial,
})

const registro = (n: number): Registro => ({
  id: `r${n}`,
  tipo: 'Etapa',
  accion: `Acción número ${n}`,
  actor: 'Ana',
  fecha: '01/12/2026',
  asunto: 'CTMA',
})

function montar(props: Partial<React.ComponentProps<typeof Bandeja>> = {}) {
  const funciones = {
    onIrAContrato: vi.fn(),
    onContinuarPaso: vi.fn(),
  }
  render(
    <Bandeja
      nombre="Ana María Pérez"
      contrato={contrato({ numeroContrato: 'CTMA-2026-0184', fechaFin: undefined })}
      steps={enCurso()}
      avanceGlobal={42}
      items={[]}
      errorAlertas={false}
      registros={[]}
      {...funciones}
      {...props}
    />,
  )
  return funciones
}

afterEach(() => {
  vi.useRealTimers()
})

describe('Bandeja', () => {
  describe('saludo', () => {
    it.each([
      [8, 'Buenos días'],
      [15, 'Buenas tardes'],
      [21, 'Buenas noches'],
    ])('a las %i h dice «%s» con el primer nombre', (hora, esperado) => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date(2026, 11, 18, hora, 0, 0))
      montar()
      expect(screen.getByRole('heading', { name: `${esperado}, Ana` })).toBeInTheDocument()
    })
  })

  describe('paso actual', () => {
    it('sin etapas cargadas lo dice, en vez de inventar un paso o un avance', () => {
      montar({ steps: [] })
      expect(screen.getByText(/todavía no se han cargado desde el servidor/i)).toBeInTheDocument()
      expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    })

    it('con un paso en curso muestra cuál es, el sub-paso siguiente y deja continuarlo', () => {
      const { onContinuarPaso, onIrAContrato } = montar()

      expect(screen.getByText('PASO 2 DE 3')).toBeInTheDocument()
      expect(screen.getByText('Título del paso 2')).toBeInTheDocument()
      expect(screen.getAllByText(/Revisar la póliza/).length).toBeGreaterThan(0)

      fireEvent.click(screen.getByRole('button', { name: /continuar el paso 2/i }))
      expect(onContinuarPaso).toHaveBeenCalledWith(2)
      fireEvent.click(screen.getByRole('button', { name: 'Ver el contrato' }))
      expect(onIrAContrato).toHaveBeenCalledTimes(1)
    })

    it('si ningún paso viene marcado como activo, toma el primero con sub-pasos abiertos', () => {
      montar({
        steps: [paso(1, 'completed', [sub('1.1', true)]), paso(2, 'pending', [sub('2.1', false, 'Firmar el acta')])],
      })
      expect(screen.getByText('PASO 2 DE 2')).toBeInTheDocument()
      expect(screen.getAllByText(/Firmar el acta/).length).toBeGreaterThan(0)
    })

    it('con todo cerrado dice que la supervisión está cerrada y no ofrece continuar', () => {
      montar({ steps: cerrado() })
      expect(screen.getByText('SUPERVISIÓN CERRADA')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /continuar el paso/i })).not.toBeInTheDocument()
      expect(screen.getByText(/Su supervisión está cerrada/)).toBeInTheDocument()
    })

    it('con etapas que llegaron sin sub-pasos no dice que la supervisión esté cerrada', () => {
      // Antes `every` sobre listas vacías daba verdadero: «SUPERVISIÓN CERRADA»
      // al lado de un avance del 0 %.
      montar({ steps: [paso(1, 'pending', []), paso(2, 'pending', [])], avanceGlobal: 0 })
      expect(screen.queryByText('SUPERVISIÓN CERRADA')).not.toBeInTheDocument()
      expect(screen.getByText(/no tiene un paso activo en curso/i)).toBeInTheDocument()
      expect(screen.getByText(/Puede preguntarle por cualquier paso/)).toBeInTheDocument()
    })

    it('una etapa sin sub-pasos no impide dar por cerrada la supervisión si todo lo demás está cerrado', () => {
      montar({ steps: [...cerrado(), paso(3, 'completed', [])] })
      expect(screen.getByText('SUPERVISIÓN CERRADA')).toBeInTheDocument()
    })

    it('cuenta los sub-pasos cerrados y expone el avance como barra accesible', () => {
      montar()
      expect(screen.getByText('2 de 4 sub-pasos cerrados')).toBeInTheDocument()
      expect(screen.getByRole('progressbar', { name: 'Avance del contrato' })).toHaveAttribute('aria-valuenow', '42')
    })

    it('el indicador de etapas marca con ✓ los pasos completos y lleva al contrato', () => {
      const { onIrAContrato } = montar()
      const etapas = screen.getByTitle('Ver el contrato completo')
      expect(within(etapas).getByText('✓')).toBeInTheDocument()
      expect(within(etapas).getByText('2')).toBeInTheDocument()
      fireEvent.click(etapas)
      expect(onIrAContrato).toHaveBeenCalled()
    })
  })

  describe('cronograma', () => {
    it('sin cronograma dice que no hay datos, en vez de pintar barras en cero', () => {
      montar({ cronograma: null })
      expect(screen.getByText(/no hay datos suficientes para calcular el cronograma/i)).toBeInTheDocument()
      expect(screen.queryByText('Plazo transcurrido')).not.toBeInTheDocument()
    })

    // El motivo lo dice el servidor: un contrato suspendido tampoco se evalúa,
    // y «no hay datos suficientes» ahí era falso.
    it('con semáforo SIN_DATOS tampoco pinta barras, y dice el motivo del servidor', () => {
      montar({
        cronograma: cronograma({ semaforo: 'SIN_DATOS', mensaje: 'El contrato está suspendido: su plazo no corre.' }),
      })
      expect(screen.getByText('El contrato está suspendido: su plazo no corre.')).toBeInTheDocument()
      expect(screen.queryByText('Al día')).not.toBeInTheDocument()
    })

    it('al día muestra el mensaje del servidor, el plazo y el avance en porcentaje', () => {
      montar({ cronograma: cronograma() })
      expect(screen.getByText('Al día')).toBeInTheDocument()
      expect(screen.getByText('El avance va por delante del plazo.')).toBeInTheDocument()
      expect(screen.getByText('40%')).toBeInTheDocument()
      expect(screen.getByText('50%')).toBeInTheDocument()
    })

    it('con atraso dice cuántos días', () => {
      montar({ cronograma: cronograma({ semaforo: 'ROJO', diasDeAtraso: 9, mensaje: 'Va atrasado.' }) })
      expect(screen.getByText('9 días de atraso')).toBeInTheDocument()
    })

    it('con un día de atraso lo dice en singular', () => {
      montar({ cronograma: cronograma({ semaforo: 'AMARILLO', diasDeAtraso: 1, mensaje: 'Va atrasado.' }) })
      expect(screen.getByText('1 día de atraso')).toBeInTheDocument()
    })

    // El semáforo tolera unos días y sigue en VERDE: «3 días de atraso» escrito
    // en verde se lee como si el contrato estuviera al día.
    it('los días de atraso nunca salen en el verde de «al día»', () => {
      montar({ cronograma: cronograma({ semaforo: 'VERDE', diasDeAtraso: 3, mensaje: 'Va un poco atrás.' }) })
      expect(screen.getByText('3 días de atraso').style.color).toBe('var(--alert-leve)')
    })

    it('sin fracciones de plazo o avance no pinta las barras, pero sí el mensaje', () => {
      montar({
        cronograma: cronograma({
          semaforo: 'AMARILLO',
          fraccionDePlazo: null,
          diasDeAtraso: null,
          mensaje: 'Sin fechas.',
        }),
      })
      expect(screen.getByText('Sin fechas.')).toBeInTheDocument()
      expect(screen.getByText('Al día')).toBeInTheDocument()
      expect(screen.queryByText('Plazo transcurrido')).not.toBeInTheDocument()
    })
  })

  describe('vigencia', () => {
    it('sin fecha de fin muestra una raya', () => {
      montar()
      const vigencia = screen.getByText('VIGENCIA').parentElement as HTMLElement
      expect(within(vigencia).getByText('—')).toBeInTheDocument()
    })

    it('con la fecha de fin pasada dice «Vencido»', () => {
      montar({ contrato: contrato({ fechaFin: '2020-01-31' }) })
      expect(screen.getByText('Vencido')).toBeInTheDocument()
    })

    it('con la fecha de fin por delante cuenta los días que faltan', () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-12-18T12:00:00Z'))
      montar({ contrato: contrato({ fechaFin: '2026-12-28T12:00:00Z' }) })
      expect(screen.getByText('10 días')).toBeInTheDocument()
    })
  })

  describe('alertas y pendientes', () => {
    const item = (parcial: Partial<ItemBandeja>): ItemBandeja => ({
      id: 'i',
      severidad: 'leve',
      categoria: 'Tarea',
      titulo: 'Título',
      detalle: 'Detalle',
      ...parcial,
    })

    it('sin pendientes lo dice', () => {
      montar()
      expect(screen.getByText('nada pendiente')).toBeInTheDocument()
      expect(screen.getByText('Sin pendientes en su bandeja')).toBeInTheDocument()
    })

    it('si no se pudieron consultar las alertas lo avisa, aunque no haya ningún pendiente', () => {
      montar({ errorAlertas: true })
      expect(screen.getByText('No se pudieron consultar las alertas del contrato')).toBeInTheDocument()
    })

    // «Recargue la página» no sirve en la app de escritorio ni en el teléfono.
    it('si no se pudieron consultar las alertas, deja volver a consultarlas', () => {
      const onReintentarAlertas = vi.fn()
      montar({ errorAlertas: true, onReintentarAlertas })
      expect(screen.queryByText(/Recargue la página/)).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Volver a consultar' }))
      expect(onReintentarAlertas).toHaveBeenCalled()
    })

    it('cuenta el total y los críticos, y pinta la etiqueta de cada severidad', () => {
      montar({
        items: [
          item({ id: 'a', severidad: 'critica', categoria: 'Alerta', titulo: 'Póliza vencida' }),
          item({ id: 'b', severidad: 'leve', categoria: 'Cronograma' }),
          item({ id: 'c', severidad: 'info', categoria: 'Documento' }),
          item({ id: 'd', severidad: 'ok', categoria: 'Firma', fecha: '17/12/2026' }),
          item({ id: 'e', severidad: 'info', categoria: 'Firma' }),
        ],
      })
      expect(screen.getByText('5 en total · 1 crítico(s)')).toBeInTheDocument()
      expect(screen.getByText('CRÍTICO')).toBeInTheDocument()
      expect(screen.getByText('PENDIENTE')).toBeInTheDocument()
      expect(screen.getAllByText('INFORMATIVO')).toHaveLength(2)
      expect(screen.getByText('AL DÍA')).toBeInTheDocument()
      expect(screen.getByText('17/12/2026')).toBeInTheDocument()
      expect(screen.queryByText('Sin pendientes en su bandeja')).not.toBeInTheDocument()
    })

    it('sin críticos no los menciona en el conteo', () => {
      montar({ items: [item({ id: 'a' })] })
      expect(screen.getByText('1 en total')).toBeInTheDocument()
    })

    it('la acción y el descarte de un pendiente llaman a lo suyo', () => {
      const onAccion = vi.fn()
      const onDescartar = vi.fn()
      montar({ items: [item({ accionLabel: 'Ir al paso 2', onAccion, onDescartar })] })

      fireEvent.click(screen.getByRole('button', { name: /ir al paso 2/i }))
      expect(onAccion).toHaveBeenCalledTimes(1)
      fireEvent.click(screen.getByRole('button', { name: 'Marcar como leída' }))
      expect(onDescartar).toHaveBeenCalledTimes(1)
    })

    it('un pendiente sin acción ni descarte va sin botones', () => {
      montar({ items: [item({ accionLabel: 'Ir', onAccion: undefined })] })
      expect(screen.queryByRole('button', { name: /^Ir/ })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Marcar como leída' })).not.toBeInTheDocument()
    })
  })

  describe('actividad reciente', () => {
    it('sin registros lo dice', () => {
      montar()
      expect(screen.getByText('Sin actividad registrada todavía.')).toBeInTheDocument()
    })

    it('muestra solo los tres registros más recientes', () => {
      montar({ registros: [registro(1), registro(2), registro(3), registro(4)] })
      expect(screen.getByText('Acción número 3')).toBeInTheDocument()
      expect(screen.queryByText('Acción número 4')).not.toBeInTheDocument()
    })

    it('el botón «Ver registros» solo aparece si hay a dónde llevar', () => {
      montar()
      expect(screen.queryByRole('button', { name: 'Ver registros' })).not.toBeInTheDocument()
    })

    it('«Ver registros» lleva a la vista de registros', () => {
      const onIrARegistros = vi.fn()
      montar({ onIrARegistros })
      fireEvent.click(screen.getByRole('button', { name: 'Ver registros' }))
      expect(onIrARegistros).toHaveBeenCalled()
    })
  })

  it('el copiloto recuerda el sub-paso que falta y abre el contrato', () => {
    const { onIrAContrato } = montar()
    expect(screen.getByText('Le falta 2.2 — Revisar la póliza. Puede guiarlo paso a paso.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir el Copiloto' }))
    expect(onIrAContrato).toHaveBeenCalled()
  })

  it('con onAbrirCopiloto, «Abrir el Copiloto» lo usa en vez de solo ir al contrato', () => {
    const onAbrirCopiloto = vi.fn()
    const { onIrAContrato } = montar({ onAbrirCopiloto })
    fireEvent.click(screen.getByRole('button', { name: 'Abrir el Copiloto' }))
    expect(onAbrirCopiloto).toHaveBeenCalled()
    expect(onIrAContrato).not.toHaveBeenCalled()
  })
})

// A las 8 de la noche de la víspera del vencimiento ya es el día siguiente en
// UTC: la tarjeta decía «0 días» un día antes de tiempo (22-12-2026).
describe('Bandeja · vigencia de noche', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('la víspera del vencimiento, a las 8 de la noche, todavía falta 1 día', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-14T20:00:00-05:00'))
    montar({ contrato: contrato({ fechaFin: '2026-12-15' }) })
    expect(screen.getByText('1 día')).toBeInTheDocument()
  })

  it('el último día, a las 8 de la noche, todavía no está vencido', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-15T20:00:00-05:00'))
    montar({ contrato: contrato({ fechaFin: '2026-12-15' }) })
    expect(screen.getByText('Último día')).toBeInTheDocument()
    expect(screen.queryByText('Vencido')).not.toBeInTheDocument()
  })
})
