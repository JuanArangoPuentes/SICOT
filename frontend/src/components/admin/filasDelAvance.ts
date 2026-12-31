// Lo que la vista del avance calcula con los datos del servidor: qué contratos
// salen con cada filtro, en qué orden y cómo se nombra el estado de cada uno.
//
// Aparte de los componentes para que la tabla y las tarjetas hablen del mismo
// conjunto de contratos: si cada una filtrara por su cuenta, pulsar «Atrasados»
// podría dejar dos en la tabla y tres debajo.

import type { ChipType } from '@/components/ui'
import { FORMAL_DOCS } from '@/data/contractFlow'
import type {
  ContratoSeguimiento,
  SeguimientoResponse,
  SemaforoCronograma,
  SupervisorSeguimiento,
} from '@/services/api/types'

/** Qué contratos se miran. `null` son todos. */
export type FiltroDelAvance =
  | 'ROJO'
  | 'AMARILLO'
  | 'VERDE'
  | 'SIN_DATOS'
  | 'SUSPENDIDO'
  | 'BORRADOR'
  | 'SIN_SUPERVISOR'
  | 'SIN_FIRMA'
  | 'SIN_DOCUMENTO'
  | null

/** Un contrato con quien lo supervisa, o null si no tiene supervisor. */
export interface FilaDelAvance {
  contrato: ContratoSeguimiento
  supervisor: SupervisorSeguimiento | null
}

export const SEMAFORO: Record<SemaforoCronograma, { label: string; color: string }> = {
  VERDE: { label: 'A tiempo', color: 'var(--accent)' },
  AMARILLO: { label: 'En riesgo', color: 'var(--alert-leve)' },
  ROJO: { label: 'Atrasado', color: 'var(--alert-critica)' },
  SIN_DATOS: { label: 'Sin datos de plazo', color: 'var(--text-muted)' },
}

/**
 * El estado que se lee en la tabla. El semáforo es solo de los contratos
 * activos: uno suspendido no corre contra su plazo, y pintarlo «Atrasado» o
 * «Sin datos de plazo» hacía buscar un problema donde hay una decisión tomada.
 */
export function estadoDelContrato(c: ContratoSeguimiento): { label: string; color: string } {
  if (c.estado === 'SUSPENDIDO') return { label: 'Suspendido', color: 'var(--text-muted)' }
  if (c.estado !== 'ACTIVO') return { label: 'En borrador', color: 'var(--text-muted)' }
  return SEMAFORO[c.cronograma?.semaforo ?? 'SIN_DATOS']
}

/** Lo mismo que dice el informe en PDF, con las mismas palabras. */
export function sinMovimientoEnPalabras(dias: number | null): string {
  if (dias === null) return 'Sin iniciar'
  if (dias === 0) return 'Se movió hoy'
  return dias === 1 ? '1 día' : `${dias} días`
}

export function porcentajeDelProceso(c: ContratoSeguimiento): number {
  return c.subetapasTotales ? Math.round((c.subetapasCompletadas / c.subetapasTotales) * 100) : 0
}

/** «Paso 3 de 6 — Inspección», o por qué no hay un paso que decir. */
export function pasoDelContrato(c: ContratoSeguimiento): string {
  if (c.etapaActual != null) return `Paso ${c.etapaActual} de ${c.etapas.length || 6} — ${c.etapaActualNombre}`
  return c.subetapasTotales > 0 ? 'Todos los pasos completados' : 'Sin etapas todavía'
}

/**
 * Estado de cada documento formal del supervisor en un contrato.
 *
 * «Paso cerrado sin documento» es el caso que más le importa al
 * Administrador: el sub-paso se marcó completado, pero el documento que lo
 * respalda no está en el expediente. Se distingue de «aún no corresponde» para
 * no alarmar por un paso al que el supervisor todavía no ha llegado.
 */
export function estadoDocumentosFormales(c: ContratoSeguimiento) {
  const subetapas = new Map(c.etapas.flatMap((e) => e.subEtapas).map((s) => [s.codigo, s.estado]))
  return FORMAL_DOCS.map((f) => {
    const docs = c.documentos.filter((d) => d.subetapaCodigo === f.subStepId)
    const estadoSub = subetapas.get(f.subStepId)
    let estado: { label: string; type: ChipType }
    if (docs.some((d) => d.firmado)) estado = { label: 'Firmado', type: 'signed' }
    else if (docs.length > 0) estado = { label: 'Pendiente de firma', type: 'unassigned' }
    else if (estadoSub === 'COMPLETADA') estado = { label: 'Paso cerrado sin documento', type: 'conflicto' }
    // «Por generar» es el documento del sub-paso en el que va el supervisor.
    // No se mira el estado EN_CURSO: en el flujo real casi ningún sub-paso lo
    // tiene (el panel los cierra de PENDIENTE a COMPLETADA).
    else if (c.subetapaEnCurso?.codigo === f.subStepId) estado = { label: 'Por generar', type: 'running' }
    else estado = { label: 'Aún no corresponde', type: 'pending' }
    return { ...f, estado }
  })
}

/** Sin tildes ni mayúsculas: quien busca «ferreteria» quiere «Ferretería». */
function sinTildes(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

function cumpleElFiltro({ contrato: c, supervisor }: FilaDelAvance, filtro: FiltroDelAvance): boolean {
  switch (filtro) {
    case null:
      return true
    case 'SUSPENDIDO':
    case 'BORRADOR':
      return c.estado === filtro
    case 'SIN_SUPERVISOR':
      return supervisor === null
    case 'SIN_FIRMA':
      return supervisor !== null && !supervisor.firmaVigente
    case 'SIN_DOCUMENTO':
      return estadoDocumentosFormales(c).some((f) => f.estado.type === 'conflicto')
    default:
      return c.estado === 'ACTIVO' && (c.cronograma?.semaforo ?? 'SIN_DATOS') === filtro
  }
}

function coincideElSupervisor(s: SupervisorSeguimiento, busqueda: string): boolean {
  return [s.nombre, s.email].some((t) => sinTildes(t).includes(busqueda))
}

/**
 * Los contratos que se ven con ese filtro y esa búsqueda, en el orden de
 * atención que calculó el servidor. Si lo que coincide es el supervisor, salen
 * todos sus contratos; si no, solo los que coinciden por número, objeto o
 * contratista. Antes bastaba con que coincidiera uno para ver los demás, y con
 * varios contratos había que buscar otra vez dentro de la lista.
 */
export function filasDelAvance(datos: SeguimientoResponse, filtro: FiltroDelAvance, busqueda: string): FilaDelAvance[] {
  const b = sinTildes(busqueda.trim())
  const posicion = new Map(datos.ordenDeAtencion.map((id, i) => [id, i]))
  const enOrden = (f: FilaDelAvance) => posicion.get(f.contrato.id) ?? datos.ordenDeAtencion.length
  return [
    ...datos.supervisores.flatMap((supervisor) => supervisor.contratos.map((contrato) => ({ contrato, supervisor }))),
    ...datos.contratosSinSupervisor.map((contrato) => ({ contrato, supervisor: null })),
  ]
    .filter((f) => cumpleElFiltro(f, filtro))
    .filter(
      (f) =>
        !b ||
        (f.supervisor && coincideElSupervisor(f.supervisor, b)) ||
        [f.contrato.numeroContrato, f.contrato.objeto, f.contrato.contratista ?? ''].some((t) =>
          sinTildes(t).includes(b),
        ),
    )
    .sort((x, y) => enOrden(x) - enOrden(y))
}

/**
 * Los supervisores que se ven debajo, cada uno con los contratos que salen en
 * la tabla. Quien no tiene contratos solo aparece sin filtro: con «Atrasados»
 * pulsado no tiene nada que mostrar.
 */
export function supervisoresDelAvance(
  datos: SeguimientoResponse,
  filas: FilaDelAvance[],
  filtro: FiltroDelAvance,
  busqueda: string,
): SupervisorSeguimiento[] {
  const b = sinTildes(busqueda.trim())
  const visibles = new Set(filas.map((f) => f.contrato.id))
  return datos.supervisores
    .map((s) => ({ ...s, contratos: s.contratos.filter((c) => visibles.has(c.id)) }))
    .filter((s, i) => {
      if (s.contratos.length > 0) return true
      const sinContratos = datos.supervisores[i].contratos.length === 0
      return sinContratos && filtro === null && (!b || coincideElSupervisor(s, b))
    })
}
