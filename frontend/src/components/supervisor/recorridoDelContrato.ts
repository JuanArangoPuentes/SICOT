// Los textos y las claves del recorrido del contrato, aparte del panel.
//
// Esto vivía dentro de SupervisorPanel.tsx, entre sus 2 207 líneas. Son
// funciones puras con casos de borde documentados —el de `etiquetasDeBarra` se
// descubrió en pantalla— y mientras estuvieran ahí solo se podían ejercitar
// renderizando el panel entero. Ahora tienen su prueba al lado.

import type { Tab } from '@/types/domain'

// La barra de recorrido tiene una sección por paso REAL del contrato (los
// mismos que trae el backend), no por una agrupación aparte: así el número que
// se ve en la barra es el mismo "Paso N" del que hablan el copiloto, la bandeja
// y el acordeón de etapas.
export const claveDePaso = (id: number) => `paso-${id}`
export const pasoDeClave = (key: string) => Number(key.replace('paso-', '')) || 1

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
  const cabezas = titulos.map(etiquetaCorta)
  return titulos.map((titulo, i) => {
    const seRepite = cabezas.filter((c) => c === cabezas[i]).length > 1
    if (!seRepite) return cabezas[i]
    const cola = etiquetaDeCola(titulo)
    return cola || cabezas[i]
  })
}

export const TITULO_VISTA: Record<Tab, { titulo: string; sub: string }> = {
  bandeja: { titulo: 'Bandeja de entrada', sub: 'Pendientes y situación actual de su contrato' },
  contrato: { titulo: 'Contrato en supervisión', sub: 'Recorrido del proceso, ficha completa y copiloto' },
  alertas: { titulo: 'Alertas', sub: 'Seguimiento en vivo del contrato' },
  documentos: { titulo: 'Documentos', sub: 'Documentos formales del proceso GCCON-P-010' },
  registros: { titulo: 'Registros', sub: 'Bitácora de acciones ejecutadas sobre el contrato' },
}
