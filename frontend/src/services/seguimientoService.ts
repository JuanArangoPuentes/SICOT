// Seguimiento de supervisores — GET /api/seguimiento/supervisores (solo ADMINISTRADOR).

import { apiFetch, apiFetchBlob } from './api/client'
import type { SeguimientoResponse } from './api/types'
import { hoyEnElCentro } from './format'
import { guardarArchivo, type ResultadoGuardado } from './guardarArchivo'

export function getSeguimiento(): Promise<SeguimientoResponse> {
  return apiFetch<SeguimientoResponse>('/api/seguimiento/supervisores')
}

/** El mismo nombre que le pone el servidor: `apiFetchBlob` entrega solo los bytes. */
export function nombreDelInforme(): string {
  return `avance-de-los-supervisores-${hoyEnElCentro()}.pdf`
}

/** El informe del avance en PDF, para llevar a una reunión o archivar. */
export async function descargarInformeDeSeguimiento(): Promise<ResultadoGuardado> {
  const pdf = await apiFetchBlob('/api/seguimiento/supervisores/informe')
  return guardarArchivo(pdf, nombreDelInforme())
}
