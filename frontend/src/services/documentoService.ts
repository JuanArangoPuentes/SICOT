// Servicio de documentos — carga real, generación y firma con el Copiloto IA
// (Ollama local, sin costo de licencia). Todas las llamadas pasan por el
// backend; el frontend nunca habla con Ollama directamente.

import { abrirArchivo, guardarArchivo, type ResultadoGuardado } from './guardarArchivo'
import { conCopiaLocal } from './copiaLocal'
import { ApiError, apiFetch, apiFetchBlob, apiFetchRespuesta } from './api/client'
import { historialParaElCopiloto } from './historialCopiloto'
import type {
  ChatRequest,
  ChatResponse,
  DatosDeDocumentosResponse,
  DocumentoGeneradoResponse,
  DocumentoResponse,
  ExtraccionContratoResponse,
  FormatoDocumentalResponse,
  GenerarDocumentoRequest,
  PlantillaDocumento,
  VerificacionIntegridadResponse,
} from './api/types'
import type { ChatMsg } from '@/types/domain'

// Con copia local, pero solo la ficha de cada documento: sin red se ve qué hay
// en el expediente y en qué estado está. Los bytes NO se guardan — hasta 20 MB
// por documento —, así que descargar uno sigue exigiendo red (ADR-015).
export function getDocumentosContrato(contratoId: number): Promise<DocumentoResponse[]> {
  const ruta = `/api/contratos/${contratoId}/documentos`
  return conCopiaLocal(ruta, () => apiFetch<DocumentoResponse[]>(ruta))
}

// `formatoId` indica de qué formato institucional es instancia el archivo — el
// Acta de Inicio, el GCCON-F-031 del paquete de asignación… Es opcional: no
// todo documento de un contrato representa un formato oficial, y obligar a
// elegir uno llevaría a etiquetar cualquier cosa con tal de poder guardar.
export function subirDocumento(
  contratoId: number,
  archivo: File,
  opciones?: { nombre?: string; subetapaId?: number; formatoId?: number },
): Promise<DocumentoResponse> {
  const form = new FormData()
  form.append('archivo', archivo)
  if (opciones?.nombre) form.append('nombre', opciones.nombre)
  if (opciones?.subetapaId != null) form.append('subetapaId', String(opciones.subetapaId))
  if (opciones?.formatoId != null) form.append('formatoId', String(opciones.formatoId))
  return apiFetch<DocumentoResponse>(`/api/contratos/${contratoId}/documentos`, { method: 'POST', body: form })
}

// Hace que un documento ya cargado en el contrato cuente como soporte de un
// sub-paso, sin subirlo otra vez (el acta que cargó Gestión).
export function asociarASubetapa(
  contratoId: number,
  documentoId: number,
  subetapaId: number,
): Promise<DocumentoResponse> {
  return apiFetch<DocumentoResponse>(`/api/contratos/${contratoId}/documentos/${documentoId}/subetapa`, {
    method: 'PATCH',
    body: JSON.stringify({ subetapaId }),
  })
}

export function getFormatos(): Promise<FormatoDocumentalResponse[]> {
  return apiFetch<FormatoDocumentalResponse[]>('/api/formatos')
}

export function generarDocumento(
  contratoId: number,
  request: GenerarDocumentoRequest,
): Promise<DocumentoGeneradoResponse> {
  return apiFetch<DocumentoGeneradoResponse>(`/api/contratos/${contratoId}/documentos/generar`, {
    method: 'POST',
    body: JSON.stringify(request),
  })
}

// huellaRevisada: la del borrador que el supervisor leyó. Con ella el servidor
// solo firma si el borrador no se regeneró entre medias (otra pestaña, un
// reintento): si no, se habría firmado una redacción que nadie leyó.
//
// contrasena: reautenticación en el instante de firmar (revisión del
// 16-12-2026). Va en el cuerpo y no en la URL: una URL queda en los registros
// del proxy y en el historial del navegador, y una contraseña ahí es
// exactamente lo que se quiere evitar al pedirla.
export function firmarDocumento(
  contratoId: number,
  documentoId: number,
  contrasena: string,
  huellaRevisada?: string,
): Promise<DocumentoResponse> {
  return apiFetch<DocumentoResponse>(`/api/contratos/${contratoId}/documentos/${documentoId}/firmar`, {
    method: 'POST',
    body: JSON.stringify({ huellaRevisada, contrasena }),
  })
}

// Comprueba que un documento firmado no haya cambiado desde que se firmó: el
// backend recalcula el SHA-256 del contenido y lo compara con la huella que
// registró al firmar. Es lo que permite decirle a un supervisor si el archivo
// que está viendo es exactamente el que firmó.
export function verificarIntegridad(contratoId: number, documentoId: number): Promise<VerificacionIntegridadResponse> {
  return apiFetch<VerificacionIntegridadResponse>(`/api/contratos/${contratoId}/documentos/${documentoId}/verificacion`)
}

// Descarga el archivo real (PDF generado por SICOT o cargado manualmente)
// vía fetch con token Bearer — apiFetch no sirve aquí porque la respuesta es
// binaria, no JSON.
//
// El guardado lo hace `guardarArchivo`, no un enlace `download`: en el APK de
// Android ese enlace no hacía nada y el acta firmada se perdía (MDL-184).
export async function descargarDocumento(
  contratoId: number,
  documentoId: number,
  nombreArchivo: string,
): Promise<ResultadoGuardado> {
  const blob = await traerArchivo(contratoId, documentoId, nombreArchivo)
  return guardarArchivo(blob, nombreConExtension(nombreArchivo, blob.type))
}

// El borrador completo de un documento generado, para leerlo antes de
// firmar: lo que no se ve en el diálogo de revisión —el número y el valor del
// contrato, las tablas, los datos pendientes en rojo— queda firmado tal cual.
// El nombre lleva «BORRADOR» para que no se confunda con el firmado, que se
// descarga después con el nombre del documento.
export async function verBorrador(
  contratoId: number,
  documentoId: number,
  nombreArchivo: string,
): Promise<ResultadoGuardado | 'abierto'> {
  const blob = await traerArchivo(contratoId, documentoId, nombreArchivo)
  return abrirArchivo(blob, nombreConExtension(`BORRADOR ${nombreArchivo}`, blob.type))
}

// Un documento cargado, para leerlo tal cual: el acta que cargó Gestión, antes
// de decir que esa es la firmada.
export async function verDocumento(
  contratoId: number,
  documentoId: number,
  nombreArchivo: string,
): Promise<ResultadoGuardado | 'abierto'> {
  const blob = await traerArchivo(contratoId, documentoId, nombreArchivo)
  return abrirArchivo(blob, nombreConExtension(nombreArchivo, blob.type))
}

// El borrador que se está revisando, en Word y sin firmar: para corregirlo a
// mano o pasárselo a alguien antes de firmar. El servidor lo arma con el mismo
// pedido, sin guardar nada ni volver a llamar al Copiloto: en `notas` van las
// observaciones ya revisadas.
export async function descargarBorradorEnWord(
  contratoId: number,
  request: GenerarDocumentoRequest,
  nombreArchivo: string,
): Promise<ResultadoGuardado> {
  const blob = await apiFetchBlob(`/api/contratos/${contratoId}/documentos/borrador-word`, {
    method: 'POST',
    // apiFetchBlob no lo pone: casi todo lo que descarga es un GET. Sin él, el
    // servidor rechaza el pedido por no ser JSON.
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
  if (blob.size === 0) throw new Error(`El borrador de «${nombreArchivo}» llegó vacío; no se guardó.`)
  return guardarArchivo(blob, nombreConExtension(`BORRADOR SIN FIRMAR ${nombreArchivo}`, blob.type))
}

// Lo que ya se escribió del contrato al hacer otros documentos, desde cualquier
// equipo: forma de pago, póliza, texto de las obligaciones. Nunca cédulas ni
// cuentas, que el servidor no guarda.
export function getDatosRecordados(contratoId: number): Promise<DatosDeDocumentosResponse> {
  return apiFetch<DatosDeDocumentosResponse>(`/api/contratos/${contratoId}/documentos/datos-recordados`)
}

async function traerArchivo(contratoId: number, documentoId: number, nombreArchivo: string): Promise<Blob> {
  const blob = await apiFetchBlob(`/api/contratos/${contratoId}/documentos/${documentoId}/archivo`)
  // Un archivo vacío no se guarda: se bajaba un «.pdf» de 0 bytes que el
  // lector daba por dañado (auditoría del 28-09-2026). El backend ya responde
  // 404 en ese caso; esto cubre cualquier otro camino por el que llegue vacío.
  if (blob.size === 0) {
    throw new Error(`El archivo de «${nombreArchivo}» llegó vacío; no se guardó.`)
  }
  return blob
}

const EXTENSIONES: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'text/csv': 'csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
}

// La extensión sale del tipo real del archivo, no se supone. Antes se le
// pegaba «.pdf» a todo nombre que no terminara en .pdf: una foto de evidencia
// bajaba como «…jpg.pdf», Windows la abría con el lector de PDF y la daba por
// dañada; lo mismo habría pasado con un .docx o un .xlsx de Gestión.
//
// El nombre se limpia antes, igual que en el backend (NombreDeDescarga): en la
// aplicación de escritorio va como ruta propuesta al diálogo de guardar, y un
// «/» de «Informe 3/2025» lo partía en una carpeta que no existe; Windows,
// además, rechaza los nombres con «: * ? " < > |» o que acaban en punto.
export function nombreConExtension(nombreOriginal: string, tipo: string): string {
  const nombre = nombreOriginal.replace(/[\\/:*?"<>|]/g, '_').replace(/[. ]+$/, '') || 'documento'
  const extension = EXTENSIONES[tipo.split(';')[0].trim().toLowerCase()]
  if (!extension) return nombre
  const minusculas = nombre.toLowerCase()
  const yaLaTiene = minusculas.endsWith(`.${extension}`) || (extension === 'jpg' && minusculas.endsWith('.jpeg'))
  return yaLaTiene ? nombre : `${nombre}.${extension}`
}

// Los documentos que SICOT arma y los datos que pide cada uno. Cambia solo con
// un despliegue, así que se pide una vez por sesión.
let plantillas: Promise<PlantillaDocumento[]> | null = null
export function getPlantillasDocumento(): Promise<PlantillaDocumento[]> {
  if (!plantillas) {
    plantillas = apiFetch<PlantillaDocumento[]>('/api/ia/plantillas').catch((e) => {
      plantillas = null
      throw e
    })
  }
  return plantillas
}

// Extracción de datos con IA (Gestión, antes de que el contrato exista) —
// acepta varios documentos a la vez (Acta de Inicio, notificación, formatos,
// etc., como llegan en el correo real de asignación) y combina lo que
// encuentre en cada uno. No crea nada, solo propone valores para revisión.
export function extraerDatosContrato(archivos: File[]): Promise<ExtraccionContratoResponse> {
  const form = new FormData()
  archivos.forEach((archivo) => form.append('archivos', archivo))
  return apiFetch<ExtraccionContratoResponse>('/api/ia/extraer-contrato', { method: 'POST', body: form })
}

// Lo que publica el SECOP II de un contrato, con solo su número: para cuando el
// acta es una foto o todavía no ha llegado. Misma forma que la lectura.
export function getDatosDelSecop(numero: string): Promise<ExtraccionContratoResponse> {
  return apiFetch<ExtraccionContratoResponse>(`/api/ia/datos-secop?${new URLSearchParams({ numero })}`)
}

// Deja el contexto del contrato caliente en el modelo, antes de que el
// supervisor pregunte nada.
//
// Medido el 14 de septiembre de 2026: la PRIMERA pregunta sobre un contrato
// tardaba ~158 s, de los que ~120 eran solo que el modelo leyera el prompt; la
// SEGUNDA tardaba 0,8 s en esa fase, porque Ollama reutiliza el prefijo
// cacheado. Llamando a esto al abrir el contrato, ese minuto y medio transcurre
// mientras el supervisor lee la ficha en vez de mientras mira una pantalla
// parada esperando su respuesta.
//
// No devuelve nada útil y NO se espera: si falla —Ollama apagado, por ejemplo—
// no debe estropear la apertura del contrato. El copiloto seguirá funcionando,
// solo que la primera pregunta será lenta como antes.
export function precalentarCopiloto(contratoId: number): void {
  void apiFetch<void>(`/api/contratos/${contratoId}/copiloto/precalentar`, { method: 'POST' }).catch(() => {
    /* Silencio deliberado: es una optimización, no una función. */
  })
}

// Chat real del Copiloto IA (Ollama) — reemplaza el antiguo CHAT_RESPONSES por
// coincidencia de palabras clave. La respuesta viene anclada a los datos
// reales del contrato y al estado real de sus etapas (ver CopilotoChatService).
// `historial` es el chat tal como se ve (opcional) — le da memoria real al
// Copiloto para que las preguntas de seguimiento tengan sentido en vez de
// responderse como si la conversación empezara de cero. Se recorta aquí, y no
// en quien llama, porque el tope lo pone el backend: ver historialCopiloto.ts.
//
// `opciones.idSolicitud` y `opciones.revisarPaso`: ver ChatRequest.
export function preguntarCopiloto(
  contratoId: number,
  pregunta: string,
  historial?: ChatMsg[],
  opciones?: OpcionesDeLaPregunta,
): Promise<ChatResponse> {
  const cuerpo: ChatRequest = {
    pregunta,
    historial:
      historial &&
      historialParaElCopiloto(historial).map((m) => ({ rol: m.role === 'ai' ? 'ai' : 'user', texto: m.text })),
    idSolicitud: opciones?.idSolicitud,
    revisarPaso: opciones?.revisarPaso,
  }
  return apiFetch<ChatResponse>(`/api/contratos/${contratoId}/copiloto/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
    signal: opciones?.senal,
  })
}

/**
 * Como {@link preguntarCopiloto}, pero la respuesta llega a medida que el
 * modelo la escribe: `alEscribir` recibe el texto acumulado hasta ese momento
 * y la promesa se resuelve con la respuesta completa (la misma que daría
 * `POST /chat`, que manda sobre los trozos).
 *
 * <h2>Por qué</h2>
 * En el portátil del Centro el modelo escribe a unos 3 tokens por segundo:
 * sin esto el supervisor mira «Pensando…» medio minuto o más en cada
 * respuesta (ADR-006, revisión del 18-10-2026). Además el servidor manda algo
 * cada 10 s mientras el modelo lee el contrato, y así un intermediario que
 * corta a los 60-100 s sin datos no corta la respuesta.
 *
 * <h2>Con un servidor anterior</h2>
 * Si el servidor no tiene la ruta en vivo (404) o el navegador no puede leer
 * por trozos, se hace la pregunta de siempre con el mismo `idSolicitud`. Si
 * la conexión se corta a mitad, el error sale como un fallo de red (TypeError)
 * para que quien llama la repita con el mismo `idSolicitud`: el servidor
 * terminó la respuesta y la entrega entera.
 */
export async function preguntarCopilotoEnVivo(
  contratoId: number,
  pregunta: string,
  historial: ChatMsg[] | undefined,
  opciones: OpcionesDeLaPregunta | undefined,
  alEscribir: (textoHastaAhora: string) => void,
): Promise<ChatResponse> {
  const cuerpo: ChatRequest = {
    pregunta,
    historial:
      historial &&
      historialParaElCopiloto(historial).map((m) => ({ rol: m.role === 'ai' ? 'ai' : 'user', texto: m.text })),
    idSolicitud: opciones?.idSolicitud,
    revisarPaso: opciones?.revisarPaso,
  }
  let res: Response
  try {
    res = await apiFetchRespuesta(`/api/contratos/${contratoId}/copiloto/chat/en-vivo`, {
      method: 'POST',
      body: JSON.stringify(cuerpo),
      signal: opciones?.senal,
    })
  } catch (e) {
    // Un servidor de antes del 18-10-2026 no tiene la ruta en vivo.
    if (e instanceof ApiError && (e.status === 404 || e.status === 405) && !e.detail?.message?.includes('recurso')) {
      return preguntarCopiloto(contratoId, pregunta, historial, opciones)
    }
    throw e
  }
  if (!res.body) return preguntarCopiloto(contratoId, pregunta, historial, opciones)

  const lector = res.body.getReader()
  const decodificador = new TextDecoder()
  let pendiente = ''
  let texto = ''
  for (;;) {
    const { done, value } = await lector.read()
    if (value) pendiente += decodificador.decode(value, { stream: !done })
    let salto = pendiente.indexOf('\n')
    while (salto >= 0) {
      const linea = pendiente.slice(0, salto).trim()
      pendiente = pendiente.slice(salto + 1)
      salto = pendiente.indexOf('\n')
      if (!linea) continue
      const evento = JSON.parse(linea) as EventoEnVivo
      if (evento.tipo === 'texto') {
        texto += evento.t
        alEscribir(texto)
      } else if (evento.tipo === 'fin') {
        void lector.cancel().catch(() => {})
        return evento.respuesta
      } else if (evento.tipo === 'error') {
        void lector.cancel().catch(() => {})
        throw new ApiError(
          evento.status,
          evento.mensaje,
          {
            timestamp: new Date().toISOString(),
            status: evento.status,
            error: 'Error',
            message: evento.mensaje,
            path: `/api/contratos/${contratoId}/copiloto/chat/en-vivo`,
            fieldErrors: null,
          },
          evento.reintentarEnSegundos,
        )
      }
    }
    if (done) break
  }
  // Se cerró sin el evento final: la conexión se cortó por el camino. Sale
  // como fallo de red para que se repita con el mismo idSolicitud.
  throw new TypeError('La respuesta en vivo del Copiloto se cortó antes de terminar.')
}

export type OpcionesDeLaPregunta = {
  idSolicitud?: string
  revisarPaso?: number
  /**
   * Para dejar de esperar la respuesta: al abortarla, la promesa se rechaza con
   * `AbortError`. El servidor la sigue preparando y la guarda unos minutos por
   * `idSolicitud`, así que repetir la misma pregunta la recoge.
   */
  senal?: AbortSignal
}

type EventoEnVivo =
  | { tipo: 'inicio' }
  | { tipo: 'espera' }
  | { tipo: 'texto'; t: string }
  | { tipo: 'fin'; respuesta: ChatResponse }
  | { tipo: 'error'; status: number; mensaje: string; reintentarEnSegundos?: number }
