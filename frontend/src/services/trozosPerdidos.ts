// Qué hacer cuando falta un trozo de la aplicación tras un redespliegue.
//
// Los paneles de cada rol se cargan bajo demanda (React.lazy en App.tsx), y
// cada build les da un nombre con hash nuevo. El servidor se actualiza solo
// desde master cada diez minutos: quien tenía SICOT abierto desde antes sigue
// con el index viejo, que pide trozos con un hash que ya no existe. Sin esto,
// abrir el panel dejaba la pantalla en blanco.
//
// Vite avisa de ese fallo con el evento `vite:preloadError`. La salida buena
// es recargar —el index nuevo trae los nombres nuevos—, pero UNA sola vez: si
// después de recargar el trozo sigue faltando (servidor a medio desplegar, red
// cortada), recargar otra vez sería un bucle que no deja ni leer el error. En
// ese caso se deja pasar el fallo y lo recoge el límite de errores de App.tsx,
// que lo dice con palabras y ofrece recargar a mano.

/** Dónde se anota que ya se recargó por un trozo perdido. */
export const MARCA_DE_RECARGA = 'sicot.recargaPorTrozoPerdido'

/**
 * Cuánto vale la marca. Pasado este tiempo, un trozo perdido vuelve a merecer
 * una recarga automática: es OTRO redespliegue (la pestaña siguió abierta
 * horas), no el bucle que la marca evita. Un minuto sobra para que la recarga
 * de la primera vez termine y vuelva a fallar si iba a fallar.
 */
const VIGENCIA_DE_LA_MARCA_MS = 60_000

function recargoHacePoco(ahora: number): boolean {
  try {
    const valor = Number(sessionStorage.getItem(MARCA_DE_RECARGA))
    return Number.isFinite(valor) && valor > 0 && ahora - valor < VIGENCIA_DE_LA_MARCA_MS
  } catch {
    // Sin almacenamiento no hay forma de saber si ya se recargó: se responde
    // «sí», que es el lado seguro (nunca un bucle; queda el botón «Recargar»).
    return true
  }
}

/**
 * Atiende un `vite:preloadError`. Devuelve si recargó.
 *
 * @param recargar se inyecta en las pruebas; en la aplicación es
 *        `window.location.reload`.
 */
export function atenderTrozoPerdido(
  evento: Event,
  recargar: () => void = () => window.location.reload(),
  ahora: number = Date.now(),
): boolean {
  if (recargoHacePoco(ahora)) return false
  try {
    sessionStorage.setItem(MARCA_DE_RECARGA, String(ahora))
  } catch {
    // Inalcanzable en la práctica (la lectura de arriba ya habría fallado).
    return false
  }
  // Sin esto Vite relanzaría el error, que alcanzaría a pintarse un instante
  // antes de que la recarga se lleve la página.
  evento.preventDefault()
  recargar()
  return true
}

/** Se registra una sola vez, al arrancar (main.tsx). Devuelve cómo dejar de escuchar. */
export function vigilarTrozosPerdidos(): () => void {
  const oyente = (e: Event) => {
    atenderTrozoPerdido(e)
  }
  window.addEventListener('vite:preloadError', oyente)
  return () => window.removeEventListener('vite:preloadError', oyente)
}
