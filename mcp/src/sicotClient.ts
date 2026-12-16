// Cliente delgado contra la API REST real del backend. No reimplementa
// ninguna regla de negocio: cada función es un llamado 1:1 a un endpoint
// existente. La autenticación se hace una vez (o al recibir 401) con las
// credenciales de la configuración (ver configuracion.ts).
//
// Ya no lee el entorno ni falla al importarse: recibe la configuración y la
// función `fetch` desde fuera. Así index.ts decide cuándo arrancar, y las
// pruebas pueden ejercitarlo sin red ni backend.

import type { Configuracion } from "./configuracion.js";

/**
 * Cómo se identifica este servidor en la auditoría de SICOT.
 *
 * Va en la cabecera `X-SICOT-Agente` de CADA petición, y el backend la usa para
 * registrar la acción con `origen = AGENTE` en vez de `USUARIO` (ver
 * V26__quien_actuo_fue_un_agente.sql).
 *
 * POR QUÉ. Este servidor inicia sesión con las credenciales de una cuenta real
 * y actúa como esa persona: crea contratos, asigna supervisores, cambia
 * estados. Hasta el 20-11-2026 todo eso quedaba en el expediente exactamente
 * igual que lo que el funcionario hacía con sus manos en la pantalla, es decir
 * indistinguible. En un expediente de contratación pública «lo decidió una
 * persona» frente a «lo propuso un modelo con sus credenciales» es justo la
 * distinción que hay que conservar, y SICOT ya tiene la regla escrita: la IA es
 * asesora, nunca autoridad.
 *
 * Se declara aquí, en el cliente, y no en cada herramienta: así una herramienta
 * nueva no puede olvidarse de hacerlo.
 */
const AGENTE = "servidor MCP de SICOT";

/** Largo máximo del mensaje de error del backend que se le pasa al modelo. */
export const LARGO_MAXIMO_MENSAJE_ERROR = 300;

export class SicotApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "SicotApiError";
  }
}

/**
 * Reduce la respuesta de error del backend a lo único que le sirve al modelo:
 * el código HTTP y el campo `message` de `ErrorResponse`, recortado.
 *
 * POR QUÉ. Antes se devolvía el cuerpo entero. Lo que diga ese texto llega tal
 * cual al contexto de un modelo externo, y el cuerpo de un error no está hecho
 * para eso: puede traer la ruta, los `fieldErrors` con los valores que se
 * enviaron, o —si algo falla antes del `GlobalExceptionHandler`, en un proxy o
 * en el contenedor— una página HTML o una traza con nombres de clases y
 * versiones. Nada de eso ayuda a decidir el siguiente paso, y todo es
 * información interna que no tiene por qué salir del servidor. El `message`
 * del backend ya está escrito para una persona («Contrato con id 9 no
 * encontrado»); con eso y el código basta.
 *
 * Si el cuerpo no es JSON o no trae `message`, no se adivina: queda solo el
 * código. Se quitan los caracteres de control para que un mensaje no pueda
 * simular líneas nuevas dentro de la respuesta de la herramienta.
 */
export function resumirErrorDelBackend(status: number, cuerpo: string): string {
  let mensaje: string | undefined;
  try {
    const datos: unknown = JSON.parse(cuerpo);
    if (datos && typeof datos === "object" && typeof (datos as { message?: unknown }).message === "string") {
      mensaje = (datos as { message: string }).message;
    }
  } catch {
    // No era JSON: probablemente HTML de un proxy o una traza. Se descarta entero.
  }
  if (!mensaje) return `${status}`;
  const limpio = mensaje.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
  if (!limpio) return `${status}`;
  const recortado =
    limpio.length > LARGO_MAXIMO_MENSAJE_ERROR ? `${limpio.slice(0, LARGO_MAXIMO_MENSAJE_ERROR)}…` : limpio;
  return `${status}: ${recortado}`;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
}

export type SicotFetch = <T = unknown>(path: string, options?: RequestOptions) => Promise<T>;

type Credenciales = Pick<Configuracion, "apiUrl" | "email" | "password" | "timeoutMs">;

/**
 * Crea la función que llama a SICOT con estas credenciales.
 *
 * Cada `fetch` lleva `AbortSignal.timeout`. Sin él, un backend que acepta la
 * conexión y no contesta —un reinicio a medias, una consulta bloqueada—
 * dejaba la herramienta esperando para siempre, y con ella al modelo y a la
 * persona del otro lado, sin un error que leer.
 */
export function crearClienteSicot(config: Credenciales, fetchImpl: typeof fetch = fetch): SicotFetch {
  let token: string | null = null;

  async function pedir(url: string | URL, init: RequestInit, path: string): Promise<Response> {
    try {
      return await fetchImpl(url, { ...init, signal: AbortSignal.timeout(config.timeoutMs) });
    } catch (e) {
      if (e instanceof Error && e.name === "TimeoutError") {
        throw new Error(`SICOT no respondió en ${config.timeoutMs} ms (${path}).`);
      }
      throw e;
    }
  }

  async function login(): Promise<string> {
    const res = await pedir(
      `${config.apiUrl}/api/auth/login`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-SICOT-Agente": AGENTE },
        body: JSON.stringify({ email: config.email, password: config.password }),
      },
      "/api/auth/login",
    );
    if (!res.ok) {
      throw new Error(`No se pudo autenticar contra SICOT (${resumirErrorDelBackend(res.status, await res.text())})`);
    }
    const data = (await res.json()) as { token: string; rol: string; nombre: string };
    token = data.token;
    return token;
  }

  /** Llama a un endpoint de SICOT, autenticando primero si hace falta y reintentando una vez si el token expiró. */
  async function sicotFetch<T>(path: string, options: RequestOptions = {}, retried = false): Promise<T> {
    if (!token) await login();

    const url = new URL(path, config.apiUrl);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }

    const res = await pedir(
      url,
      {
        method: options.method ?? "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          // En todas, no solo en las de escritura: una lectura declarada mantiene
          // el rastro completo de lo que miró el agente, y olvidarla en algunas
          // haría que la auditoría pareciera inconsistente.
          "X-SICOT-Agente": AGENTE,
          ...(options.body ? { "Content-Type": "application/json" } : {}),
        },
        body: options.body ? JSON.stringify(options.body) : undefined,
      },
      path,
    );

    if (res.status === 401 && !retried) {
      token = null;
      return sicotFetch<T>(path, options, true);
    }

    if (!res.ok) {
      throw new SicotApiError(
        res.status,
        `SICOT respondió ${resumirErrorDelBackend(res.status, await res.text())} (${path})`,
      );
    }

    if (res.status === 204) return undefined as T;
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  return (path, options) => sicotFetch(path, options);
}
