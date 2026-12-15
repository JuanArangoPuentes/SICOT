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
 * Aviso cuando la dirección configurada va a quedar bloqueada por Android.
 *
 * <h2>Qué problema resuelve</h2>
 * Android bloquea por omisión el tráfico sin cifrar en las compilaciones de
 * **publicación**. Una instalación publicada apuntando a un servidor servido
 * por `http://` no habla con él y **no muestra ningún error**: las peticiones no
 * salen. Quien lo sufra concluirá que el servidor está caído o que la
 * aplicación no sirve, y ninguna de las dos cosas será cierta.
 *
 * <p>Es un caso que va a ocurrir, no una hipótesis: la dirección se escribe a
 * mano en cada instalación —ver {@link apiBase}— y el servidor de un Centro
 * dentro de su propia red puede perfectamente no tener TLS todavía (ADR-009).
 *
 * <h2>Qué NO hace esto</h2>
 * No desbloquea nada. Escribir una excepción de seguridad de red para el
 * servidor del Centro exige el nombre de ese servidor, y **nadie lo ha dado
 * todavía**; inventarlo sería peor que dejarlo sin escribir, y así está dicho en
 * ADR-012. Lo único que se hace aquí es que el fallo deje de ser mudo.
 *
 * <h2>Por qué no avisa en el APK de pruebas</h2>
 * Desde el 18-10-2026 se publica, además del APK oficial, uno de pruebas
 * (compilación de depuración) que SÍ acepta `http://`, para probar contra un
 * portátil de la red local sin montar certificados. Con el aviso, quien lo
 * usaba bien leía que su conexión no iba a funcionar. JavaScript solo no puede
 * distinguir las dos compilaciones; lo pregunta al puente nativo
 * `SicotCompilacion` (Compilacion.kt). Si el puente no está —un APK anterior a
 * este cambio—, se avisa como antes: un aviso de más cuesta una frase, uno de
 * menos cuesta el diagnóstico entero.
 *
 * @returns el aviso, o `null` si no aplica.
 */
export function avisoTraficoSinCifrar(direccion: string): string | null {
  const limpia = direccion.trim()
  if (!limpia.toLowerCase().startsWith('http://')) return null
  if (!enAplicacionEmpaquetada() || !enAndroid()) return null
  if (compilacionQueAceptaHttp()) return null
  return (
    'Android bloquea las conexiones sin cifrar. Con esta dirección la aplicación ' +
    'no podrá hablar con el servidor y no mostrará ningún error al intentarlo. ' +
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
