// Lo que el panel necesita para conversar con el Copiloto, aparte del panel:
// las preguntas de un toque, cómo se guarda una respuesta del servidor, por qué
// no llegó cuando no llega, y cada cuánto se avisa de que el panel sigue
// abierto. La interfaz está en PanelCopiloto.tsx; esto es su materia prima.

import type { ChatMsg } from '@/types/domain'
import type { ChatResponse } from '@/services/api/types'
import { ApiError } from '@/services/api/client'
import { CortadaPorSegundoPlano } from '@/services/segundoPlano'

// Chips de preguntas frecuentes — el label es corto para el botón y la
// pregunta va completa. Las cinco tienen respuesta fija y el backend las
// contesta sin modelo, al instante: la primera GuiaDelPasoActual (el paso real
// del contrato) y las otras cuatro FichaDeDocumentoFormal (el catálogo). Hasta
// el 1-10-2026 iban todas a Ollama: hasta ~158 s en CPU. Si se cambia una
// pregunta, hay que cambiarla también en CopilotoChatServiceTest y
// FichaDeDocumentoFormalTest, que comprueban que no lleguen al modelo.
export const QUICK_SUGGESTIONS: Array<{ label: string; question: string }> = [
  {
    label: '¿Qué me falta en este paso?',
    question: '¿Qué me falta en el paso en el que estoy y cómo lo registro en SICOT?',
  },
  { label: 'GCCON-F-031', question: '¿Qué es el GCCON-F-031, quién lo firma y en qué sub-paso se genera?' },
  { label: 'GIL-F-010', question: '¿Qué es el GIL-F-010, quién lo firma y en qué sub-paso se genera?' },
  {
    label: 'ESUCON',
    question:
      '¿Qué es "ESUCON"? ¿Tiene código de formato oficial confirmado? ¿En qué sub-paso se genera y quién lo firma?',
  },
  {
    label: 'GCCON-F-030',
    question: '¿Qué es el GCCON-F-030? ¿Es lo mismo que el acta de liquidación? ¿En qué sub-paso se genera?',
  },
]

/**
 * Por qué no llegó la respuesta del Copiloto, dicho con lo que se sabe. Hasta
 * el 18-10-2026 todo fallo sin respuesta del servidor decía «verifique que
 * Ollama esté disponible», aunque lo que fallara fuera la red o un
 * intermediario y el modelo estuviera respondiendo.
 */
export const porQueNoRespondio = (e: unknown): string => {
  if (e instanceof ApiError || e instanceof CortadaPorSegundoPlano) return e.message
  if (e instanceof TypeError)
    return 'No hubo respuesta del servidor de SICOT: revise la conexión del equipo y vuelva a intentarlo.'
  return 'No se pudo completar la consulta al Copiloto. Vuelva a intentarlo en un momento.'
}

/**
 * Cada cuánto se le recuerda al backend que el panel sigue abierto. Un tercio
 * del tiempo que Ollama mantiene el modelo cargado (30 minutos): aunque el
 * navegador retrase un temporizador de una pestaña de fondo, llega antes.
 */
export const RENOVAR_COPILOTO_MS = 10 * 60 * 1000

// Una respuesta del Copiloto tal como se guarda en el chat. Lo que el servidor
// armó sin modelo (fuente SISTEMA) se marca en pantalla y no se le reenvía al
// modelo (ver historialCopiloto.ts); un servidor anterior al 02-10-2026 no
// manda fuente, y todo lo suyo pasaba por el modelo o se trataba como tal.
// La acción solo se guarda: se ejecuta cuando el supervisor pulsa su botón.
export const mensajeDelCopiloto = ({ respuesta, fuente, accion }: ChatResponse): ChatMsg => ({
  role: 'ai',
  text: respuesta,
  origen: fuente === 'SISTEMA' ? 'sistema' : 'modelo',
  ...(accion ? { accion } : {}),
})
