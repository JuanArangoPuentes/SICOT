// El Informe de Supervisión es periódico: un contrato lleva varios, cada uno
// con su número. Hasta el 31-12-2026 SICOT dejaba firmar uno solo, y el del
// segundo mes no se podía hacer.
//
// Aquí se decide qué número sigue y desde qué día, con lo que ya está firmado.
// El servidor manda: si el número ya está firmado, lo rechaza.

import type { ContratoResponse, DocumentoResponse } from '@/services/api/types'
import { aDisplay } from './datosQueYaSabeElContrato'

export const TIPO_INFORME = 'INFORME_SUPERVISION'
const NOMBRE = 'Informe de Supervisión'

const dosCifras = (n: number) => String(n).padStart(2, '0')

/** «1», «No. 1» o «01» → «01»; null si no es un número de informe. Igual que en el servidor. */
export function numeroDeInforme(texto: string | null | undefined): string | null {
  const m = /^\D*(\d{1,3})\D*$/.exec(texto ?? '')
  return m && Number(m[1]) > 0 ? dosCifras(Number(m[1])) : null
}

const esInforme = (d: DocumentoResponse) => d.generadoPorIa && d.nombre.startsWith(NOMBRE)
/** Uno firmado antes de que llevaran número es el primero. */
const numeroDe = (d: DocumentoResponse) => Number(d.numeroInforme ?? '1')

/** El último informe firmado del contrato, por número, o undefined si no hay. */
export function ultimoInformeFirmado(documentos: DocumentoResponse[]): DocumentoResponse | undefined {
  return documentos
    .filter((d) => esInforme(d) && d.firmaId)
    .reduce<DocumentoResponse | undefined>(
      (ultimo, d) => (!ultimo || numeroDe(d) > numeroDe(ultimo) ? d : ultimo),
      undefined,
    )
}

export function yaEstaFirmado(documentos: DocumentoResponse[], numero: string | null): boolean {
  return numero !== null && documentos.some((d) => esInforme(d) && d.firmaId && numeroDe(d) === Number(numero))
}

/** AAAA-MM-DD → el día siguiente, o null si no es una fecha. */
function diaSiguiente(iso: string | null | undefined): string | null {
  const [a, m, d] = (iso ?? '').split('-').map(Number)
  if (!a || !m || !d) return null
  // En UTC: con la hora local, un cambio de zona horaria correría la fecha.
  return new Date(Date.UTC(a, m - 1, d + 1)).toISOString().slice(0, 10)
}

/**
 * El número que sigue y desde qué día va: el primero empieza con el contrato;
 * los demás, el día después de donde terminó el anterior, si se sabe.
 */
export function propuestaDeInforme(
  documentos: DocumentoResponse[],
  contrato: Pick<ContratoResponse, 'fechaInicio'> | null | undefined,
): Record<string, string> {
  const ultimo = ultimoInformeFirmado(documentos)
  const desde = aDisplay(ultimo ? diaSiguiente(ultimo.periodoHasta) : contrato?.fechaInicio)
  return {
    informeNumero: dosCifras(ultimo ? numeroDe(ultimo) + 1 : 1),
    ...(desde ? { periodoDesde: desde } : {}),
  }
}

/**
 * Qué ofrecer después de firmar un informe: hacer el que sigue o, si ya se
 * generó y quedó sin firmar, terminarlo. null si aún no hay ninguno firmado: el
 * primero se hace desde su sub-paso, que es el que lo cierra.
 */
export function informeSiguiente(documentos: DocumentoResponse[]): { numero: string; texto: string } | null {
  const ultimo = ultimoInformeFirmado(documentos)
  if (!ultimo) return null
  const numero = dosCifras(numeroDe(ultimo) + 1)
  const enBorrador = documentos.some((d) => esInforme(d) && !d.firmaId && d.numeroInforme === numero)
  return {
    numero,
    texto: enBorrador ? `Terminar el informe Nro. ${numero}` : `Hacer el informe siguiente (Nro. ${numero})`,
  }
}
