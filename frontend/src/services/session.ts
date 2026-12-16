// Sesión del usuario autenticado — persistida en localStorage para sobrevivir
// a recargas de página. El token viaja en el cliente HTTP (api/client.ts).

import { alResponderConSesion, apiBase, setAuthToken } from './api/client'
import { anotarContactoConElServidor, olvidarAccesoSinRed, sesionSinRedVigente } from './accesoSinRed'
import { colaDe } from './colaDeCambios'
import { copiaLocalDe } from './copiaLocal'
import type { AuthResponse } from './api/types'

const SESSION_KEY = 'sicot.session'

/**
 * La sesión tal como se guarda. `sinConexion` marca la que se abrió sin red
 * con la contraseña recordada en el equipo (ADR-015, punto 4): no lleva token,
 * así que sirve para ver la copia y guardar cambios, no para enviarlos.
 */
export type Sesion = AuthResponse & { sinConexion?: boolean }

// Lee la fecha de expiración ("exp", en segundos desde epoch) del payload del
// JWT sin verificar la firma — solo para decidir si vale la pena mandar el
// token o cerrar sesión de una vez. La verificación real (firma, tiempo)
// siempre la hace el backend en cada petición; esto es una optimización de
// UX para no esperar a un 401 cuando ya sabemos que el token venció.
function tokenExpirado(token: string): boolean {
  try {
    const payload = token.split('.')[1]
    if (!payload) return false
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
    const { exp } = JSON.parse(json) as { exp?: number }
    if (!exp) return false
    return Date.now() >= exp * 1000
  } catch {
    return false
  }
}

/**
 * Lo que sale de aquí sin esperarse (`void promesa`) no puede quedar sin
 * `catch`: un rechazo sin atender no avisa a nadie en la pantalla, y en algunos
 * entornos ensucia la consola como error sin contexto o tumba la prueba. Se
 * deja constancia en la consola, con qué se estaba haciendo, y se sigue: ni la
 * copia local ni la cola son motivo para no dejar entrar (hallazgo B19).
 */
function anotarFallo(queSeHacia: string) {
  return (e: unknown) => {
    console.error(`[sesión] Falló ${queSeHacia}:`, e)
  }
}

/**
 * De quién es la cola de cambios sin enviar: de esta cuenta Y de este
 * servidor, no solo de la cuenta.
 *
 * SICOT permite apuntar la misma instalación a otro Centro (ADR-016) sin
 * cerrar sesión primero: `Settings` cierra la sesión abierta al cambiar de
 * servidor, pero la cola de cambios sin enviar se queda a propósito, porque
 * es trabajo del supervisor que todavía no llegó a ningún servidor
 * (`clearSession`). Hasta el 15-12-2026 esa cola se guardaba solo por
 * `usuarioId`: si luego entraba en el servidor nuevo una cuenta con el mismo
 * id —nada raro entre cuentas tempranas o administrativas de Centros
 * distintos—, esa cola se reenviaba contra el servidor nuevo, con ids de
 * contrato y de subetapa que son del servidor viejo. Con el servidor en la
 * llave, la cola de un servidor no se mezcla con la de otro: sigue guardada,
 * sin perderse, hasta que esta misma cuenta vuelva a entrar en el servidor al
 * que de verdad pertenece.
 */
function claveDeLaCola(usuarioId: number): string {
  return `${apiBase()}::${usuarioId}`
}

/**
 * Lo que va con cualquier sesión que se abre o se retoma: de quién son la
 * copia local y la cola, y a quién se le apunta el contacto con el servidor.
 */
function adoptar(auth: Sesion) {
  setAuthToken(auth.sinConexion ? null : auth.token)
  // La copia local es de esta cuenta y de ninguna otra: dos supervisores
  // pueden compartir el portátil del Centro. Al cambiar de usuario,
  // `copiaLocalDe` vacía lo guardado antes de que nadie lo vea.
  void copiaLocalDe(String(auth.usuarioId)).catch(anotarFallo('preparar la copia local de la cuenta'))
  // La cola de esta cuenta se carga para verse, pero NO se envía al entrar.
  // Hasta el 15-12-2026 aquí salía sola todo lo guardado sin red, y eso
  // mandaba a nombre de quien entra ahora cambios que pudo hacer otra sesión
  // (otra persona con la contraseña recordada en el portátil compartido), sin
  // que lo viera (hallazgo M9). Ahora la franja «Cambios sin enviar» dice
  // cuántos hay y pide pulsar «Enviar N cambios»; ver `confirmados` en
  // colaDeCambios.ts.
  void colaDe(claveDeLaCola(auth.usuarioId)).catch(anotarFallo('cargar la cola de cambios sin enviar'))
  alResponderConSesion(() => anotarContactoConElServidor(auth.usuarioId))
}

export function getSession(): Sesion | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const auth = JSON.parse(raw) as Sesion
    const vencida = auth.sinConexion ? !sesionSinRedVigente(auth.usuarioId) : tokenExpirado(auth.token)
    if (vencida) {
      localStorage.removeItem(SESSION_KEY)
      setAuthToken(null)
      return null
    }
    // Adjunta el token al cliente HTTP de inmediato (durante el render, no en
    // un efecto): las peticiones de los paneles hijos se disparan en sus
    // propios efectos, que corren ANTES que el efecto de App.tsx que
    // sincroniza el token — sin esto, la primera petición tras recargar la
    // página siempre sale sin token, recibe 401 y cierra la sesión sola.
    adoptar(auth)
    return auth
  } catch {
    return null
  }
}

export function saveSession(auth: Sesion) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(auth))
  adoptar(auth)
}

type OyenteDeSesion = (auth: Sesion) => void
const oyentesDeSesion = new Set<OyenteDeSesion>()

/**
 * Avisa cuando la sesión abierta cambia de token sin cerrarse, como al cambiar
 * la contraseña propia. Devuelve cómo dejar de escuchar.
 *
 * App guarda la sesión en su estado y vuelve a poner el token de ese estado
 * cada vez que cambia: sin enterarse del token nuevo, un día lo pisaría con el
 * viejo —que el servidor ya revocó— y la sesión se cerraría sola con un 401.
 */
export function alRenovarSesion(oyente: OyenteDeSesion): () => void {
  oyentesDeSesion.add(oyente)
  return () => {
    oyentesDeSesion.delete(oyente)
  }
}

/** Sustituye la sesión abierta por la que devolvió el servidor y se lo dice a quien escucha. */
export function renovarSesion(auth: Sesion) {
  saveSession(auth)
  oyentesDeSesion.forEach((oyente) => oyente(auth))
}

/**
 * Lo guardado, sin retomarlo. `getSession` además adopta la sesión (recarga
 * la cola, intenta enviarla); esto es para quien solo pregunta, como el aviso
 * que dice si se entró sin red.
 */
export function leerSesionGuardada(): Sesion | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    return raw ? (JSON.parse(raw) as Sesion) : null
  } catch {
    return null
  }
}

/**
 * La sesión venció (el servidor respondió 401): se suelta el token y la sesión
 * guardada, y NADA más.
 *
 * <h2>Por qué no es {@link clearSession}</h2>
 * Hasta el 01-12-2026 el primer 401 llamaba al mismo cierre que el botón
 * «Cerrar sesión», y ese cierre borra la copia local y olvida el acceso sin
 * red. Pero vencer no es «terminé en este equipo»: el token de 8 horas vence
 * a media jornada en campo, sin que nadie cierre nada, y ese es justo el caso
 * para el que existen la copia y el acceso sin red (ver el comentario de
 * clearSession). Borrarlos ahí dejaba al supervisor sin red y sin nada.
 *
 * <p>La copia es de esta cuenta y de ninguna otra: si quien entra después es
 * otra persona, `copiaLocalDe` la vacía al adoptar su sesión, igual que hoy.
 * La cola tampoco se borra —es trabajo que todavía no llegó al servidor— y se
 * ofrece para enviar cuando la misma cuenta vuelva a entrar.
 */
export function olvidarSesionVencida() {
  localStorage.removeItem(SESSION_KEY)
  setAuthToken(null)
  alResponderConSesion(null)
  void colaDe(null).catch(anotarFallo('soltar la cola de cambios'))
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY)
  setAuthToken(null)
  alResponderConSesion(null)
  // Cerrar sesión borra la copia: lo que el supervisor veía sin red era el
  // expediente de un contrato, y no puede quedar en el equipo para el
  // siguiente que entre.
  void copiaLocalDe(null).catch(anotarFallo('borrar la copia local'))
  // Y con ella el acceso sin red, que sin copia abriría una sesión vacía.
  // Cerrar sesión es decir «terminé en este equipo»; el caso que el acceso
  // sin red cubre es otro —el token de 8 horas vence en campo sin que nadie
  // cierre nada— y ahí la copia sigue intacta.
  olvidarAccesoSinRed()
  // La cola, en cambio, no se borra: es trabajo suyo que todavía no llegó al
  // servidor. Deja de verse y se le ofrece enviarlo la próxima vez que entre
  // esta cuenta.
  void colaDe(null).catch(anotarFallo('soltar la cola de cambios'))
}
