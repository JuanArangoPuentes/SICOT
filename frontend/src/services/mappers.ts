// Mapeo entre los DTOs del backend (etapas/subetapas) y los tipos de dominio
// de la UI (Step/SubStep). El estado/completado viene del servidor; el nombre
// del documento por subetapa es parte de la definición del proceso GCCON-P-010
// (base de conocimiento local, igual que FORMAL_DOCS).

import { AI_GENERATED_DOCS, DOCUMENTO_POR_SUBETAPA } from '@/data/contractFlow'
import type { Step, SubStep } from '@/types/domain'
import type { EtapaResponse, RegistroResponse, SubetapaResponse } from './api/types'
import type { ConPendiente } from './colaDeCambios'
import type { Registro } from '@/components/Registros'
import { formatFechaYHoraDelCentro } from './format'

const STATUS_FROM_ESTADO: Record<EtapaResponse['estado'], Step['status']> = {
  COMPLETADA: 'completed',
  EN_CURSO: 'active',
  PENDIENTE: 'pending',
}

export function mapEtapas(etapas: EtapaResponse[]): Step[] {
  return etapas.map((etapa) => ({
    id: etapa.numero,
    title: etapa.nombre,
    status: STATUS_FROM_ESTADO[etapa.estado],
    subSteps: etapa.subEtapas.map((ss): SubStep => ({
      id: ss.codigo,
      label: ss.nombre,
      responsible: ss.responsable,
      // Vacío si el sub-paso no maneja ningún documento. Antes se ponía aquí la
      // descripción, y la fila decía «Documento: Evidencia fotográfica con
      // georreferenciación activa».
      document: DOCUMENTO_POR_SUBETAPA[ss.codigo] ?? '',
      description: ss.descripcion,
      explicacion: ss.explicacion ?? null,
      completed: ss.estado === 'COMPLETADA',
      aiGenerated: AI_GENERATED_DOCS.has(ss.codigo),
      apiId: ss.id,
      documentosRequeridos: ss.documentosRequeridos ?? null,
      // Lo pone la cola de cambios sobre la copia local (ADR-015): hecho en
      // este equipo, todavía sin aceptar por el servidor.
      pendienteDeEnviar: (ss as SubetapaResponse & ConPendiente).pendienteDeEnviar === true,
    })),
  }))
}

// Categorías de la bitácora. Cualquier acción que no esté aquí cae en 'Otro' en
// vez de ser clasificada a la fuerza en una categoría que no le corresponde.
const CATEGORIA_POR_ACCION: Record<string, Registro['tipo']> = {
  CONTRATO_CREADO: 'Contrato',
  CONTRATO_ACTUALIZADO: 'Contrato',
  SUPERVISOR_ASIGNADO: 'Contrato',
  ESTADO_CAMBIADO: 'Contrato',
  ETAPA_ACTUALIZADA: 'Etapa',
  // Añadidas con la validación de transiciones de estado: distinguen un avance
  // de un retroceso, que antes se registraban con el mismo texto.
  SUBETAPA_AVANZADA: 'Etapa',
  SUBETAPA_REVERTIDA: 'Etapa',
  ETAPA_RETROCEDIDA: 'Etapa',
  DESIGNACION_REGISTRADA: 'Contrato',
  CONTACTO_CONTRATISTA_COMPLETADO: 'Contrato',
  CONTACTOS_SST_AMBIENTAL: 'Contrato',
  ENTREGAS_ACORDADAS: 'Contrato',
  DOCUMENTO_CARGADO: 'Documento',
  DOCUMENTO_GENERADO: 'Documento',
  DOCUMENTO_FIRMADO: 'Documento',
  INTEGRIDAD_COMPROMETIDA: 'Documento',
  FIRMA_ASIGNADA: 'Firma',
  FIRMA_REVOCADA: 'Firma',
  FIRMA_RESTAURADA: 'Firma',
}

// Cómo se lee cada acción donde pasar el código a minúsculas no alcanza: sin
// tilde («Designacion registrada») o en la jerga de la base de datos
// («Subetapa revertida», que es el sub-paso que alguien abrió para corregir).
const ACCION_EN_PALABRAS: Record<string, string> = {
  DESIGNACION_REGISTRADA: 'Designación registrada',
  CONTACTO_CONTRATISTA_COMPLETADO: 'Contacto del contratista completado',
  CONTACTOS_SST_AMBIENTAL: 'Contactos de SST y ambiental',
  ENTREGAS_ACORDADAS: 'Fechas de entrega acordadas',
  ESTADO_CAMBIADO: 'Estado del contrato cambiado',
  SUBETAPA_AVANZADA: 'Sub-paso actualizado',
  SUBETAPA_REVERTIDA: 'Sub-paso abierto para corregir',
  ETAPA_ACTUALIZADA: 'Paso actualizado',
  ETAPA_RETROCEDIDA: 'Paso abierto otra vez',
  INTEGRIDAD_COMPROMETIDA: 'Documento alterado',
}

/** `CONTRATO_CREADO` -> `Contrato creado`. */
function humanizarAccion(accion: string): string {
  const conocida = ACCION_EN_PALABRAS[accion]
  if (conocida) return conocida
  const texto = accion.replace(/_/g, ' ').toLowerCase()
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

/**
 * Convierte la bitácora de auditoría del backend en filas para la UI.
 *
 * Es un registro de ACCIONES EJECUTADAS, no de mensajes enviados. Antes esta
 * función derivaba dos campos que el sistema no tiene: un `estado`
 * ('Entregado' / 'Leído' / 'Firmado') que fingía acuses de recibo inexistentes
 * —y que llegaba a etiquetar `FIRMA_REVOCADA` como "Firmado"—, y un
 * `destinatario` que en realidad contenía a quien *ejecutó* la acción, no a
 * quien la recibió. Ambos se eliminaron: aquí solo se muestra lo que el backend
 * realmente sabe.
 */
/**
 * Quién aparece en la columna «Actor».
 *
 * Tres casos y no dos. `AGENTE` es una herramienta automática actuando con las
 * credenciales de una persona (hoy el servidor MCP): la cuenta responsable es
 * la suya y se dice, pero la mano no fue la suya y el expediente no puede
 * presentarlo como si lo hubiera hecho ella (V26). Hasta el 20-11-2026 esto se
 * leía exactamente igual que una acción hecha en la pantalla.
 */
function actorDelRegistro(r: RegistroResponse): string {
  if (r.origen === 'SISTEMA') return 'Sistema'
  const persona = r.usuarioNombre ?? 'Usuario eliminado'
  if (r.origen === 'AGENTE') {
    return `${persona} (vía ${r.agente ?? 'herramienta automática'})`
  }
  return persona
}

export function mapRegistros(registros: RegistroResponse[]): Registro[] {
  return registros.map((r) => ({
    id: 'r' + r.id,
    tipo: CATEGORIA_POR_ACCION[r.accion.toUpperCase()] ?? 'Otro',
    accion: humanizarAccion(r.accion),
    // `origen` y no "¿hay nombre?": usuario_id es ON DELETE SET NULL, así que
    // borrar una cuenta dejaba sus acciones atribuidas al "Sistema" en el
    // registro que existe precisamente para saber quién hizo qué.
    actor: actorDelRegistro(r),
    fecha: formatFechaYHoraDelCentro(r.fecha),
    // Lo hecho sin red llega con dos horas (V24): `fecha` es cuándo lo recibió
    // el servidor, que es la que vale, y esta la que declaró el equipo. Se
    // dicen las dos, cada una con su nombre, en vez de elegir una.
    asunto:
      (r.descripcion ?? humanizarAccion(r.accion)) +
      (r.hechoSinConexionEn
        ? ` Hecho sin conexión: ${formatFechaYHoraDelCentro(r.hechoSinConexionEn)} según el equipo; la fecha de la` +
          ' columna es cuando llegó al servidor.'
        : ''),
  }))
}
