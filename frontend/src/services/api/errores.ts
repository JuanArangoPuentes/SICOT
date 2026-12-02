// Qué decirle a la persona cuando la API responde con un error.
//
// Estaba copiado en los dos paneles grandes, con dos firmas distintas:
// SupervisorPanel.tsx lo tenía para un ApiError y GestionPanel.tsx para un
// error de cualquier tipo con texto de reserva. La regla de fondo —el campo que
// falla manda sobre el mensaje general— era la misma en los dos, escrita dos
// veces. Aquí está una sola vez.

import { ApiError } from './client'

/**
 * Lo que el servidor dijo que estaba mal, para un error que ya se sabe de la
 * API. En un 400 de validación el mensaje general es «Error de validación en
 * los datos enviados.» y lo que hay que corregir viene por campo: unas notas
 * de más de 4000 caracteres fallaban sin que nada dijera que el problema era su
 * largo (auditoría del 02-10-2026). Por eso el campo manda sobre el mensaje.
 */
export function campoQueFalla(e: ApiError): string {
  const porCampo = Object.values(e.detail?.fieldErrors ?? {})
  return porCampo[0] ?? e.message
}

/**
 * Igual, para un error que puede no venir de la API: si no viene de ella no se
 * adivina nada y se usa `siNoHay`, que lo escribe quien hizo la llamada y sabe
 * qué estaba intentando.
 */
export const motivoDelServidor = (e: unknown, siNoHay: string): string =>
  e instanceof ApiError ? campoQueFalla(e) : siNoHay
