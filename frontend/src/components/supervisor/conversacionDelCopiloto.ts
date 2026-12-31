// Lo que el panel necesita para conversar con el Copiloto, aparte del panel:
// las preguntas de un toque, cómo se guarda una respuesta del servidor, por qué
// no llegó cuando no llega, y cada cuánto se avisa de que el panel sigue
// abierto. La interfaz está en PanelCopiloto.tsx; esto es su materia prima.

import type { ChatMsg, Step } from '@/types/domain'
import type { ChatResponse } from '@/services/api/types'
import { ApiError } from '@/services/api/client'
import { CortadaPorSegundoPlano } from '@/services/segundoPlano'

export type Sugerencia = { label: string; question: string }

// El documento por el que más se pregunta en cada paso.
const DOCUMENTO_DEL_PASO: Record<number, Sugerencia> = {
  2: {
    label: '¿Qué es el Acta de Inicio?',
    question: '¿Qué es el Acta de Inicio (GCCON-F-018), quién la firma y en qué sub-paso se carga?',
  },
  3: {
    label: '¿Qué es el GCCON-F-031?',
    question: '¿Qué es el GCCON-F-031, quién lo firma y en qué sub-paso se genera?',
  },
  4: {
    label: '¿Qué es el GIL-F-010?',
    question: '¿Qué es el GIL-F-010, quién lo firma y en qué sub-paso se genera?',
  },
  5: {
    label: '¿Qué es ESUCON?',
    question:
      '¿Qué es "ESUCON"? ¿Tiene código de formato oficial confirmado? ¿En qué sub-paso se genera y quién lo firma?',
  },
  6: {
    label: '¿Qué es el GCCON-F-030?',
    question: '¿Qué es el GCCON-F-030? ¿Es lo mismo que el acta de liquidación? ¿En qué sub-paso se genera?',
  },
}

/**
 * Las preguntas de un toque, según el paso en el que va el contrato.
 *
 * Hasta el 31-12-2026 eran las mismas cinco en todo el recorrido, y cuatro
 * preguntaban por códigos de formato: quien estaba firmando el acta de inicio
 * veía «ESUCON» y «GCCON-F-030», que son del final. Ahora van las que se hace
 * alguien parado en ese paso.
 *
 * Todas tienen respuesta fija y el servidor las contesta sin modelo, al
 * instante. Si se cambia una, hay que cambiarla también en
 * CopilotoChatServiceTest, que comprueba que ninguna llegue al modelo.
 */
export function sugerenciasDelPaso(paso: Step | undefined): Sugerencia[] {
  const siguiente = paso?.subSteps.find((ss) => !ss.completed)
  const documento = paso && DOCUMENTO_DEL_PASO[paso.id]
  return [
    {
      label: '¿Qué me falta en este paso?',
      question: '¿Qué me falta en el paso en el que estoy y cómo lo registro en SICOT?',
    },
    ...(siguiente
      ? [
          {
            label: `¿Qué hago en el ${siguiente.id}?`,
            question: `¿Qué tengo que hacer en el sub-paso ${siguiente.id}?`,
          },
        ]
      : []),
    ...(documento ? [documento] : []),
    { label: '¿Cuántos días quedan?', question: '¿Cuántos días le quedan al contrato y va a tiempo?' },
    { label: 'Contacto del contratista', question: '¿Cuáles son los datos de contacto del contratista?' },
  ]
}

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
