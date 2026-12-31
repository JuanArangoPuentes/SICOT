// Datos del flujo de supervisión GCCON-P-010 que la interfaz necesita y el
// backend no le da: el documento de cada subetapa, qué documentos formales arma
// SICOT, dónde se piden fotos de la entrega y qué se dice al cerrar cada paso.
// Es la base de conocimiento local del proceso — NO son datos de un contrato de
// ejemplo. Las etapas reales de un contrato vienen del backend.

// Sub-pasos cuyo documento formal arma SICOT con los datos del contrato; el supervisor lo revisa y lo firma.
// Corregido contra fuentes reales (Datos SICOT, ver memoria de proyecto
// project_sicot_gccon_p010_grounded): el Oficio de Pago GRF-F-089 ("SCM") lo
// firma el Ordenador del gasto, no el supervisor — no se incluye aquí.
// El Acta de Inicio (antes 2.7) salió de esta lista el 15-10-2026: según el
// proceso real que documentó el supervisor, la elabora Contratación y llega por
// correo, así que SICOT la recibe firmada en el paso 2.1 en vez de generarla.
export const AI_GENERATED_DOCS = new Set(['3.4', '4.3', '5.3', '6.3'])

// Sub-pasos donde el supervisor aporta fotos de la entrega en el Centro: la
// verificación física en bodega (3.1) y la evidencia fotográfica que el propio
// flujo pide (3.2). En los demás sub-pasos no se ofrece la cámara, porque
// ofrecerla en todos invita a llenar el expediente de fotos sueltas que nadie
// va a mirar.
export const SUBETAPAS_CON_EVIDENCIA_FOTOGRAFICA = new Set(['3.1', '3.2'])
// El sub-paso cuyo resultado SON las fotos: cerrarlo sin ninguna merece un aviso.
export const SUBETAPA_DE_LAS_FOTOS = '3.2'

// Lo que el paso del acta exige antes de cerrarse. Coincide con
// Subetapa.documentosRequeridos en el backend, que es quien lo hace cumplir.
export const ACTA_FIRMADA_Y_ENVIO = 'ACTA_FIRMADA_Y_ENVIO'

// Los pasos 2.2 a 2.4 del proceso real traen una herramienta en el panel. Se
// reconocen por el nombre de la subetapa y no por el código: los contratos
// creados antes del 15-10-2026 tienen otras subetapas con esos mismos códigos
// («2.2 Verificación de datos del contratista y NIT»…) y no deben mostrarla.
export type HerramientaDelPaso = 'VERIFICACION_SECOP' | 'CORREO_SST' | 'CORREO_CONTRATISTA'
export const HERRAMIENTA_POR_PASO: Record<string, HerramientaDelPaso> = {
  'Aviso a los profesionales SST y ambiental': 'CORREO_SST',
  'Verificación de especificaciones en SECOP II': 'VERIFICACION_SECOP',
  'Contacto con el contratista y acuerdo de entregas': 'CORREO_CONTRATISTA',
}

// Documento que se maneja en cada subetapa, por su código.
//
// Es lo único de la definición del proceso que la plantilla del backend
// (GcconP010Plantilla.java) no trae: títulos, rótulos, responsables y estado de
// cada subetapa llegan del servidor en mapEtapas. Aquí había una copia completa
// de todas las subetapas (STEPS_INITIAL) de la que solo se leía este campo, y
// quien la editaba creía estar cambiando lo que se ve en pantalla.
//
// Las etapas 1 y 2 siguen el proceso real que documentó el supervisor Alex
// Zapata el 15-10-2026 (docs/producto/LISTA_CHEQUEO_ALEX.md); las 3 a 6 siguen
// GCCON-P-010 hasta que él documente esa parte. Un contrato anterior a esa fecha
// con un código que ya no existe (1.4 a 1.6, 2.5 a 2.7) cae en la descripción
// de su subetapa, que trae el servidor.
//
// Con palabras y no solo con el código, desde el 31-12-2026: «Documento: CRP»
// o «Documento: FEV DIAN» no le decían nada a quien no conoce las siglas. Los
// sub-pasos que no piden ningún documento no están: el 3.1 y el 3.3 decían «Acta
// de visita» y «Lista de chequeo», que no existen en el procedimiento, y el 6.1
// decía «Informe final», que es el del 6.3.
export const DOCUMENTO_POR_SUBETAPA: Record<string, string> = {
  '1.1': 'Contrato en el SECOP II',
  '1.2': 'Designación de supervisión (GCCON-F-032)',
  '1.3': 'Registro en SICOT',
  '2.1': 'Acta de Inicio firmada (GCCON-F-018) y evidencia del envío',
  '2.2': 'Correo a los profesionales de SST y ambiental',
  '2.3': 'Expediente del contrato en el SECOP II',
  '2.4': 'Correo al contratista y fechas de entrega',
  '3.2': 'Fotos de la entrega',
  '3.4': 'Informe de Supervisión (GCCON-F-031)',
  '4.1': 'Planilla PILA del contratista',
  '4.2': 'Factura electrónica de venta',
  '4.3': 'Acta de Recibo a Satisfacción (GIL-F-010)',
  '5.1': 'Pólizas del contrato',
  '5.2': 'Orden de pago y registro presupuestal (CRP)',
  '5.3': 'Certificación de cumplimiento',
  '6.2': 'Adiciones o prórrogas en el SECOP II, si las hubo',
  '6.3': 'Informe Final de Supervisión (GCCON-F-030)',
  '6.4': 'Expediente del contrato en SIGEP',
}

// Lo que se dice al cerrar cada paso: qué quedó hecho, y nada más. Lo que sigue
// lo añade el panel con el estado real del contrato (fraseDeLoQueSigue): hasta
// el 31-12-2026 estaba escrito aquí («Ahora avanzamos al Paso 4») y era falso si
// el paso se cerraba con otro anterior todavía abierto.
//
// La guía de cada sub-paso tampoco vive aquí: la arma data/guiaSubPaso.ts con lo
// que escribe el servidor, sin llamar al modelo (antes se le preguntaba a Ollama
// en cada sub-paso y en un portátil la respuesta se cortaba a los 240 s).
export const CIERRE_DEL_PASO: Record<number, string> = {
  1: 'Paso 1 completo. La designación quedó registrada.',
  2: 'Paso 2 completo. El Acta de Inicio firmada y la evidencia de su envío quedaron en el expediente, y el contrato quedó verificado contra el SECOP II.',
  3: 'Paso 3 completo. El Informe de Supervisión (GCCON-F-031) quedó firmado y en el expediente.',
  4: 'Paso 4 completo. El Acta de Recibo a Satisfacción (GIL-F-010) quedó firmada y en el expediente.',
  5: 'Paso 5 completo. Su certificación quedó firmada; el trámite de pago sigue con el Ordenador del gasto.',
  6: 'Paso 6 completo. El Informe Final (GCCON-F-030) quedó firmado y el expediente, archivado.',
}

/** Lo que se dice cuando ya no queda ningún sub-paso abierto en ningún paso. */
export const CIERRE_DEL_CONTRATO =
  'Con esto su supervisión del contrato quedó completa: el Acta de Inicio firmada, el Informe de Supervisión, el ' +
  'Acta de Recibo, la Certificación de cumplimiento y el Informe Final están en Documentos.'

// NOTA: la coincidencia de palabras clave (CHAT_RESPONSES) que vivía aquí se
// eliminó — el chat del Copiloto ahora es una IA real (Ollama, vía
// CopilotoChatService en el backend, POST /api/contratos/{id}/copiloto/chat),
// anclada a los datos reales del contrato y al estado real de sus etapas.
// Ver services/documentoService.ts#preguntarCopiloto.

// Documentos formales que arma SICOT — se siguen en la pestaña Documentos
// (GCCON-P-010 / GCCON-M-002). Claves de generación (`tipo`) coinciden con
// PlantillaDocumentoIA.CATALOGO en el backend, y `llevaObservaciones` con su
// campo del mismo nombre: la Certificación no tiene apartado de observaciones
// en el formato oficial. El Acta de Inicio ya no está: la elabora Contratación
// y el supervisor la carga firmada en el paso 2.1.
export const FORMAL_DOCS = [
  {
    subStepId: '3.4',
    llevaObservaciones: true,
    tipo: 'INFORME_SUPERVISION',
    name: 'Informe de Supervisión',
    code: 'GCCON-F-031',
    step: 3,
    desc: 'Control de ejecución, inspección física, novedades y avances.',
  },
  {
    subStepId: '4.3',
    llevaObservaciones: true,
    tipo: 'ACTA_RECIBO',
    name: 'Acta de Recibo a Satisfacción',
    code: 'GIL-F-010',
    step: 4,
    desc: 'Recepción formal de bienes — cantidad, calidad y especificaciones técnicas.',
  },
  {
    subStepId: '5.3',
    llevaObservaciones: false,
    tipo: 'CERTIFICACION_CUMPLIMIENTO',
    name: 'Certificación de cumplimiento',
    code: 'PENDIENTE_DE_DEFINIR',
    step: 5,
    desc: 'Certificación del supervisor que respalda el trámite de pago ("ESUCON" en el CTMA; sin código de formato oficial confirmado).',
  },
  {
    subStepId: '6.3',
    llevaObservaciones: true,
    tipo: 'INFORME_FINAL',
    name: 'Informe Final de Supervisión',
    code: 'GCCON-F-030',
    step: 6,
    desc: 'Cumplimiento de obligaciones, aspectos financieros y conclusión del contrato (no es el acta de liquidación).',
  },
]
