import { describe, expect, it } from 'vitest'
import { ApiError } from '@/services/api/client'
import { CortadaPorSegundoPlano } from '@/services/segundoPlano'
import type { AccionCopiloto } from '@/services/api/types'
import type { Step } from '@/types/domain'
import {
  RENOVAR_COPILOTO_MS,
  mensajeDelCopiloto,
  porQueNoRespondio,
  sugerenciasDelPaso,
} from './conversacionDelCopiloto'

describe('porQueNoRespondio', () => {
  // EL FALLO QUE VIGILA: hasta el 18-10-2026 todo fallo sin respuesta decía
  // «verifique que Ollama esté disponible», aunque lo que fallara fuera la red
  // o un intermediario y el modelo estuviera respondiendo. Mandaba al técnico
  // a mirar el sitio equivocado.
  it('un error de la API habla con lo que dijo el servidor', () => {
    expect(porQueNoRespondio(new ApiError(503, 'El Copiloto está atendiendo otra consulta.'))).toBe(
      'El Copiloto está atendiendo otra consulta.',
    )
  })

  it('si la página pasó a segundo plano lo dice tal cual, no culpa al modelo', () => {
    expect(porQueNoRespondio(new CortadaPorSegundoPlano())).toBe(
      'La conexión se volvió a cortar porque SICOT pasó a segundo plano.',
    )
  })

  // Un TypeError es lo que lanza fetch cuando no hay red: el servidor no
  // respondió nada, así que lo que hay que revisar es la conexión del equipo.
  it('un fallo de red manda a revisar la conexión', () => {
    expect(porQueNoRespondio(new TypeError('Failed to fetch'))).toBe(
      'No hubo respuesta del servidor de SICOT: revise la conexión del equipo y vuelva a intentarlo.',
    )
  })

  it.each([new Error('algo raro'), 'una cadena', null, undefined, 42])(
    'lo que no se reconoce no inventa una causa (%s)',
    (e) => {
      expect(porQueNoRespondio(e)).toBe(
        'No se pudo completar la consulta al Copiloto. Vuelva a intentarlo en un momento.',
      )
    },
  )
})

describe('mensajeDelCopiloto', () => {
  it('lo que el servidor armó sin modelo se marca como del sistema', () => {
    expect(mensajeDelCopiloto({ respuesta: 'El GCCON-F-031 lo firma el supervisor.', fuente: 'SISTEMA' })).toEqual({
      role: 'ai',
      text: 'El GCCON-F-031 lo firma el supervisor.',
      origen: 'sistema',
    })
  })

  it('lo que respondió el modelo se marca como del modelo', () => {
    expect(mensajeDelCopiloto({ respuesta: 'Le falta la evidencia fotográfica.', fuente: 'MODELO' }).origen).toBe(
      'modelo',
    )
  })

  // El APK y el instalador de escritorio pueden hablar con un servidor
  // anterior al 02-10-2026, que solo manda `respuesta`. Sin fuente se trata
  // como del modelo, que es lo conservador: no se le pone la marca
  // «Respuesta del sistema» a algo que pudo pasar por el modelo.
  it('un servidor viejo, que no manda fuente, se trata como modelo', () => {
    expect(mensajeDelCopiloto({ respuesta: 'Hola.' }).origen).toBe('modelo')
  })

  const accion: AccionCopiloto = {
    tipo: 'IR_A_PASO',
    paso: 3,
    subpaso: null,
    documentoTipo: null,
    documentoId: null,
    etiqueta: 'Ir al paso 3',
  }

  it('la acción se guarda para que la interfaz pinte su botón', () => {
    expect(mensajeDelCopiloto({ respuesta: 'Vaya al paso 3.', fuente: 'MODELO', accion }).accion).toEqual(accion)
  })

  // Sin acción la CLAVE no debe existir, no valer undefined: un `accion: undefined`
  // sobreviviría a un JSON.stringify del historial como ausencia, pero aquí se
  // compara el mensaje entero en varias pruebas y una clave fantasma las rompe.
  it.each([{ accion: null }, {}])('sin acción la clave no aparece en el mensaje (%o)', (extra) => {
    const msg = mensajeDelCopiloto({ respuesta: 'Sin acción.', fuente: 'MODELO', ...extra })
    expect('accion' in msg).toBe(false)
  })
})

describe('las piezas fijas', () => {
  const paso = (id: number, cerrados: number): Step => ({
    id,
    title: 'Paso',
    status: 'active',
    subSteps: [1, 2, 3].map((n) => ({
      id: `${id}.${n}`,
      label: 'Sub-paso',
      responsible: 'Supervisor',
      document: '',
      completed: n <= cerrados,
    })),
  })

  // Las contesta el backend sin modelo, al instante. Si se cambia una pregunta
  // hay que cambiarla también en CopilotoChatServiceTest, que comprueba que
  // ninguna llegue a Ollama.
  it('en cada paso hay cinco preguntas de un toque, con etiqueta corta y distinta', () => {
    for (const id of [2, 3, 4, 5, 6]) {
      const sugerencias = sugerenciasDelPaso(paso(id, 0))
      expect(sugerencias).toHaveLength(5)
      expect(new Set(sugerencias.map((s) => s.label)).size).toBe(5)
      for (const { label, question } of sugerencias) {
        expect(label.length).toBeLessThanOrEqual(28)
        expect(question).toContain('?')
      }
    }
  })

  it('pregunta por el sub-paso que sigue y por el documento de ese paso', () => {
    const etiquetas = sugerenciasDelPaso(paso(4, 1)).map((s) => s.label)
    expect(etiquetas).toContain('¿Qué hago en el 4.2?')
    expect(etiquetas).toContain('¿Qué es el GIL-F-010?')
    expect(etiquetas.join()).not.toContain('ESUCON')
  })

  it('con el contrato terminado, o sin paso en curso, solo quedan las que valen siempre', () => {
    expect(sugerenciasDelPaso(undefined)).toHaveLength(3)
    expect(sugerenciasDelPaso(paso(6, 3)).map((s) => s.label)).not.toContain('¿Qué hago en el 6.4?')
  })

  // Un tercio de los 30 minutos que Ollama mantiene el modelo cargado: aunque
  // el navegador retrase el temporizador de una pestaña de fondo, llega antes.
  it('el recordatorio llega holgadamente antes de que Ollama descargue el modelo', () => {
    expect(RENOVAR_COPILOTO_MS).toBe(10 * 60 * 1000)
    expect(RENOVAR_COPILOTO_MS * 3).toBeLessThanOrEqual(30 * 60 * 1000)
  })
})
