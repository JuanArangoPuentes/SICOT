// Lo que se va escribiendo en el formulario de un documento, guardado en este
// equipo mientras se escribe.
//
// Un informe pide más de veinte datos y dieciséis obligaciones: si se cerraba
// la ventana, se iba la luz o el teléfono mataba la aplicación, se perdía todo,
// porque lo escrito solo vivía en memoria hasta generar (31-12-2026).
//
// Las cédulas, las cuentas y los correos NO se guardan: el equipo puede ser
// compartido y el almacenamiento del navegador queda ahí. Se vuelven a pedir.

import type { PlantillaDocumento, TablasDelDocumento } from '@/services/api/types'

export interface BorradorDelDocumento {
  datos: Record<string, string>
  tablas: TablasDelDocumento
  notas?: string
  /** Cuándo se guardó, en ISO. */
  guardadoEn: string
}

const clave = (contratoId: number, subStepId: string) => `sicot.borradorDocumento.${contratoId}.${subStepId}`

type Campo = PlantillaDocumento['campos'][number]

/** Un servidor anterior no dice cuáles son personales: ahí se reconocen por su nombre. */
export const esPersonal = (campo: Campo): boolean => campo.personal ?? /cedula|cuenta|banco|correo/i.test(campo.clave)

/** Guarda lo escrito y dice si pudo. Con todo vacío, borra el que hubiera. */
export function guardarBorradorDelDocumento(
  contratoId: number,
  subStepId: string,
  plantilla: PlantillaDocumento,
  escrito: Omit<BorradorDelDocumento, 'guardadoEn'>,
): boolean {
  const datos: Record<string, string> = {}
  for (const campo of plantilla.campos) {
    const valor = escrito.datos[campo.clave]?.trim()
    if (valor && !esPersonal(campo)) datos[campo.clave] = valor
  }
  const tablas = Object.fromEntries(Object.entries(escrito.tablas).filter(([, filas]) => filas.length > 0))
  const notas = escrito.notas?.trim()
  if (Object.keys(datos).length === 0 && Object.keys(tablas).length === 0 && !notas) {
    borrarBorradorDelDocumento(contratoId, subStepId)
    return false
  }
  try {
    const borrador: BorradorDelDocumento = {
      datos,
      tablas,
      ...(notas ? { notas } : {}),
      guardadoEn: new Date().toISOString(),
    }
    localStorage.setItem(clave(contratoId, subStepId), JSON.stringify(borrador))
    return true
  } catch {
    // Almacenamiento bloqueado o lleno: el formulario no dirá que guardó.
    return false
  }
}

/** El borrador guardado, o null si no hay o no tiene la forma esperada. */
export function leerBorradorDelDocumento(contratoId: number, subStepId: string): BorradorDelDocumento | null {
  try {
    const crudo = JSON.parse(localStorage.getItem(clave(contratoId, subStepId)) ?? 'null') as Partial<
      Record<keyof BorradorDelDocumento, unknown>
    > | null
    if (!crudo || typeof crudo.guardadoEn !== 'string') return null
    const datos: Record<string, string> = {}
    for (const [k, v] of Object.entries(crudo.datos ?? {})) if (typeof v === 'string') datos[k] = v
    const tablas: TablasDelDocumento = {}
    for (const [k, filas] of Object.entries(crudo.tablas ?? {})) {
      if (Array.isArray(filas) && filas.every((f) => Array.isArray(f) && f.every((c) => typeof c === 'string')))
        tablas[k] = filas as string[][]
    }
    return {
      datos,
      tablas,
      ...(typeof crudo.notas === 'string' ? { notas: crudo.notas } : {}),
      guardadoEn: crudo.guardadoEn,
    }
  } catch {
    return null
  }
}

export function borrarBorradorDelDocumento(contratoId: number, subStepId: string): void {
  try {
    localStorage.removeItem(clave(contratoId, subStepId))
  } catch {
    // Sin almacenamiento tampoco hay borrador que borrar.
  }
}
