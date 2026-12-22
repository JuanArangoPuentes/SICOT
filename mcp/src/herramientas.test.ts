// Cada herramienta es un llamado 1:1 a un endpoint del backend: lo que la
// prueba de `servidor.test.ts` no cubre es que CADA una arme la ruta, el
// método y el cuerpo correctos. `listTools()` solo comprueba que la
// herramienta se anuncie, no que al llamarla pida lo que dice que pide — un
// error de tecleo en la ruta o en el verbo pasaría sin que ninguna prueba lo
// note, hasta que alguien lo use contra un backend real.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registrarHerramientas, sinDatosDeContacto } from "./herramientas.js";
import type { RequestOptions, SicotFetch } from "./sicotClient.js";

/** Cada llamada capturada: la ruta y las opciones con las que se llamó. */
interface Llamada {
  path: string;
  options: RequestOptions;
}

async function clienteCapturando(soloLectura: boolean) {
  const llamadas: Llamada[] = [];
  const sicotFetch: SicotFetch = (async (path: string, options: RequestOptions = {}) => {
    llamadas.push({ path, options });
    return { ok: true };
  }) as SicotFetch;

  const server = new McpServer({ name: "sicot-prueba", version: "0.0.0" });
  registrarHerramientas(server, { soloLectura, sicotFetch });
  const [lado1, lado2] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "prueba", version: "0.0.0" });
  await Promise.all([server.connect(lado1), client.connect(lado2)]);
  return { client, llamadas };
}

function textoDe(r: Awaited<ReturnType<Client["callTool"]>>): string {
  return (r.content as { type: string; text: string }[])[0].text;
}

describe("rutas de las herramientas de lectura", () => {
  it("obtener_contrato pide el contrato por id", async () => {
    const { client, llamadas } = await clienteCapturando(true);
    await client.callTool({ name: "obtener_contrato", arguments: { id: 7 } });
    assert.deepEqual(llamadas, [{ path: "/api/contratos/7", options: {} }]);
    await client.close();
  });

  it("listar_etapas_contrato pide las etapas de ese contrato", async () => {
    const { client, llamadas } = await clienteCapturando(true);
    await client.callTool({ name: "listar_etapas_contrato", arguments: { contratoId: 3 } });
    assert.equal(llamadas[0]?.path, "/api/contratos/3/etapas");
    await client.close();
  });

  it("listar_alertas va al contrato si se da contratoId, o a todas si no", async () => {
    const { client, llamadas } = await clienteCapturando(true);
    await client.callTool({ name: "listar_alertas", arguments: { contratoId: 5 } });
    await client.callTool({ name: "listar_alertas", arguments: {} });
    assert.equal(llamadas[0]?.path, "/api/contratos/5/alertas");
    assert.equal(llamadas[1]?.path, "/api/alertas");
    await client.close();
  });

  it("listar_formatos no pide nada de más", async () => {
    const { client, llamadas } = await clienteCapturando(true);
    await client.callTool({ name: "listar_formatos", arguments: {} });
    assert.deepEqual(llamadas, [{ path: "/api/formatos", options: {} }]);
    await client.close();
  });

  it("listar_listas_chequeo manda el tipo como query, u omite el filtro si no se da", async () => {
    const { client, llamadas } = await clienteCapturando(true);
    await client.callTool({ name: "listar_listas_chequeo", arguments: { tipo: "TRAMITE_PAGO" } });
    await client.callTool({ name: "listar_listas_chequeo", arguments: {} });
    assert.deepEqual(llamadas[0]?.options, { query: { tipo: "TRAMITE_PAGO" } });
    assert.deepEqual(llamadas[1]?.options, { query: { tipo: undefined } });
    await client.close();
  });

  it("obtener_lista_chequeo escapa el código en la ruta", async () => {
    const { client, llamadas } = await clienteCapturando(true);
    await client.callTool({ name: "obtener_lista_chequeo", arguments: { codigo: "GCCON-F-053" } });
    assert.equal(llamadas[0]?.path, "/api/listas-chequeo/GCCON-F-053");
    await client.close();
  });

  it("listar_usuarios pide /api/usuarios y listar_registros va al contrato o a todos", async () => {
    const { client, llamadas } = await clienteCapturando(true);
    await client.callTool({ name: "listar_usuarios", arguments: {} });
    await client.callTool({ name: "listar_registros", arguments: { contratoId: 9 } });
    await client.callTool({ name: "listar_registros", arguments: {} });
    assert.equal(llamadas[0]?.path, "/api/usuarios");
    assert.equal(llamadas[1]?.path, "/api/contratos/9/registros");
    assert.equal(llamadas[2]?.path, "/api/registros");
    await client.close();
  });
});

describe("rutas de las herramientas de escritura", () => {
  it("crear_contrato manda POST con los datos tal como llegaron", async () => {
    const { client, llamadas } = await clienteCapturando(false);
    const args = { numeroContrato: "CO1.PCCNTR.1", objeto: "Objeto", valor: 1000 };
    await client.callTool({ name: "crear_contrato", arguments: args });
    assert.equal(llamadas[0]?.path, "/api/contratos");
    assert.equal(llamadas[0]?.options.method, "POST");
    assert.deepEqual(llamadas[0]?.options.body, args);
    await client.close();
  });

  it("asignar_supervisor_contrato manda PATCH al sub-recurso del contrato", async () => {
    const { client, llamadas } = await clienteCapturando(false);
    await client.callTool({ name: "asignar_supervisor_contrato", arguments: { contratoId: 2, supervisorId: 11 } });
    assert.equal(llamadas[0]?.path, "/api/contratos/2/supervisor");
    assert.equal(llamadas[0]?.options.method, "PATCH");
    assert.deepEqual(llamadas[0]?.options.body, { supervisorId: 11 });
    await client.close();
  });

  it("cambiar_estado_contrato manda PATCH con el estado pedido", async () => {
    const { client, llamadas } = await clienteCapturando(false);
    await client.callTool({ name: "cambiar_estado_contrato", arguments: { contratoId: 4, estado: "ACTIVO" } });
    assert.equal(llamadas[0]?.path, "/api/contratos/4/estado");
    assert.equal(llamadas[0]?.options.method, "PATCH");
    assert.deepEqual(llamadas[0]?.options.body, { estado: "ACTIVO" });
    await client.close();
  });

  it("cambiar_estado_subetapa manda PATCH a la subetapa, no al contrato", async () => {
    const { client, llamadas } = await clienteCapturando(false);
    await client.callTool({ name: "cambiar_estado_subetapa", arguments: { subetapaId: 15, estado: "COMPLETADA" } });
    assert.equal(llamadas[0]?.path, "/api/subetapas/15/estado");
    assert.deepEqual(llamadas[0]?.options.body, { estado: "COMPLETADA" });
    await client.close();
  });

  it("marcar_alerta_leida manda PATCH sin cuerpo", async () => {
    const { client, llamadas } = await clienteCapturando(false);
    await client.callTool({ name: "marcar_alerta_leida", arguments: { id: 21 } });
    assert.equal(llamadas[0]?.path, "/api/alertas/21/leida");
    assert.equal(llamadas[0]?.options.method, "PATCH");
    assert.equal(llamadas[0]?.options.body, undefined);
    await client.close();
  });
});

describe("sinDatosDeContacto", () => {
  it("deja igual lo que no es una lista de usuarios", () => {
    assert.equal(sinDatosDeContacto(undefined), undefined);
    assert.equal(sinDatosDeContacto("texto"), "texto");
    assert.deepEqual(sinDatosDeContacto([null, 3, "x"]), [null, 3, "x"]);
  });
});
