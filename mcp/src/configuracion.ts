// Configuración del servidor MCP, leída del entorno UNA vez al arrancar.
//
// Vive en su propio módulo, y sin efectos al importarlo, por dos motivos. Uno:
// antes cada archivo leía `process.env` por su cuenta y `sicotClient.ts`
// lanzaba una excepción con solo importarlo si faltaban las credenciales, así
// que no había forma de probar nada del servidor sin un backend y una cuenta
// reales. Dos: todo lo que puede estar mal configurado tiene que fallar AL
// ARRANCAR, con un mensaje que diga qué variable corregir, y no en la primera
// herramienta que alguien llame — que es cuando ya hay un modelo esperando la
// respuesta y nadie mirando la consola.

export interface Configuracion {
  /** URL base del backend, ya validada (https, o http solo hacia esta misma máquina). */
  apiUrl: string;
  email: string;
  password: string;
  /** Si es true, las herramientas que cambian datos NO se registran. */
  soloLectura: boolean;
  /** Tiempo máximo de cada petición al backend, en milisegundos. */
  timeoutMs: number;
}

/**
 * Por defecto apunta al backend de desarrollo en esta misma máquina, que es
 * donde corre casi siempre. Es http y no https, y eso está bien SOLO porque es
 * localhost: el tráfico no sale de la máquina. Ver `validarUrlSicot`.
 */
export const URL_POR_DEFECTO = "http://localhost:8080";

/** 30 s: holgado para un backend lento, corto para no dejar a un modelo colgado indefinidamente. */
export const TIMEOUT_POR_DEFECTO_MS = 30_000;

/**
 * Hosts a los que se permite hablar por http sin cifrar. `URL.hostname`
 * devuelve las IPv6 entre corchetes, de ahí `[::1]`.
 */
const HOSTS_LOCALES = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Rechaza cualquier URL de SICOT que mande las credenciales en claro por la red.
 *
 * POR QUÉ. Este servidor inicia sesión con el correo y la contraseña de una
 * cuenta real y después manda su token en CADA petición. Con `http://` hacia
 * otra máquina, las dos cosas viajan legibles para cualquiera en el camino —la
 * red de la sede, el wifi de una práctica— y con ese token se puede crear,
 * asignar y cancelar contratos como esa cuenta. El valor por defecto era
 * `http://localhost:8080`, que es inofensivo; el riesgo era que alguien lo
 * copiara del README cambiando solo el host. Por eso no se avisa: se niega a
 * arrancar, que es lo único que no se puede pasar por alto.
 *
 * Localhost queda permitido porque es el caso normal de desarrollo y el
 * tráfico no sale de la máquina.
 */
export function validarUrlSicot(valor: string): string {
  let url: URL;
  try {
    url = new URL(valor);
  } catch {
    throw new Error(`SICOT_API_URL no es una URL válida: «${valor}». Ejemplo: https://sicot.ejemplo.co`);
  }
  if (url.protocol === "https:") return valor;
  if (url.protocol === "http:" && HOSTS_LOCALES.has(url.hostname)) return valor;
  if (url.protocol === "http:") {
    throw new Error(
      `SICOT_API_URL usa http:// hacia «${url.hostname}». El servidor MCP manda la contraseña y el token ` +
        "de la cuenta en cada petición, y por http viajarían sin cifrar. Use https://, o http:// solo " +
        "hacia localhost, 127.0.0.1 o [::1].",
    );
  }
  throw new Error(`SICOT_API_URL debe empezar por https:// (o http:// hacia localhost); se recibió «${url.protocol}».`);
}

/**
 * Lee `SICOT_MCP_SOLO_LECTURA`. Si no está, es true.
 *
 * Solo acepta `true` o `false`. Cualquier otro valor («no», «0», un error de
 * dedo como «flase») detiene el arranque en vez de interpretarse: adivinar en
 * una u otra dirección sería peor que preguntar, y quien escribió la variable
 * está justo delante de la consola en ese momento.
 */
export function leerSoloLectura(valor: string | undefined): boolean {
  const limpio = valor?.trim().toLowerCase();
  if (limpio === undefined || limpio === "" || limpio === "true") return true;
  if (limpio === "false") return false;
  throw new Error(
    `SICOT_MCP_SOLO_LECTURA debe ser "true" o "false" (se recibió «${valor}»). ` +
      'Sin la variable el servidor arranca en solo lectura; ponga "false" para habilitar las herramientas de escritura.',
  );
}

function leerTimeout(valor: string | undefined): number {
  if (valor === undefined || valor.trim() === "") return TIMEOUT_POR_DEFECTO_MS;
  const ms = Number(valor);
  if (!Number.isInteger(ms) || ms <= 0) {
    throw new Error(`SICOT_MCP_TIMEOUT_MS debe ser un entero positivo en milisegundos (se recibió «${valor}»).`);
  }
  return ms;
}

export function leerConfiguracion(env: NodeJS.ProcessEnv = process.env): Configuracion {
  const email = env.SICOT_EMAIL;
  const password = env.SICOT_PASSWORD;
  if (!email || !password) {
    throw new Error(
      "Faltan SICOT_EMAIL / SICOT_PASSWORD en el entorno. El servidor MCP actúa " +
        "como esa cuenta de SICOT, así que sus permisos (ADMINISTRADOR, GESTION o " +
        "SUPERVISOR) determinan qué herramientas funcionan.",
    );
  }
  return {
    apiUrl: validarUrlSicot(env.SICOT_API_URL?.trim() || URL_POR_DEFECTO),
    email,
    password,
    soloLectura: leerSoloLectura(env.SICOT_MCP_SOLO_LECTURA),
    timeoutMs: leerTimeout(env.SICOT_MCP_TIMEOUT_MS),
  };
}
