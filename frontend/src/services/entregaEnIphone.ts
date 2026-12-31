// Entregar un archivo en un iPhone o un iPad.
//
// Safari solo deja compartir, o abrir una pestaña, mientras dura el toque de la
// persona. SICOT primero le pide el archivo al servidor y, cuando llega, el
// toque ya venció: la hoja de compartir se niega y la pestaña se bloquea. Y con
// SICOT en la pantalla de inicio no hay gestor de descargas, así que un enlace
// `download` no hace nada o deja la aplicación tapada por el PDF, sin forma de
// volver.
//
// La salida es la misma en los dos casos: si el sistema se niega, se muestra un
// aviso con un botón y la persona lo toca. Ese toque sí vale.

/** El aviso, y qué hacer con el toque. `null` si la persona lo cierra sin usarlo. */
function pedirUnToque(
  nombreArchivo: string,
  rotulo: string,
  enlace: { href: string; download?: string } | null,
  alTocar: () => Promise<boolean>,
): Promise<boolean> {
  return new Promise((resolver) => {
    const dialogo = document.createElement('dialog')
    dialogo.className = 'entrega-de-archivo card'
    dialogo.setAttribute('aria-labelledby', 'entrega-de-archivo-titulo')

    const titulo = document.createElement('h2')
    titulo.id = 'entrega-de-archivo-titulo'
    titulo.textContent = 'El archivo está listo'
    const nombre = document.createElement('p')
    nombre.textContent = nombreArchivo

    const accion = document.createElement(enlace ? 'a' : 'button')
    accion.className = 'btn-green'
    accion.textContent = rotulo
    if (accion instanceof HTMLAnchorElement && enlace) {
      accion.href = enlace.href
      if (enlace.download) accion.download = enlace.download
      else {
        accion.target = '_blank'
        accion.rel = 'noopener'
      }
    }

    const cerrar = document.createElement('button')
    cerrar.type = 'button'
    cerrar.className = 'btn-ghost'
    cerrar.textContent = 'Cerrar'

    const terminar = (usado: boolean) => {
      dialogo.remove()
      resolver(usado)
    }
    accion.addEventListener('click', () => {
      // Tras el clic y no durante: quitar el enlace antes de que el navegador
      // lo siga cancela la apertura.
      void alTocar().then((usado) => {
        if (usado) setTimeout(() => terminar(true), 0)
      })
    })
    cerrar.addEventListener('click', () => terminar(false))
    dialogo.addEventListener('cancel', () => terminar(false))
    // Puede haber otro diálogo de SICOT debajo, y Escape no debe cerrar los dos.
    dialogo.addEventListener('keydown', (e) => e.stopPropagation())

    dialogo.append(titulo, nombre, accion, cerrar)
    document.body.appendChild(dialogo)
    dialogo.showModal()
  })
}

/** La hoja de compartir: «Guardar en Archivos», «Imprimir», correo… */
async function compartir(archivo: File): Promise<'compartido' | 'cancelado' | 'necesita-un-toque'> {
  try {
    await navigator.share({ files: [archivo] })
    return 'compartido'
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return 'cancelado'
    return 'necesita-un-toque'
  }
}

/** Con SICOT en la pantalla de inicio: la hoja de compartir del sistema. */
export async function entregarCompartiendo(
  contenido: Blob,
  nombreArchivo: string,
): Promise<'compartido' | 'cancelado' | 'navegador'> {
  const archivo = new File([contenido], nombreArchivo, { type: contenido.type || 'application/octet-stream' })
  if (!navigator.canShare?.({ files: [archivo] })) {
    // Un tipo que el sistema no comparte: queda el enlace, que la persona toca.
    const href = URL.createObjectURL(contenido)
    setTimeout(() => URL.revokeObjectURL(href), 300_000)
    const usado = await pedirUnToque(nombreArchivo, 'Descargar', { href, download: nombreArchivo }, async () => true)
    return usado ? 'navegador' : 'cancelado'
  }
  const primero = await compartir(archivo)
  if (primero !== 'necesita-un-toque') return primero
  const usado = await pedirUnToque(
    nombreArchivo,
    'Guardar o compartir',
    null,
    // Si cierra la hoja sin elegir, el aviso sigue ahí para intentarlo otra vez.
    async () => (await compartir(archivo)) === 'compartido',
  )
  return usado ? 'compartido' : 'cancelado'
}

/** En una pestaña de Safari que no dejó abrir otra: un enlace que la persona toca. */
export async function abrirConUnToque(direccion: string, nombreArchivo: string): Promise<'abierto' | 'cancelado'> {
  const usado = await pedirUnToque(nombreArchivo, 'Abrir el documento', { href: direccion }, async () => true)
  return usado ? 'abierto' : 'cancelado'
}
