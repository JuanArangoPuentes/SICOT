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

import type { ContratoResponse } from '@/services/api/types'

/** AAAA-MM-DD → DD/MM/AAAA, que es como el formulario muestra sus ejemplos. */
function aDisplay(iso: string | null | undefined): string | null {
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
  contrato: Pick<ContratoResponse, 'plazo' | 'fechaAprobacionGarantias'> | null | undefined,
): Record<string, string> {
  if (!contrato) return {}
  const datos: Record<string, string> = {}
  const plazo = contrato.plazo?.trim()
  if (plazo) datos.plazo = plazo
  const garantias = aDisplay(contrato.fechaAprobacionGarantias)
  if (garantias) datos.fechaAprobacionGarantias = garantias
  return datos
}
