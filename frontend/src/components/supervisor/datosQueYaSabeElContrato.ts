// Los datos que el formulario de un documento pedía a mano aunque el contrato
// ya los tiene guardados.
//
// El Informe de Supervisión (GCCON-F-031) es mensual, y hasta el 09-12-2026
// pedía el plazo pactado y la fecha de aprobación de las garantías en cada uno,
// aunque los dos vienen en el Acta de Inicio que Gestión carga y que SICOT ya
// lee. Desde esa fecha el contrato los guarda (columnas `plazo` y
// `fecha_aprobacion_garantias`), y aquí se ofrecen como valor inicial del
// formulario.
//
// Van como valor INICIAL, no como valor fijo: el campo sigue a la vista y se
// puede corregir —una prórroga cambia el plazo y el contrato puede ir
// retrasado—, y lo que el supervisor haya escrito antes para este contrato
// (`datosRecordados`) gana sobre esto.

//
// Desde el 31-12-2026 van también el apoyo a la supervisión y la fecha de
// designación, que el Informe Final volvía a pedir, y lo que publica el SECOP II
// (`datosDelSecop`).

import type { ContratoResponse, VerificacionSecopResponse } from '@/services/api/types'

/** AAAA-MM-DD → DD/MM/AAAA, que es como el formulario muestra sus ejemplos. */
export function aDisplay(iso: string | null | undefined): string | null {
  if (!iso) return null
  const [y, m, d] = iso.slice(0, 10).split('-')
  return y && m && d ? `${d}/${m}/${y}` : null
}

/**
 * Lo que el contrato sabe, por la clave del campo del formato. Un dato que el
 * contrato no tiene no aparece en el resultado: una clave presente con cadena
 * vacía pisaría el valor recordado de otro documento.
 */
export function datosQueYaSabeElContrato(
  contrato:
    | Pick<ContratoResponse, 'plazo' | 'fechaAprobacionGarantias' | 'apoyoSupervision' | 'fechaDesignacion'>
    | null
    | undefined,
): Record<string, string> {
  if (!contrato) return {}
  const datos: Record<string, string> = {}
  const plazo = contrato.plazo?.trim()
  if (plazo) datos.plazo = plazo
  const garantias = aDisplay(contrato.fechaAprobacionGarantias)
  if (garantias) datos.fechaAprobacionGarantias = garantias
  const apoyo = contrato.apoyoSupervision?.trim()
  if (apoyo) datos.apoyoSupervision = apoyo
  const designacion = aDisplay(contrato.fechaDesignacion)
  if (designacion) datos.fechaDesignacion = designacion
  return datos
}

/** Los campos que se pueden ofrecer desde los datos abiertos del SECOP II. */
export const CAMPOS_DEL_SECOP = ['fechaSuscripcion', 'aseguradora', 'numeroPoliza']

/**
 * Lo que el SECOP II publica del contrato y el formulario pide: la fecha de
 * firma y la póliza. La póliza solo si hay una: con varias, elegir por el
 * supervisor sería adivinar cuál es la de este informe. Los amparos no, porque
 * los datos abiertos no traen su vigencia completa.
 */
export function datosDelSecop(secop: VerificacionSecopResponse): Record<string, string> {
  if (!secop.disponible) return {}
  const datos: Record<string, string> = {}
  const firma = aDisplay(secop.ficha?.fechaFirma)
  if (firma) datos.fechaSuscripcion = firma
  const unico = (valores: Array<string | null>) => {
    const distintos = new Set(valores.map((v) => v?.trim()).filter((v): v is string => !!v))
    return distintos.size === 1 ? [...distintos][0] : null
  }
  const numero = unico(secop.garantias.map((g) => g.numero))
  const aseguradora = unico(secop.garantias.map((g) => g.aseguradora))
  if (numero) {
    datos.numeroPoliza = numero
    if (aseguradora) datos.aseguradora = aseguradora
  }
  return datos
}
