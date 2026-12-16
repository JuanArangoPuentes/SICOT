// Servidor MCP de SICOT — punto de entrada. Lee la configuración, crea el
// cliente del backend, registra las herramientas y conecta por stdio.
//
// Las herramientas viven en herramientas.ts y la configuración en
// configuracion.ts; este archivo es lo único con efectos al cargarse, y por eso
// las pruebas no lo importan.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { leerConfiguracion } from "./configuracion.js";
import { registrarHerramientas } from "./herramientas.js";
import { crearClienteSicot } from "./sicotClient.js";

// Falla aquí, antes de conectar, si falta algo o la URL no es segura. Se
// atrapa para mostrar solo el mensaje: la traza de Node encima de «use https»
// esconde justo la línea que hay que leer.
let config: ReturnType<typeof leerConfiguracion>;
try {
  config = leerConfiguracion();
} catch (e) {
  console.error(`El servidor MCP de SICOT no arrancó: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}

const server = new McpServer({ name: "sicot", version: "1.1.1" });
registrarHerramientas(server, { soloLectura: config.soloLectura, sicotFetch: crearClienteSicot(config) });

// Por stderr, que es la consola de quien lanzó el servidor: stdout es el canal
// del protocolo MCP y escribir ahí lo corrompería. Sirve para que nadie se
// pregunte por qué el asistente «no ve» las herramientas de escritura.
console.error(
  config.soloLectura
    ? "SICOT MCP en modo solo lectura: las herramientas de escritura no se registran (SICOT_MCP_SOLO_LECTURA=false para habilitarlas)."
    : "SICOT MCP con herramientas de escritura habilitadas (SICOT_MCP_SOLO_LECTURA=false).",
);

const transport = new StdioServerTransport();
await server.connect(transport);
