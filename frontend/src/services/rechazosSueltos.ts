// Las promesas que se lanzan sin esperar y fallan sin que nadie las atienda.
//
// La aplicación tiene varios `void promesa` a propósito: cosas que no deben
// retrasar la pantalla (cargar la copia local, la cola de cambios, avisar al
// servidor al cerrar sesión). Cada una debería traer su propio `catch`, y las
// de la sesión ya lo traen (hallazgo B19 de la revisión de seguridad). Pero
// basta con que una nueva se escape para que su fallo se pierda: el navegador
// lo deja en la consola como «Uncaught (in promise)» sin decir de dónde viene,
// y en la WebView del APK ni eso se ve.
//
// Esto es la red de debajo: escucha `unhandledrejection` y lo anota en la
// consola con una etiqueta que se puede buscar. No hace nada más a propósito:
// ni recarga, ni cierra la sesión, ni lo pinta en pantalla. Un rechazo suelto
// casi siempre es algo secundario que ya falló (una lectura de fondo), y
// convertirlo en un error a la vista tumbaría una pantalla que funciona.
// `preventDefault` solo quita el aviso duplicado del navegador, porque ya
// queda el nuestro.

let vigilando = false

/** Anota un rechazo sin atender. Exportada para las pruebas. */
export function anotarRechazoSuelto(evento: PromiseRejectionEvent): void {
  console.error('[SICOT] Una promesa falló sin que nadie atendiera el error:', evento.reason)
  evento.preventDefault()
}

/** Se llama una vez al arrancar, en main.tsx. */
export function vigilarRechazosSueltos(): void {
  if (vigilando || typeof window === 'undefined') return
  vigilando = true
  window.addEventListener('unhandledrejection', anotarRechazoSuelto)
}
