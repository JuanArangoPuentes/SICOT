// Dónde se está ejecutando SICOT, y qué consecuencias tiene.
//
// La aplicación es la misma en tres sitios —navegador, instalador de escritorio
// y APK de Android (ADR-012)— y casi nunca necesita saber en cuál está. Este
// módulo existe por una excepción concreta y con consecuencias: Android bloquea
// el tráfico sin cifrar, y lo hace **en silencio**.

/**
 * ¿Se está ejecutando dentro de la aplicación empaquetada con Tauri?
 *
 * Tauri 2 inyecta `__TAURI_INTERNALS__` en la ventana del WebView. Se comprueba
 * esa marca y no el origen —`http://tauri.localhost` en Android— porque el
 * origen es un detalle de implementación que Tauri ya ha cambiado entre
 * versiones mayores, y la marca es parte de su interfaz pública.
 */
export function enAplicacionEmpaquetada(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

/** ¿El sistema operativo es Android? */
export function enAndroid(): boolean {
  return typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent)
}

/** ¿El sistema operativo es Windows? */
export function enWindows(): boolean {
  return typeof navigator !== 'undefined' && /windows/i.test(navigator.userAgent)
}

/**
 * ¿La aplicación instalada tiene que preguntar dónde guardar?
 *
 * El WebView de Android no tiene gestor de descargas, y el de Mac cancela toda
 * descarga si la aplicación no pone uno propio: en los dos, «Descargar» no
 * hacía nada y no lo decía. En Linux se usa el mismo camino, que no depende de
 * dónde deje los archivos cada distribución. WebView2, en Windows, sí descarga.
 */
export function guardaConDialogoDelSistema(): boolean {
  return enAplicacionEmpaquetada() && !enWindows()
}

/** ¿Es un iPhone o un iPad? El iPad se presenta como un Mac, pero con pantalla táctil. */
export function enIphoneOIpad(): boolean {
  if (typeof navigator === 'undefined') return false
  const agente = navigator.userAgent
  return /iphone|ipad|ipod/i.test(agente) || (/macintosh/i.test(agente) && navigator.maxTouchPoints > 1)
}

/** ¿SICOT se abrió desde su icono (instalado desde el navegador) y no en una pestaña? */
export function enWebInstalada(): boolean {
  if (typeof window === 'undefined' || enAplicacionEmpaquetada()) return false
  // `standalone` es el modo propio de Safari en iPhone, anterior al estándar.
  if ((navigator as Navigator & { standalone?: boolean }).standalone === true) return true
  return typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches
}

/** ¿Tiene sentido explicar cómo instalar SICOT? No, si ya es una aplicación. */
export function sePuedeInstalarDesdeAqui(): boolean {
  return !enAplicacionEmpaquetada() && !enWebInstalada()
}

/**
 * Qué es este cliente, para decírselo al servidor al abrir sesión.
 *
 * El servidor NO lo puede averiguar solo: la instalación de escritorio usa el
 * motor web del sistema (WebView2 en Windows), así que su `User-Agent` es
 * indistinguible del de un navegador. Sin esta declaración, el informe semanal
 * del servidor diría «navegador» de todo el mundo y la aplicación de escritorio
 * no aparecería nunca, aunque sea con la que trabaja el supervisor.
 *
 * Aquí no se adivina nada: `enAplicacionEmpaquetada()` comprueba si existe el
 * puente de Tauri, que solo existe dentro de la aplicación empaquetada.
 */
export function clienteQueSeConecta(): 'escritorio' | 'android' | 'navegador' {
  if (!enAplicacionEmpaquetada()) return 'navegador'
  return enAndroid() ? 'android' : 'escritorio'
}

/**
 * ¿El APK instalado es el de pruebas, que acepta `http://`?
 *
 * Lo responde el puente nativo `SicotCompilacion` (Compilacion.kt). Cualquier
 * fallo del puente cuenta como «no»: es la respuesta que conserva el aviso.
 */
function compilacionQueAceptaHttp(): boolean {
  const puente = (window as unknown as { SicotCompilacion?: { aceptaHttp?: () => boolean } }).SicotCompilacion
  try {
    return puente?.aceptaHttp?.() === true
  } catch {
    return false
  }
}

/**
 * ¿La dirección apunta a este mismo equipo o a una red privada? Es donde un
 * `http://` es un descuido tolerable —el backend de desarrollo, un portátil en
 * la red del Centro mientras se monta el certificado— y no la contraseña del
 * supervisor cruzando Internet sin cifrar.
 *
 * Cuenta: `localhost` (y `*.localhost`), 127.0.0.0/8, `::1`, y los rangos
 * privados de RFC 1918: 10.0.0.0/8, 172.16.0.0/12 y 192.168.0.0/16. Una
 * dirección que no se puede leer no cuenta como local: ante la duda, se avisa.
 */
export function esDireccionLocalOPrivada(direccion: string): boolean {
  let host: string
  try {
    host = new URL(direccion.trim()).hostname.toLowerCase()
  } catch {
    return false
  }
  if (host === 'localhost' || host.endsWith('.localhost')) return true
  if (host === '[::1]' || host === '::1') return true
  const ip = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)
  if (!ip) return false
  const [a, b] = [Number(ip[1]), Number(ip[2])]
  return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
}

/**
 * Aviso cuando la dirección configurada es `http://`: en Android porque la
 * conexión no va a salir, y en cualquier sitio porque, si sale, va sin cifrar.
 *
 * <h2>En el APK oficial de Android: no va a funcionar</h2>
 * Android bloquea por omisión el tráfico sin cifrar en las compilaciones de
 * **publicación**. Una instalación publicada apuntando a un servidor servido
 * por `http://` no habla con él y **no muestra ningún error**: las peticiones no
 * salen. Quien lo sufra concluirá que el servidor está caído o que la
 * aplicación no sirve, y ninguna de las dos cosas será cierta.
 *
 * <p>Es un caso que va a ocurrir, no una hipótesis: la dirección se escribe a
 * mano en cada instalación —ver {@link apiBase}— y el servidor de un Centro
 * dentro de su propia red puede perfectamente no tener TLS todavía (ADR-009).
 * Ahí el aviso sale con cualquier dirección `http://`, también la de una red
 * privada: Android la bloquea igual.
 *
 * <h2>En el escritorio, el navegador y el APK de pruebas: va a funcionar, y ese es el problema</h2>
 * Hasta el 15-12-2026 este aviso solo existía en Android (hallazgo M11 de la
 * revisión de seguridad). La aplicación de escritorio acepta `http://` sin
 * decir nada, y entonces el correo, la contraseña y el token de sesión viajan
 * sin cifrar: cualquiera en la misma red —el wifi de una obra, un hotel— los
 * lee. Ahora avisa en todas partes cuando la dirección es `http://` y NO es
 * este equipo ni una red privada (ver {@link esDireccionLocalOPrivada}). No
 * bloquea: puede haber una razón para usarla mientras se monta el certificado,
 * y un bloqueo sin salida dejaría la instalación muda; lo que no puede pasar es
 * que nadie se entere.
 *
 * <h2>Qué NO hace esto</h2>
 * No desbloquea nada. Escribir una excepción de seguridad de red para el
 * servidor del Centro exige el nombre de ese servidor, y **nadie lo ha dado
 * todavía**; inventarlo sería peor que dejarlo sin escribir, y así está dicho en
 * ADR-012. Lo único que se hace aquí es que el fallo deje de ser mudo.
 *
 * <h2>Por qué en el APK de pruebas solo avisa como en el escritorio</h2>
 * Desde el 18-10-2026 se publica, además del APK oficial, uno de pruebas
 * (compilación de depuración) que SÍ acepta `http://`, para probar contra un
 * portátil de la red local sin montar certificados. Con el aviso de Android,
 * quien lo usaba bien leía que su conexión no iba a funcionar. JavaScript solo
 * no puede distinguir las dos compilaciones; lo pregunta al puente nativo
 * `SicotCompilacion` (Compilacion.kt). Si el puente no está —un APK anterior a
 * ese cambio—, se avisa como antes: un aviso de más cuesta una frase, uno de
 * menos cuesta el diagnóstico entero.
 *
 * @returns el aviso, o `null` si no aplica.
 */
export function avisoTraficoSinCifrar(direccion: string): string | null {
  const limpia = direccion.trim()
  if (!limpia.toLowerCase().startsWith('http://')) return null
  if (enAplicacionEmpaquetada() && enAndroid() && !compilacionQueAceptaHttp()) {
    return (
      'Android bloquea las conexiones sin cifrar. Con esta dirección la aplicación ' +
      'no podrá hablar con el servidor y no mostrará ningún error al intentarlo. ' +
      'Pida al área de sistemas la dirección https:// del servidor del Centro.'
    )
  }
  if (esDireccionLocalOPrivada(limpia)) return null
  return (
    'Atención: esta dirección empieza por http://, así que la conexión con el servidor NO va cifrada. ' +
    'Su correo, su contraseña y los datos de los contratos viajarían a la vista de cualquiera en la misma red. ' +
    'Pida al área de sistemas la dirección https:// del servidor del Centro.'
  )
}

/**
 * Qué usa la aplicación si la dirección del servidor se deja vacía.
 *
 * Configuración decía siempre «el mismo origen desde el que se sirve la
 * aplicación», y eso solo es cierto en el despliegue web, que se compila con
 * `VITE_API_URL` vacío. El APK y el instalador se compilan sin definirla, así
 * que vacío significa la dirección de desarrollo, `http://localhost:8080`: en
 * un teléfono, el propio teléfono, donde no hay ningún servidor de SICOT. Quien
 * lo dejaba vacío porque la pantalla se lo sugería se quedaba sin conexión.
 *
 * @param origenCompilado la dirección horneada al compilar (`ORIGEN_COMPILADO`
 *        de services/api/client.ts).
 */
export function queUsaLaDireccionVacia(origenCompilado: string): string {
  if (origenCompilado === '') return 'Déjelo vacío para usar el mismo origen desde el que se sirve la aplicación.'
  const base = `Si lo deja vacío, se usa la dirección con la que se compiló esta instalación (${origenCompilado})`
  if (enAplicacionEmpaquetada() && enAndroid() && /\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(origenCompilado)) {
    return `${base}, que en el teléfono apunta al propio teléfono: escriba la dirección https:// del servidor de su Centro.`
  }
  return `${base}.`
}

/**
 * Mensaje para cuando no se puede alcanzar el servidor al iniciar sesión.
 *
 * Antes era siempre «No se pudo conectar con el servidor.», sin más. Es verdad,
 * pero no dice qué revisar, y en el APK de Android hay dos causas que solo
 * existen ahí y que el usuario no puede adivinar:
 *
 * - `http://` en una compilación de publicación: Android no deja salir la
 *   petición (ya lo avisa {@link avisoTraficoSinCifrar} antes de intentarlo).
 * - `https://` con el certificado local de Caddy (ADR-009): la aplicación solo
 *   confía en él si está instalado en el teléfono. Comprobado en el emulador el
 *   18 de septiembre de 2026: sin instalar la raíz, el acceso falla con el
 *   mismo mensaje genérico que un servidor caído.
 *
 * Desde el navegador del teléfono lo segundo no pasa por aquí —el navegador
 * muestra su propia página de advertencia antes—, así que la pista del
 * certificado se da solo dentro del APK.
 */
export function mensajeSinConexion(direccion: string): string {
  const base = 'No se pudo conectar con el servidor.'
  if (!enAplicacionEmpaquetada()) return base
  // Una instalación recién hecha apunta a la dirección de desarrollo, que en
  // el equipo del supervisor no es ningún servidor: lo primero es escribir la
  // del Centro. Antes salía el mismo mensaje que con el servidor caído.
  if (/\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(direccion.trim())) {
    return (
      `${base} Esta instalación todavía no tiene la dirección del servidor de su Centro: pulse la dirección ` +
      'que aparece junto a «Servidor:», abajo, y escriba la que le dé el área de sistemas (empieza por https://).'
    )
  }
  if (!enAndroid()) {
    // La aplicación de escritorio (WebView2) usa el almacén de certificados de
    // Windows: con el certificado propio de Caddy sin instalar, no hay página
    // de advertencia que aceptar como en un navegador; el acceso falla sin más.
    return direccion.trim().toLowerCase().startsWith('https://')
      ? `${base} Revise que la dirección sea la correcta. Si el servidor del Centro usa un certificado propio, ` +
          'instálelo en este equipo: doble clic en el archivo .crt que le dé el área de sistemas → Instalar ' +
          'certificado → Usuario actual → Colocar todos los certificados en el siguiente almacén → Entidades de ' +
          'certificación raíz de confianza. Después cierre y vuelva a abrir SICOT.'
      : `${base} Revise la dirección del servidor (pulse la que aparece junto a «Servidor:»).`
  }
  if (direccion.trim().toLowerCase().startsWith('https://')) {
    return (
      `${base} Revise que la dirección sea la correcta. Si el servidor del Centro usa un certificado propio, ` +
      'tiene que estar instalado en este teléfono: Ajustes → Seguridad → Cifrado y credenciales → Instalar un ' +
      'certificado → Certificado de CA. El área de sistemas del Centro le dará el archivo. Con un certificado ' +
      'propio, la aplicación solo se conecta si el nombre del servidor termina en .internal, .local, .home.arpa ' +
      'o .test.'
    )
  }
  return `${base} Revise que la dirección del servidor sea la correcta.`
}
