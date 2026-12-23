// Formateo de valores del backend para la UI (es-CO).

const fmt = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })

export function formatCOP(valor: number | null | undefined): string {
  return valor == null ? '—' : fmt.format(valor)
}

export function formatFecha(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [y, m, d] = iso.slice(0, 10).split('-')
  if (!y || !m || !d) return '—'
  return `${d}/${m}/${y}`
}

// Toda fecha con hora se lee en la hora del Centro y en 24 h, la misma que usa
// el backend por defecto (sicot.zona-horaria). Se fija aquí en vez de usar la
// del equipo que mira la pantalla para que la evidencia fotográfica, la
// bitácora del contrato y el seguimiento del Administrador digan la misma hora
// —antes la bitácora usaba la zona del equipo y 12 h, y en un portátil o
// emulador en UTC no cuadraba con las otras dos—, y para que las pruebas no
// dependan de la máquina.
const FECHA_Y_HORA_DEL_CENTRO = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function partesDelCentro(iso: string): Record<string, string> {
  return Object.fromEntries(FECHA_Y_HORA_DEL_CENTRO.formatToParts(new Date(iso)).map((p) => [p.type, p.value]))
}

/** `dd/mm/aaaa HH:MM` en la hora del Centro. */
export function formatFechaYHoraDelCentro(iso: string): string {
  const p = partesDelCentro(iso)
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`
}

function formatFechaYHora(iso: string): string {
  const p = partesDelCentro(iso)
  return `${p.day}/${p.month}/${p.year} a las ${p.hour}:${p.minute}`
}

/**
 * La fecha de un instante («…T01:15:00Z») en la hora del Centro. Cortar los
 * diez primeros caracteres daba la fecha en UTC: un documento generado el
 * 30/09 a las 20:15 de Colombia salía con fecha 01/10, un día que nadie
 * registró y que a fin de mes cae en otro periodo (auditoría del 02-10-2026).
 * Para fechas sin hora (la de inicio del contrato) sigue siendo formatFecha.
 */
export function fechaDelCentro(iso: string | null | undefined): string {
  if (!iso) return '—'
  const instante = new Date(iso)
  if (Number.isNaN(instante.getTime())) return '—'
  const partes = Object.fromEntries(FECHA_Y_HORA_DEL_CENTRO.formatToParts(instante).map((p) => [p.type, p.value]))
  return `${partes.day}/${partes.month}/${partes.year}`
}

/** La fecha de hoy en la hora del Centro, como aaaa-mm-dd. */
export function hoyEnElCentro(ahora: number = Date.now()): string {
  const p = partesDelCentro(new Date(ahora).toISOString())
  return `${p.year}-${p.month}-${p.day}`
}

/**
 * Días calendario de hoy, en la hora del Centro, a una fecha sin hora
 * («2026-12-15»): 0 si es hoy, negativo si ya pasó, null si no se puede leer.
 *
 * `new Date('2026-12-15')` es la medianoche UTC, que en Colombia son las 7 de
 * la noche del día anterior. Restarle la hora actual daba un día de menos
 * desde las 7 de la noche: la víspera del vencimiento ya decía «Vence hoy» y
 * el último día, «Vencido hace 1 día». Es el mismo fallo que MDL-214 corrigió
 * en el servidor; aquí se cuentan días de calendario, no horas.
 */
export function diasHasta(fecha: string | null | undefined, ahora: number = Date.now()): number | null {
  if (!fecha) return null
  const [y, m, d] = fecha.slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return null
  const [hy, hm, hd] = hoyEnElCentro(ahora).split('-').map(Number)
  const diaDeHoy = Date.UTC(hy, hm - 1, hd)
  return Math.round((Date.UTC(y, m - 1, d) - diaDeHoy) / 86_400_000)
}

interface ConCaptura {
  tipo: string
  capturaFecha: string | null
  capturaLatitud: number | null
  capturaLongitud: number | null
  /** Cuándo la recibió el servidor: el único dato de la foto que pone SICOT y no el archivo. */
  fechaSubida?: string | null
}

/** Con qué se presenta lo leído del EXIF: dice de dónde sale y que nadie lo comprobó. */
export const SEGUN_LOS_METADATOS = 'Según los metadatos del archivo (no verificados)'

/**
 * Cuándo y dónde se tomó una foto de evidencia, leído de su EXIF al cargarla
 * (MDL-205), y cuándo la recibió el servidor. null si el documento no es una
 * foto. Si la foto no trae un dato, lo dice en vez de omitirlo: para quien
 * revisa la evidencia, «sin ubicación» también es información.
 *
 * <h2>Por qué no dice «Tomada el…» a secas</h2>
 * Hasta el 15-12-2026 decía «Tomada el X en lat, lon», como un hecho (hallazgo
 * M13 de la revisión de seguridad). Pero la fecha y el GPS los escribe el
 * teléfono en el propio archivo, y cualquiera puede cambiarlos con una
 * aplicación de edición de EXIF antes de cargarla: el servidor los lee, no los
 * comprueba. Presentados como hecho en un expediente contractual, una foto
 * vieja o de otro sitio pasaba por la de la entrega. Ahora se dice de dónde
 * salen y que no están verificados, y al lado va la hora en que la recibió el
 * servidor, que es la única que SICOT sí garantiza.
 */
export function describirCaptura(doc: ConCaptura): string | null {
  if (doc.tipo !== 'IMAGEN') return null
  const cuando = doc.capturaFecha ? `el ${formatFechaYHora(doc.capturaFecha)}` : null
  const donde =
    doc.capturaLatitud != null && doc.capturaLongitud != null
      ? `en ${doc.capturaLatitud.toFixed(5)}, ${doc.capturaLongitud.toFixed(5)}`
      : null
  let captura: string
  if (cuando && donde) captura = `${SEGUN_LOS_METADATOS}: tomada ${cuando} ${donde}`
  else if (cuando) captura = `${SEGUN_LOS_METADATOS}: tomada ${cuando}; no trae ubicación`
  else if (donde) captura = `${SEGUN_LOS_METADATOS}: tomada ${donde}; no trae fecha de captura`
  else captura = 'La foto no trae fecha ni ubicación en sus metadatos'
  return doc.fechaSubida ? `${captura}. Recibida por el servidor el ${formatFechaYHora(doc.fechaSubida)}` : captura
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(kb < 10 ? 1 : 0)} KB`
  return `${(kb / 1024).toFixed(1)} MB`
}

/**
 * Los días que le quedan a un contrato, como los leen las tarjetas de
 * vigencia: «Vencido», «Último día», «1 día» o «N días» (con null, la raya de «sin dato»).
 */
export function vigenciaEnPalabras(dias: number | null): string {
  if (dias === null) return '—'
  if (dias < 0) return 'Vencido'
  // El día de la fecha de fin el contrato sigue vigente: «0 días» se leía
  // como vencido (revisión del 23-12-2026).
  if (dias === 0) return 'Último día'
  return diasEnPalabras(dias)
}

/** «1 día» en singular, «N días» en plural. */
export function diasEnPalabras(dias: number): string {
  return dias === 1 ? '1 día' : `${dias} días`
}
