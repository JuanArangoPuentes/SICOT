// Guardar un archivo que la aplicación ya tiene en memoria —un PDF firmado que
// llegó del backend, un CSV construido en el momento— en el dispositivo.
//
// <h2>Por qué no basta con el patrón de navegador</h2>
// Las tres descargas de SICOT (documentos del contrato, formatos del catálogo y
// la exportación de registros) usaban una URL `blob:` y un enlace con el
// atributo `download`. En un navegador eso abre el gestor de descargas. Un
// WebView de Android no tiene gestor de descargas: el clic no hace nada, sin
// error y sin aviso. Se comprobó dentro del APK el 18 de septiembre de 2026 —el
// acta firmada llegaba del backend con un 200 y se perdía— y el síntoma era el
// peor posible: el supervisor pulsaba «Descargar» sobre el acta que acababa de
// firmar y no pasaba nada.
//
// <h2>Qué se hace en su lugar en Android, Mac y Linux</h2>
// Dentro de la aplicación instalada se abre el «Guardar como» del sistema, el usuario elige dónde
// —normalmente Descargas— y los bytes se escriben ahí. Es el mecanismo oficial
// de Tauri (plugins `dialog` y `fs`).
//
// En el navegador y en el instalador de Windows **no cambia nada**: allí el
// patrón de navegador funciona, y cambiar lo que funciona para unificar sería
// añadir riesgo sin beneficio. Por eso los plugins se importan de forma
// diferida, solo donde se usan: la aplicación web no carga ese código.
//
// El iPhone es el tercer caso, y no pasa por Tauri: ver entregaEnIphone.ts.

import { abrirConUnToque, entregarCompartiendo } from './entregaEnIphone'
import { enAplicacionEmpaquetada, enIphoneOIpad, enWebInstalada, guardaConDialogoDelSistema } from './entorno'

/** Qué pasó al intentar guardar. */
export type ResultadoGuardado =
  /** El archivo quedó escrito donde el usuario eligió (aplicación instalada, salvo Windows). */
  | 'guardado'
  /** El usuario cerró el «Guardar como», o la hoja de compartir, sin elegir. */
  | 'cancelado'
  /** Se entregó al gestor de descargas del navegador, que sigue por su cuenta. */
  | 'navegador'
  /**
   * Se entregó a la hoja de compartir del iPhone. No se sabe si lo guardó, lo
   * imprimió o lo envió, así que no se puede decir «quedó guardado».
   */
  | 'compartido'

/** Filtros del «Guardar como» por extensión, para que el sistema proponga bien el tipo. */
const FILTROS: Record<string, { name: string; extensions: string[] }> = {
  pdf: { name: 'Documento PDF', extensions: ['pdf'] },
  csv: { name: 'Hoja de cálculo CSV', extensions: ['csv'] },
  docx: { name: 'Documento de Word', extensions: ['docx'] },
  xlsx: { name: 'Libro de Excel', extensions: ['xlsx'] },
  // Sin estos, una foto de evidencia caía en «sin filtro» y el sistema podía
  // proponer guardarla con otro tipo.
  jpg: { name: 'Imagen JPEG', extensions: ['jpg', 'jpeg'] },
  jpeg: { name: 'Imagen JPEG', extensions: ['jpg', 'jpeg'] },
  png: { name: 'Imagen PNG', extensions: ['png'] },
}

/**
 * El teléfono no dejó escribir el archivo: sin espacio, una ubicación que no
 * admite escritura… Es distinto de que no llegara del servidor: intentarlo de
 * nuevo en un momento no lo arregla, y decir eso sería engañar. Los plugins de
 * Tauri rechazan con un texto, no con un Error, así que el motivo se conserva
 * aquí para mostrarlo tal cual.
 */
export class ErrorAlGuardar extends Error {
  constructor(motivo: string) {
    super(motivo)
    this.name = 'ErrorAlGuardar'
  }
}

export async function guardarArchivo(contenido: Blob, nombreArchivo: string): Promise<ResultadoGuardado> {
  if (guardaConDialogoDelSistema()) {
    try {
      return await guardarConDialogo(contenido, nombreArchivo)
    } catch (e) {
      throw new ErrorAlGuardar(typeof e === 'string' ? e : e instanceof Error ? e.message : String(e))
    }
  }
  if (enIphoneOIpad() && enWebInstalada()) return entregarCompartiendo(contenido, nombreArchivo)
  descargarComoNavegador(contenido, nombreArchivo)
  return 'navegador'
}

/**
 * Los únicos tipos que se abren en una pestaña. Todo lo demás se descarga.
 *
 * <h2>Por qué una lista cerrada</h2>
 * Una URL `blob:` hereda el ORIGEN de la página que la crea: abierta en una
 * pestaña, es una página de SICOT, con acceso a su `localStorage` —donde vive
 * el token de sesión— y a sus cookies. Y el tipo del blob es el que mandó el
 * servidor en `Content-Type`, que para un archivo cargado por un usuario puede
 * ser lo que ese usuario quiso. Un `text/html` o un `image/svg+xml` con un
 * `<script>` dentro se ejecutaría como SICOT (hallazgo B15 de la revisión de
 * seguridad). Un PDF y las imágenes rasterizadas los pinta el navegador con su
 * visor, sin ejecutar nada de la página; cualquier otra cosa se guarda como
 * archivo, que es lo que el usuario puede abrir con su programa.
 */
const TIPOS_QUE_SE_ABREN = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/gif', 'image/webp'])

/** El tipo del blob sin parámetros ni mayúsculas, si es de los que se abren; si no, null. */
function tipoQueSePuedeAbrir(contenido: Blob): string | null {
  const tipo = contenido.type.split(';')[0].trim().toLowerCase()
  return TIPOS_QUE_SE_ABREN.has(tipo) ? tipo : null
}

/**
 * Pone el archivo delante del usuario para leerlo: el borrador completo de un
 * documento antes de firmarlo.
 *
 * En el navegador se abre en otra pestaña, con su visor de PDF, pero solo si
 * es un PDF o una imagen (ver {@link TIPOS_QUE_SE_ABREN}); cualquier otro tipo
 * se descarga. Si el navegador bloquea la pestaña, se descarga como siempre.
 * En un iPhone, si Safari no deja abrir la pestaña, se ofrece un enlace; con
 * SICOT en la pantalla de inicio no hay pestañas y se usa la hoja de compartir.
 * En la aplicación empaquetada se guarda igual que una descarga: el APK no
 * tiene un visor al que entregarle el archivo sin añadir otro plugin, y en el
 * instalador de escritorio la descarga ya funciona; quien llama dice dónde
 * quedó.
 */
export async function abrirArchivo(contenido: Blob, nombreArchivo: string): Promise<ResultadoGuardado | 'abierto'> {
  if (enAplicacionEmpaquetada() || (enIphoneOIpad() && enWebInstalada())) {
    return guardarArchivo(contenido, nombreArchivo)
  }
  const tipo = tipoQueSePuedeAbrir(contenido)
  if (!tipo) {
    descargarComoNavegador(contenido, nombreArchivo)
    return 'navegador'
  }
  // Se vuelve a envolver con el tipo ya limpio: lo que abre la pestaña es
  // exactamente el tipo que se comprobó, sin parámetros que el navegador
  // pudiera interpretar de otra forma.
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }))
  const pestana = window.open(url, '_blank')
  if (!pestana && enIphoneOIpad()) {
    const resultado = await abrirConUnToque(url, nombreArchivo)
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    return resultado
  }
  if (!pestana) {
    URL.revokeObjectURL(url)
    descargarComoNavegador(contenido, nombreArchivo)
    return 'navegador'
  }
  // La pestaña necesita la dirección mientras carga el PDF; liberarla en el
  // acto la dejaba en blanco.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return 'abierto'
}

async function guardarConDialogo(contenido: Blob, nombreArchivo: string): Promise<ResultadoGuardado> {
  const [{ save }, { writeFile }] = await Promise.all([
    import('@tauri-apps/plugin-dialog'),
    import('@tauri-apps/plugin-fs'),
  ])
  const extension = nombreArchivo.split('.').pop()?.toLowerCase() ?? ''
  const filtro = FILTROS[extension]
  const destino = await save({ defaultPath: nombreArchivo, filters: filtro ? [filtro] : undefined })
  // `null` es que el usuario cerró el diálogo. No es un error y no se trata
  // como tal: quien decide no guardar no necesita que se le diga que falló.
  if (destino === null) return 'cancelado'
  await writeFile(destino, new Uint8Array(await contenido.arrayBuffer()))
  return 'guardado'
}

function descargarComoNavegador(contenido: Blob, nombreArchivo: string) {
  const url = URL.createObjectURL(contenido)
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = nombreArchivo
  document.body.appendChild(enlace)
  enlace.click()
  enlace.remove()
  // La dirección NO se libera en el acto. El clic solo le pide al navegador
  // que empiece la descarga; leer los bytes viene después, y liberar la
  // dirección en el mismo tic se los quita de debajo: el archivo sale vacío o
  // a medias, y el lector lo da por dañado. Es la misma carrera que dejaba la
  // pestaña en blanco en `abrirArchivo`, que se corrigió allí y aquí no.
  // Un minuto basta de sobra para un archivo que ya está entero en memoria.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
