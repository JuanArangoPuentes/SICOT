// Los textos y las claves del recorrido del contrato, aparte del panel.
//
// Esto vivía dentro de SupervisorPanel.tsx, entre sus 2 207 líneas. Son
// funciones puras con casos de borde documentados —el de `etiquetasDeBarra` se
// descubrió en pantalla— y mientras estuvieran ahí solo se podían ejercitar
// renderizando el panel entero. Ahora tienen su prueba al lado.

import type { EstadoContrato } from '@/services/api/types'
import type { Step, SubStep, Tab } from '@/types/domain'

// La barra de recorrido tiene una sección por paso REAL del contrato (los
// mismos que trae el backend), no por una agrupación aparte: así el número que
// se ve en la barra es el mismo "Paso N" del que hablan el copiloto, la bandeja
// y el acordeón de etapas.
export const claveDePaso = (id: number) => `paso-${id}`
export const pasoDeClave = (key: string) => Number(key.replace('paso-', '')) || 1

/** Lo que sigue: el primer sub-paso sin cerrar y el paso al que pertenece. */
export interface LoQueSigue {
  paso: Step
  sub: SubStep
}

/**
 * Por dónde va el contrato.
 *
 * Primero el paso que el servidor tiene en curso. Si no hay ninguno —o el que
 * hay ya no tiene nada pendiente—, el primero al que le falte algo: el panel no
 * puede quedarse sin decir qué sigue mientras quede un sub-paso abierto.
 */
export function loQueSigue(steps: readonly Step[]): LoQueSigue | null {
  const pendientes = steps.filter((s) => s.subSteps.some((ss) => !ss.completed))
  const paso = pendientes.find((s) => s.status === 'active') ?? pendientes[0]
  const sub = paso?.subSteps.find((ss) => !ss.completed)
  return paso && sub ? { paso, sub } : null
}

/** «Lo siguiente es el 2.3, Verificación de especificaciones en SECOP II (Paso 2).» */
export const fraseDeLoQueSigue = ({ paso, sub }: LoQueSigue) =>
  `Lo siguiente es el ${sub.id}, ${sub.label} (Paso ${paso.id}).`

/**
 * El saludo del Copiloto, con el contrato que se tiene delante.
 *
 * Hasta el 31-12-2026 decía «Cuando se le asigne un contrato, aquí verá sus 6
 * etapas» a quien ya lo tenía abierto y podía ir por la quinta.
 */
export function bienvenidaDelContrato(steps: readonly Step[]): string {
  const sigue = loQueSigue(steps)
  if (!sigue)
    return (
      `Los ${steps.length} pasos de este contrato están completos: no le queda nada por cerrar. Los documentos ` +
      'firmados están en Documentos. Si quiere revisar algo, pregúnteme.'
    )
  const { paso, sub } = sigue
  return (
    `Su contrato va en el Paso ${paso.id} de ${steps.length}: ${paso.title}.\n\n` +
    `Lo siguiente es el ${sub.id}, ${sub.label}. Lo tiene abierto en el recorrido, con lo que hay que hacer y dónde ` +
    'conseguirlo.\n\nPregúnteme lo que necesite del contrato o del proceso.'
  )
}

/**
 * El estado del contrato como se dice en la oficina. «Borrador» es la palabra
 * del sistema para el que todavía no tiene cerrada el Acta de Inicio, y el
 * supervisor la leía como que alguien no había terminado de registrarlo.
 */
export const ESTADO_EN_PALABRAS: Record<EstadoContrato, string> = {
  BORRADOR: 'sin iniciar',
  ACTIVO: 'en ejecución',
  SUSPENDIDO: 'suspendido',
  FINALIZADO: 'finalizado',
  CANCELADO: 'cancelado',
}

// Resumen de lo que ocurre en cada paso — se muestra bajo la barra grande.
// Los pasos 1 y 2 siguen el proceso real que documentó el supervisor el
// 15-10-2026 (ver data/contractFlow.ts); los demás, GCCON-P-010.
export const DETALLE_PASO: Record<number, string> = {
  1: 'Contrato publicado en SECOP II, designación del supervisor y del apoyo (GCCON-F-032) y registro en SICOT.',
  2: 'Firma y devolución del Acta de Inicio, aviso a SST y ambiental, verificación en SECOP II y acuerdo de entregas con el contratista.',
  3: 'Inspección física en bodega, evidencia fotográfica y firma del Informe de Supervisión GCCON-F-031.',
  4: 'Verificación de PILA y factura electrónica DIAN, y firma del Acta de Recibo a Satisfacción GIL-F-010.',
  5: 'Vigencia de garantías, orden de pago y CRP, y firma de la certificación de cumplimiento que respalda el pago.',
  6: 'Cumplimiento total del objeto, Informe Final GCCON-F-030 y archivo del expediente digital en SIGEP.',
}

/** "INSPECCIÓN — Monitoreo y Ejecución" -> "Inspección". */
export function etiquetaCorta(titulo: string): string {
  const cabeza = titulo.split('—')[0].trim()
  const texto = cabeza || titulo
  return texto.charAt(0).toUpperCase() + texto.slice(1).toLowerCase()
}

/** "INICIO — Acta de Inicio (GCCON-F-018)" -> "Acta de Inicio". */
export function etiquetaDeCola(titulo: string): string {
  const cola = titulo.split('—').slice(1).join('—')
  return cola.replace(/\([^)]*\)/g, '').trim()
}

/**
 * Etiquetas cortas y **distinguibles entre sí** para la barra de recorrido.
 *
 * <p>El GCCON-P-010 llama "INICIO" a sus dos primeros pasos: «INICIO — Estudios
 * y Suscripción» e «INICIO — Acta de Inicio». Quedarse con la cabeza, que es lo
 * que se hacía, ponía dos segmentos rotulados igual, uno al lado del otro. En
 * una barra cuyo trabajo es responder "¿en cuál voy?", dos rótulos idénticos
 * son justo el fallo que no puede tener.
 *
 * <p>Cuando la cabeza se repite se usa la cola, que es la parte que de verdad
 * los diferencia. No se concatenan las dos ("Inicio: Estudios y Suscripción")
 * porque el segmento es estrecho y la parte repetida se comería el espacio de
 * la parte que distingue. El nombre completo sigue disponible en el título
 * grande y al pasar el ratón sobre el segmento.
 */
export function etiquetasDeBarra(titulos: string[]): string[] {
  const enteras = titulos.map(etiquetaDeCola)
  const cortas = enteras.map(recortarCola)
  const cabezas = titulos.map(etiquetaCorta)
  return titulos.map((_, i) => {
    const seRepite = cabezas.filter((c) => c === cabezas[i]).length > 1
    if (!seRepite) return cabezas[i]
    const distingue = cortas.filter((c) => c === cortas[i]).length === 1
    return (distingue ? cortas[i] : enteras[i]) || cabezas[i]
  })
}

/**
 * "Designación de la supervisión" -> "Designación"; "Acta de Inicio y arranque"
 * -> "Acta de Inicio". Los nombres con los que se quedan los dos primeros pasos
 * desde el 15-10-2026 no caben en su segmento ni a dos renglones, y se leían
 * «Designación de la…» y «Acta de Inicio y…».
 */
const recortarCola = (cola: string) => cola.split(/ y | de la | del /)[0].trim()

export const TITULO_VISTA: Record<Tab, { titulo: string; sub: string }> = {
  bandeja: { titulo: 'Bandeja de entrada', sub: 'Pendientes y situación actual de su contrato' },
  contrato: { titulo: 'Contrato en supervisión', sub: 'Recorrido del proceso, ficha completa y copiloto' },
  alertas: { titulo: 'Alertas', sub: 'Seguimiento en vivo del contrato' },
  documentos: { titulo: 'Documentos', sub: 'Documentos formales del proceso GCCON-P-010' },
  registros: { titulo: 'Registros', sub: 'Bitácora de acciones ejecutadas sobre el contrato' },
}
