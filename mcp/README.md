# SICOT MCP

Servidor MCP (Model Context Protocol) delgado sobre la API real del backend. No
reimplementa ninguna regla de negocio: cada herramienta es un llamado 1:1 a un endpoint que ya
existe y ya está probado. La fuente de verdad sigue siendo el backend — este paquete es solo
plomería para que un asistente de IA (Claude Desktop, Claude Code, etc.) pueda leer y operar
SICOT con permiso.

## Por qué está curado y no es 1:1 con las 63 rutas del backend

Exponer cada endpoint mecánicamente como herramienta funciona mal para un LLM: demasiadas
opciones parecidas, sin contexto de cuáles tienen sentido combinar. Este servidor expone 14
herramientas de alto valor (lectura de
contratos/etapas/alertas/formatos/usuarios/registros/listas de chequeo, más las escrituras que no
dependen de reglas de negocio aún sin definir: crear contrato, asignar supervisor, cambiar el
estado del contrato, avanzar una subetapa, marcar alerta leída). Deliberadamente **no** incluye:
administración de cuentas (crear/editar/activar usuarios) ni carga de formatos (archivo binario,
se puede agregar después con el mismo patrón).

`cambiar_estado_contrato` se añadió el 06-10-2026: se había dejado fuera por ser «una máquina de
estados con reglas de negocio», pero esas reglas ya viven en `TransicionesDeEstado` (el backend
rechaza lo que no vale) y sin esta herramienta un contrato creado desde aquí se quedaba en
BORRADOR para siempre, fuera de las reglas de calendario del motor.

## Lo que hace queda marcado como obra de un agente

Cada petición de este servidor a SICOT —el inicio de sesión incluido, y las lecturas tanto como
las escrituras— lleva la cabecera `X-SICOT-Agente: servidor MCP de SICOT`. La pone `sicotFetch`
en [`src/sicotClient.ts`](./src/sicotClient.ts), no cada herramienta, para que una herramienta
nueva no pueda olvidarla.

En el backend la lee `AgenteQueActuaInterceptor`
([`backend/.../config/AgenteQueActuaInterceptor.java`](../backend/src/main/java/co/sena/sicot/config/AgenteQueActuaInterceptor.java)),
y lo que esa petición registre en la auditoría queda con `origen = AGENTE` y el nombre declarado
en la columna `agente` (migración
[`V26__quien_actuo_fue_un_agente.sql`](../backend/src/main/resources/db/migration/V26__quien_actuo_fue_un_agente.sql)),
en vez de `origen = USUARIO`. El `usuario_id` sigue siendo el de la cuenta con la que entró el
servidor: la cuenta responsable no cambia, pero el expediente distingue lo que hizo la persona
en la pantalla de lo que hizo un agente con sus credenciales. Las rutas de registros
(`/api/registros` y `/api/contratos/{contratoId}/registros`) devuelven los dos campos.

El valor se recorta a 60 caracteres y se le quitan los caracteres de control. **No es un control
de acceso**: un cliente que no manda la cabecera queda registrado como `USUARIO`, igual que
antes. Sirve para que el agente propio del proyecto declare lo que es.

## Configuración

El servidor actúa **como una cuenta real de SICOT** — sus permisos (rol ADMINISTRADOR, GESTION o
SUPERVISOR) determinan qué herramientas funcionan. Conviene darle **una cuenta propia de
GESTION** y no la de una persona: crear y asignar contratos es de GESTION, el ADMINISTRADOR
solo supervisa desde el 06-11-2026, y con una cuenta dedicada la bitácora distingue sin
ambigüedad lo que hizo el agente. Variables de entorno:

| Variable | Descripción |
|---|---|
| `SICOT_API_URL` | URL del backend (por defecto `http://localhost:8080`) |
| `SICOT_EMAIL` | Correo de la cuenta SICOT con la que operará el servidor |
| `SICOT_PASSWORD` | Contraseña de esa cuenta |

```bash
npm install
npm run build
```

Si la cuenta la acaba de crear el Administrador, su contraseña es temporal y el servidor responde 403 a
todo hasta que se cambie: entre una vez a SICOT con ella, elija una propia y póngala en `SICOT_PASSWORD`.

## Probarlo manualmente

```bash
SICOT_EMAIL=gestion@soy.sena.edu.co SICOT_PASSWORD=... node dist/smoke-test.js
```

Arranca el servidor como subproceso, lista las 14 herramientas y llama tres de ellas (usuarios,
contratos, formatos) contra el backend real para confirmar que la autenticación y el transporte
funcionan de punta a punta.

## Conectarlo a Claude Desktop o Claude Code

Agregar en la configuración de servidores MCP (`claude_desktop_config.json` o equivalente):

```json
{
  "mcpServers": {
    "sicot": {
      "command": "node",
      "args": ["<RUTA-AL-REPO>/mcp/dist/index.js"],
      "env": {
        "SICOT_API_URL": "http://localhost:8080",
        "SICOT_EMAIL": "agente.sicot@ejemplo.co",
        "SICOT_PASSWORD": "reemplazar"
      }
    }
  }
}
```

## Agregar una herramienta nueva

Cada herramienta en `src/index.ts` sigue el mismo patrón: `server.registerTool(nombre, { description, inputSchema }, handler)`,
donde el handler llama `sicotFetch` (en `src/sicotClient.ts`) contra una ruta que **ya existe** en
el backend. No agregar una herramienta para un endpoint que no existe todavía.

## Por qué hay un `overrides` de `hono` en `package.json`

`hono` no la pide este paquete: entra como dependencia transitiva de
`@modelcontextprotocol/sdk`, que declara `^4.11.4`. Con ese rango npm resolvía
**4.13.2**, y `npm audit` reportaba tres avisos moderados —escritura fuera del
directorio en `toSSG()`, agotamiento de memoria por anidamiento en `parseBody()`
y lectura de parámetros después del fragmento de la URL, todos corregidos en
4.13.5—. Al no ser una dependencia directa, no hay forma de subirla desde
`dependencies`; `overrides` es el mecanismo previsto para eso.

**Ninguno de los tres avisos era alcanzable aquí**: este servidor usa
`StdioServerTransport` (`src/index.ts`) y nunca levanta un servidor HTTP, así que
el enrutador de Hono no llega a ejecutarse. Se sube igual por dos motivos. Uno,
una dependencia vulnerable en el árbol hace que `npm audit` tenga siempre un
hallazgo, y un informe que nunca sale limpio deja de leerse. Dos, el día que
alguien cambie el transporte a Streamable HTTP —un cambio que no parece tocar
nada de seguridad— las tres rutas pasarían a estar vivas de golpe.

Se fija `>=4.13.5` y no una versión exacta: pone el suelo sin congelar el árbol.
**Retirar esta entrada** cuando el SDK pida por sí mismo una versión ya
corregida; `npm ls hono` dice cuál se está resolviendo de verdad.
