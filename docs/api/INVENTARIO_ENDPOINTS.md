# Inventario completo de endpoints SICOT

**Revisado el 2026-12-31 contra el código: 18 controladores, 68 endpoints.**

> Que la tabla esté completa ya no depende de que alguien se acuerde de contar.
> `InventarioDeEndpointsTest` compara los `@*Mapping` de
> `backend/src/main/java/co/sena/sicot/controller/` con las filas de esta tabla y
> falla cuando se añade una ruta sin documentarla aquí:
>
> ```bash
> cd backend && ./mvnw -o -q test -Dtest=InventarioDeEndpointsTest
> ```
>
> Lo que la prueba **no** puede comprobar es si la columna «Control de acceso
> real» dice la verdad; eso sigue siendo lectura humana. La fuente de verdad
> ejecutable de la forma de cada ruta es Swagger (`/swagger-ui.html`), que se
> genera del código; esta tabla existe para lo que Swagger no muestra: **dónde**
> se comprueba el acceso de cada ruta, que en SICOT unas veces es
> `@PreAuthorize` y otras una llamada a
> `SecurityUtils.verificarAccesoAlContrato` dentro del servicio.

| # | Controlador | Método | Ruta | Rol en `@PreAuthorize` | Control de acceso real | Éxito | Forma de respuesta |
|---|-------------|--------|------|------------------------|------------------------|-------|-------------------|
| 1 | AuthController | POST | /api/auth/login | (público) | público | 200 | `AuthResponse` |
| 61 | CuentaController | PUT | /api/cuenta/contrasena (cuerpo: `contrasenaActual`, `contrasenaNueva`) — desde el 05-11-2026, cualquier rol cambia SU contraseña; cierra sus demás sesiones | (autenticado) | `anyRequest().authenticated()` + la cuenta es siempre la de la sesión (no hay `id` en la ruta); la actual se exige y sus fallos cuentan en `LoginAttemptService` | 200 | `AuthResponse` con token nuevo |
| 63 | CuentaController | POST | /api/cuenta/cerrar-sesion — desde el 20-11-2026, cierra la sesión EN EL SERVIDOR: anota el `jti` del token en `sesiones_cerradas` y el filtro JWT lo rechaza desde la siguiente petición. Solo esa sesión; el teléfono y los demás equipos siguen abiertos. Idempotente. Un token anterior a V25 (sin `jti`) recurre a `revocarSesiones()` y cierra la cuenta entera | (autenticado) | `anyRequest().authenticated()` + se cierra siempre el token con el que llega la petición, no uno indicado por el cliente | **204** | sin cuerpo |
| 2 | UsuarioController | GET | /api/usuarios | ADMINISTRADOR, GESTION (lectura) | @PreAuthorize en clase + método | 200 | `List<UsuarioResponse>` |
| 3 | UsuarioController | GET | /api/usuarios/{id} | ADMINISTRADOR | @PreAuthorize en clase | 200 | `UsuarioResponse` |
| 4 | UsuarioController | POST | /api/usuarios | ADMINISTRADOR | @PreAuthorize en clase | **201** | `UsuarioResponse` |
| 5 | UsuarioController | PUT | /api/usuarios/{id} | ADMINISTRADOR | @PreAuthorize en clase | 200 | `UsuarioResponse` |
| 6 | UsuarioController | PATCH | /api/usuarios/{id}/estado | ADMINISTRADOR | @PreAuthorize en clase | 200 | `UsuarioResponse` |
| 7 | UsuarioController | POST | /api/usuarios/{id}/enviar-credenciales | ADMINISTRADOR | @PreAuthorize en clase | 200 | `EnviarCredencialesResponse` |
| 8 | ContratoController | GET | /api/contratos | (autenticado) | Service: `SecurityUtils.verificarAccesoAlContrato` para filtros | 200 | `List<ContratoResponse>` |
| 9 | ContratoController | GET | /api/contratos/{id} | (autenticado) | Service: `SecurityUtils.verificarAccesoAlContrato` | 200 | `ContratoResponse` |
| 10 | ContratoController | POST | /api/contratos | GESTION, ADMINISTRADOR | @PreAuthorize | **201** | `ContratoResponse` |
| 11 | ContratoController | PUT | /api/contratos/{id} | GESTION, ADMINISTRADOR | @PreAuthorize + Service verifica acceso | 200 | `ContratoResponse` |
| 12 | ContratoController | PATCH | /api/contratos/{id}/supervisor | GESTION, ADMINISTRADOR | @PreAuthorize | 200 | `ContratoResponse` |
| 59 | ContratoController | POST | /api/contratos/{id}/supervisor/invitacion (cuerpo: `nombre`, `email`, `telefono` del supervisor) — pone el supervisor en el contrato por su correo; si ese correo no tiene cuenta, se la crea **siempre con rol SUPERVISOR** y le envía por correo el usuario y una clave generada. Un correo que ya es de supervisor conserva su clave; uno de otro rol o inactivo → 400 | GESTION, ADMINISTRADOR | @PreAuthorize; el rol del creado lo fija el servicio, no quien llama | 200 | `InvitacionDeSupervisorResponse`: `contrato`, `cuentaCreada`, `credencialesEnviadas`, `claveParaEntregar` (solo si se creó la cuenta y el correo NO salió) y `detalle` |
| 13 | ContratoController | PATCH | /api/contratos/{id}/estado | GESTION, ADMINISTRADOR | @PreAuthorize | 200 | `ContratoResponse` |
| 14 | ContratoController | GET | /api/contratos/{id}/cronograma | (autenticado) | Service: `verificarAccesoAlContrato` | 200 | `CronogramaResponse` |
| 48 | ContratoController | GET | /api/contratos/{id}/secop | (autenticado) | Service: `ContratoService.buscar` → `verificarAccesoAlContrato` (igual que el cronograma) | 200 (también si datos.gov.co no responde: `disponible=false` y el motivo) | `VerificacionSecopResponse` |
| 49 | ContratoController | GET | /api/contratos/{id}/solicitud-pedido | (autenticado) | Service: `ContratoService.buscar` → `verificarAccesoAlContrato` (igual que el cronograma) | 200 (lista vacía si el supervisor aún no la cargó) | `SolicitudDePedidoResponse` |
| 50 | ContratoController | PUT | /api/contratos/{id}/solicitud-pedido | (autenticado) | Service: `ContratoService.buscar` → `verificarAccesoAlContrato` (igual que el cronograma) | 200 · 400 (ítem repetido o inválido) | `SolicitudDePedidoResponse` |
| 51 | ContratoController | GET | /api/contratos/{id}/solicitud-pedido/archivo | (autenticado) | Service: `ContratoService.buscar` → `verificarAccesoAlContrato` (igual que el cronograma) | 200 (XLSX) · 400 (solicitud vacía) | binario |
| 53 | ArranqueDelContratoController | GET | /api/contratos/{id}/entregas-acordadas | (autenticado) | Service: `ContratoService.buscar` → `verificarAccesoAlContrato` (igual que la solicitud de pedido) | 200 (lista vacía si no hay acuerdo; trae el plazo del contrato) | `AcuerdoDeEntregasResponse` |
| 54 | ArranqueDelContratoController | PUT | /api/contratos/{id}/entregas-acordadas | (autenticado) | Service: `ContratoService.buscar` → `verificarAccesoAlContrato` | 200 · 400 (fecha fuera del plazo del contrato, entrega sin descripción) | `AcuerdoDeEntregasResponse` |
| 55 | ArranqueDelContratoController | GET | /api/contratos/{id}/contactos-sst-ambiental | (autenticado) | Service: `ContratoService.buscar` → `verificarAccesoAlContrato` | 200 (lista vacía si no se registraron) | `ContactosDelContratoResponse` |
| 56 | ArranqueDelContratoController | PUT | /api/contratos/{id}/contactos-sst-ambiental | (autenticado) | Service: `ContratoService.buscar` → `verificarAccesoAlContrato` | 200 · 400 (correo inválido o sin rol) | `ContactosDelContratoResponse` |
| 57 | ArranqueDelContratoController | POST | /api/contratos/{id}/contactos-sst-ambiental/lectura (multipart `archivo`: el estudio previo en PDF o Word; no se guarda) | (autenticado) | Service: `ContratoService.buscar` → `verificarAccesoAlContrato`; el archivo pasa por `ArchivoValidator` (tipo real, que abra, 20 MB) | 200 (también sin correos o escaneado: `aviso` dice por qué) · 400 (otro tipo de archivo) | `LecturaDeContactosResponse` |
| 58 | ArranqueDelContratoController | POST | /api/contratos/{id}/contacto-contratista/desde-secop | (autenticado) | Service: `ContratoService.buscar` → `verificarAccesoAlContrato`. Escribe en el contrato, pero solo llena teléfono y correo **vacíos** con el registro de proveedores del SECOP II; deja constancia `CONTACTO_CONTRATISTA_COMPLETADO` | 200 · 400 (sin NIT, NIT no registrado, sin teléfono publicado, sin conexión) | `ContratoResponse` |
| 15 | EtapaController | GET | /api/contratos/{contratoId}/etapas | (ninguno) | **Service: `verificarAccesoAlContrato`** | 200 | `List<EtapaResponse>` |
| 16 | EtapaController | GET | /api/contratos/{contratoId}/etapas/{etapaId} | (ninguno) | **Service: `verificarAccesoAlContrato`** | 200 | `EtapaResponse` |
| 17 | SubetapaController | GET | /api/etapas/{etapaId}/subetapas | (ninguno) | **Service: `verificarAccesoAlContrato` vía etapa** | 200 | `List<SubetapaResponse>` |
| 18 | SubetapaController | PATCH | /api/subetapas/{id}/estado | SUPERVISOR, GESTION, ADMINISTRADOR | @PreAuthorize + Service verifica acceso | 200 | `SubetapaResponse` |
| 19 | DocumentoController | GET | /api/contratos/{contratoId}/documentos | (autenticado) | Service: `verificarAccesoAlContrato` | 200 | `List<DocumentoResponse>` |
| 20 | DocumentoController | POST | /api/contratos/{contratoId}/documentos | SUPERVISOR, GESTION, ADMINISTRADOR | @PreAuthorize + regla de ruta + Service verifica acceso (el SUPERVISOR, solo en su contrato) | **201** | `DocumentoResponse` |
| 21 | DocumentoController | GET | /api/contratos/{contratoId}/documentos/{id}/archivo | (autenticado) | Service: `verificarAccesoAlContrato` | 200 | `byte[]` (archivo) |
| 22 | DocumentoController | GET | /api/contratos/{contratoId}/documentos/{id}/verificacion | (autenticado) | Service: `verificarAccesoAlContrato` | 200 | `VerificacionIntegridadResponse` |
| 23 | DocumentoController | POST | /api/contratos/{contratoId}/documentos/generar (cuerpo: `tipo`, `notas`, `datos` por clave, `redactarConIa` y, desde el 30-09-2026, `tablas`: filas de obligaciones, amparos u órdenes de pago; en el Informe Final, órdenes que se leen como cifras y no suman el total pagado → 400; desde el 2026-12-31, `[[foto:id]]` en la columna de evidencia incrusta una foto del contrato y el Informe de Supervisión se cuenta por `informeNumero`) | SUPERVISOR, ADMINISTRADOR | @PreAuthorize + Service verifica supervisor del contrato | 200 | `DocumentoGeneradoResponse` (los campos de `DocumentoResponse` más `observaciones`, `observacionesRedactadasConIa`, `motivoNotasTalCual` y `huellaDelBorrador`) |
| 67 | DocumentoController | POST | /api/contratos/{contratoId}/documentos/borrador-word (desde el 2026-12-31; mismo cuerpo que `/generar`, con las observaciones ya revisadas en `notas`; no guarda nada ni llama a la IA) | SUPERVISOR, ADMINISTRADOR | Regla de ruta + @PreAuthorize + Service: `ContratoService.buscar` → `verificarAccesoAlContrato` | 200 (DOCX) · 400 (datos inválidos, foto que no es del contrato, GIL-F-010) · 429 (demasiados archivos a la vez) | binario |
| 68 | DocumentoController | GET | /api/contratos/{contratoId}/documentos/datos-recordados (desde el 2026-12-31) | (autenticado) | Service: `ContratoService.buscar` → `verificarAccesoAlContrato` | 200 (vacío si no hay; sin cédulas, cuentas ni correos, que no se guardan) | `DatosDeDocumentosResponse` |
| 24 | DocumentoController | POST | /api/contratos/{contratoId}/documentos/{id}/firmar (`?huellaRevisada=` obligatorio para lo generado por SICOT: solo firma si el borrador sigue siendo el revisado; opcional en lo cargado) | SUPERVISOR | @PreAuthorize + Service verifica que sea el supervisor asignado del contrato, también en lo cargado | 200 | `DocumentoResponse` |
| 65 | DocumentoController | PATCH | /api/contratos/{contratoId}/documentos/{id}/subetapa (desde el 31-12-2026; cuerpo: `subetapaId`). Asocia a un sub-paso un documento que ya estaba cargado —el acta que cargó Gestión— para que cuente al cerrarlo. Rechaza lo generado por SICOT y lo que ya es de otro sub-paso; repetirla no cambia nada. Deja constancia `DOCUMENTO_ASOCIADO` | SUPERVISOR | @PreAuthorize + regla de ruta + Service verifica que sea el supervisor asignado y que el sub-paso sea del mismo contrato | 200 · 400 · 404 | `DocumentoResponse` |
| 25 | CopilotoController | POST | /api/contratos/{contratoId}/copiloto/chat (cuerpo: `pregunta`, `historial` y, desde el 2026-10-02, `idSolicitud` opcional —el reintento con el mismo id recibe la respuesta del primer intento en vez de otra inferencia— y `revisarPaso` opcional 1..6 —revisión consultiva antes de cerrar el paso, con las instrucciones armadas en el servidor—) | SUPERVISOR, ADMINISTRADOR | @PreAuthorize + Service verifica supervisor del contrato | 200 | `ChatResponse`: `respuesta`, `fuente` (`SISTEMA` si la armó SICOT sin modelo, `MODELO` si la escribió Ollama) y `accion` (pantalla que el supervisor puede abrir con un botón, o `null`; ninguna firma, marca ni genera) |
| 49 | CopilotoController | POST | /api/contratos/{contratoId}/copiloto/chat/en-vivo (desde el 2026-10-18; mismo cuerpo que `/chat`) | SUPERVISOR, ADMINISTRADOR | @PreAuthorize + `CopilotoChatService.exigirAcceso` **antes de abrir la respuesta**: un contrato ajeno da 404 con su código, no un error dentro de un 200 | 200 | NDJSON: eventos `inicio`, `espera` (cada 10 s), `texto` (`t`), y `fin` (con la `ChatResponse` completa) o `error` (`status`, `mensaje`) |
| 26 | CopilotoController | POST | /api/contratos/{contratoId}/copiloto/precalentar (desde el 2026-10-20 el panel lo repite cada 10 min y al volver a la pestaña; con el contexto aún en caché solo renueva la carga del modelo, sin inferencia) | SUPERVISOR, ADMINISTRADOR | @PreAuthorize + Service verifica supervisor del contrato **antes de encolar** (desde el 2026-10-02; antes respondía 202 a cualquier id) | **202** | vacío |
| 27 | IAController | POST | /api/ia/extraer-contrato (desde el 31-12-2026 dice qué es cada archivo en `documentos`, y las diferencias con el SECOP II en `diferenciasConSecop`; un archivo ilegible ya no es 400, viene con `leido: false` y su `motivo`) | GESTION, ADMINISTRADOR | @PreAuthorize | 200 | `ExtraccionContratoResponse` |
| 66 | IAController | GET | /api/ia/datos-secop?numero= (desde el 31-12-2026: los datos que publica el SECOP II con solo el número; no crea ni cambia nada) | GESTION, ADMINISTRADOR | @PreAuthorize + regla de ruta. No toca ningún contrato de SICOT: son datos públicos | 200 · 400 | `ExtraccionContratoResponse` |
| 28 | FormatoDocumentalController | GET | /api/formatos | (autenticado) | @PreAuthorize en clase (ADMIN para POST/DELETE) | 200 | `List<FormatoDocumentalResponse>` |
| 29 | FormatoDocumentalController | POST | /api/formatos | ADMINISTRADOR | @PreAuthorize en método | 200 | `FormatoDocumentalResponse` |
| 30 | FormatoDocumentalController | GET | /api/formatos/{id}/archivo | (autenticado) | @PreAuthorize en clase | 200 | `byte[]` (archivo) |
| 31 | FormatoDocumentalController | DELETE | /api/formatos/{id} | ADMINISTRADOR | @PreAuthorize en método | **204** | `void` |
| 32 | FirmaElectronicaController | GET | /api/firmas | ADMINISTRADOR | @PreAuthorize en clase | 200 | `List<FirmaResponse>` |
| 33 | FirmaElectronicaController | GET | /api/firmas/mia | (autenticado) | @PreAuthorize("isAuthenticated()") | 200 | `MiFirmaResponse` |
| 34 | FirmaElectronicaController | POST | /api/firmas | ADMINISTRADOR | @PreAuthorize en clase | **201** | `FirmaResponse` |
| 35 | FirmaElectronicaController | PATCH | /api/firmas/{id}/estado | ADMINISTRADOR | @PreAuthorize en clase | 200 | `FirmaResponse` |
| 36 | AlertaController | GET | /api/contratos/{contratoId}/alertas | (autenticado) | **Service: `verificarAccesoAlContrato`** | 200 | `List<AlertaResponse>` |
| 37 | AlertaController | GET | /api/alertas | GESTION, ADMINISTRADOR | @PreAuthorize | 200 | `List<AlertaResponse>` |
| 38 | AlertaController | PATCH | /api/alertas/{id}/leida | SUPERVISOR, GESTION, ADMINISTRADOR | @PreAuthorize | 200 | `AlertaResponse` |
| 39 | RegistroController | GET | /api/contratos/{contratoId}/registros | (autenticado) | **Service: `verificarAccesoAlContrato`** | 200 | `List<RegistroResponse>` |
| 40 | RegistroController | GET | /api/registros | ADMINISTRADOR | @PreAuthorize | 200 | `List<RegistroResponse>` |
| 60 | RegistroController | GET | /api/contratos/{contratoId}/novedades | (autenticado) | **Service: `verificarAccesoAlContrato`** | 200 | `NovedadesResponse`: `ultimoId` —la marca con la que volver a preguntar— y `novedades`. El sondeo de ADR-016; el contrato ajeno responde 404 como el resto |
| 41 | ListaChequeoController | GET | /api/listas-chequeo | (autenticado) | (ninguno — catálogo de solo lectura) | 200 | `List<ListaChequeoResumen>` |
| 42 | ListaChequeoController | GET | /api/listas-chequeo/{codigo} | (autenticado) | (ninguno — catálogo de solo lectura) | 200 | `ListaChequeoDetalle` |
| 43 | AutomatizacionController | GET | /api/automatizaciones/estado | ADMINISTRADOR | @PreAuthorize + SecurityConfig | 200 | `EstadoDelMotorResponse` |
| 44 | AutomatizacionController | GET | /api/automatizaciones/tareas | ADMINISTRADOR | @PreAuthorize + SecurityConfig | 200 | `List<TareaAutomatizadaResponse>` |
| 45 | AutomatizacionController | POST | /api/automatizaciones/evaluar | ADMINISTRADOR | @PreAuthorize + SecurityConfig | 200 | `{"tareasEncoladas": n}` |
| 46 | IAController | GET | /api/ia/plantillas | (autenticado) | (ninguno — catálogo de solo lectura) | 200 | `List<PlantillaDocumentoResponse>`: los `campos` y las `tablas` (con sus columnas y si son del contrato) que pide cada formato |
| 47 | SeguimientoController | GET | /api/seguimiento/supervisores | ADMINISTRADOR | @PreAuthorize en método | 200 | `SeguimientoResponse`: `supervisores`, `contratosSinSupervisor`, `resumen` (las cifras ya contadas y la frase con la fecha de corte) y `ordenDeAtencion`. Reúne contratos de todos los supervisores, así que no hay control por contrato que aplicar: el rol es el control |
| 64 | SeguimientoController | GET | /api/seguimiento/supervisores/informe | ADMINISTRADOR | @PreAuthorize en método | 200 | El mismo avance en PDF (`application/pdf`), con las cifras y el orden de la fila 47. Es un reporte interno y lo dice en cada hoja: no lleva código de formato |
| 62 | SaludController | GET | /api/salud | (autenticado) | `anyRequest().authenticated()`: no lleva regla propia en SecurityConfig. No hace falta más rol porque lo que devuelve no es información del sistema sino el aviso ya redactado para quien lo está usando — ni el error, ni la URL interna de Ollama, ni cuántas veces falló; eso va al informe del técnico | 200 | `List<AvisoDeServicioResponse>`: `servicio`, `mensaje` y `minutos` de cada servicio caído que afecta al usuario. **Lista vacía cuando todo funciona**, que es el caso normal |

---

## Dónde se comprueba el acceso, caso por caso

Esta sección se escribió en septiembre de 2026 para preparar las pruebas de
acceso a recursos ajenos (IDOR) y se mantiene porque sigue siendo el resumen más
útil de las asimetrías del control de acceso. Las referencias a números de línea
son del momento en que se escribió: tómelas como pista, no como dirección.

1. **Controladores SIN `@PreAuthorize`** (protegidos en service):
   - `EtapaController` — líneas 15-37: 2 endpoints, acceso verificado en `EtapaService.listarPorContrato`/`obtenerEtapaDeContrato`
   - `ListaChequeoController` — líneas 18-42: 2 endpoints, catálogo de solo lectura, sin control por contrato
   - `RegistroController` — `listarPorContrato` y `novedades` protegidos en service, `listarTodas` tiene `@PreAuthorize`. El sondeo tiene que pasar por la misma puerta que el expediente: un «sí, algo cambió» sobre un contrato ajeno ya es filtrar actividad, aunque no enseñe ni una línea (ADR-016)
   - `ArranqueDelContratoController` (22-10-2026) — 6 endpoints, todos protegidos en service con `ContratoService.buscar`. Uno escribe en el contrato siendo SUPERVISOR (`contacto-contratista/desde-secop`), y a propósito: solo llena lo vacío desde una fuente oficial, nunca pisa lo que registró Gestión

2. **AlertaController asimétrico**:
   - `listarPorContrato` (línea 25): **sin `@PreAuthorize`**, protegido en service
   - `listarTodas` (línea 31): **con `@PreAuthorize("hasAnyRole('GESTION', 'ADMINISTRADOR')`)**

3. **SubetapaController** — `@RequestMapping("/api")` con rutas sueltas:
   - `GET /api/etapas/{etapaId}/subetapas`
   - `PATCH /api/subetapas/{id}/estado`

4. **Códigos de éxito inconsistentes**:
   - **201 Created**: `UsuarioController.crear`, `ContratoController.crear`, `FirmaElectronicaController.crear` ✓
   - **200 OK** (deberían ser 201): `DocumentoController.subir`, `FormatoDocumentalController.subir`, `DocumentoController.generar`, `DocumentoController.firmar`, `CopilotoController.chat`, `IAController.extraerContrato`, `UsuarioController.enviarCredenciales`
   - **204 No Content**: `FormatoDocumentalController.eliminar` ✓

5. **Formas de respuesta**:
   - Listas: `List<T>` directo (todas)
   - Entidad única: `T` directo (todas)
   - Void: solo `FormatoDocumentalController.eliminar` → 204
   - Archivos: `byte[]` con headers `Content-Disposition`

6. **Errores**: Todos via `GlobalExceptionHandler` → `ErrorResponse {timestamp, status, error, message, path, fieldErrors}`. Códigos: 400, 401, 403, 404, 405, 409, 415, 500, 503.