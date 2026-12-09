# SICOT Backend

Backend del **Sistema Inteligente para la Gestión y Acompañamiento de Contratos** (SENA — Centro Tecnológico del Mobiliario).

Spring Boot 4 · Java 25 · PostgreSQL · JWT · Flyway · Swagger/OpenAPI. Las
versiones exactas están en [`pom.xml`](./pom.xml), que es donde no pueden
quedarse viejas.

> **Estado en la 1.0.0:** monolito modular con autenticación JWT, CRUD de usuarios/contratos, flujo de etapas GCCON-P-010, alertas, documentos, auditoría, **Copiloto IA real (Ollama)** — extracción de datos de contrato, chat conversacional con memoria, redacción de documentos formales —, firma electrónica (referencia interna), entrega de credenciales por correo y consulta de los datos abiertos del SECOP II para contrastar la ficha del contrato. Quedan para una versión futura la descarga de los documentos del SECOP (las capturas del expediente) y el OCR de documentos escaneados.

---

## 1. Requisitos

| Herramienta | Versión |
|---|---|
| JDK | 25+ (el proyecto compila con `--release 25`) |
| Maven | 3.9+ |
| PostgreSQL | 14+ (probado con 18) |

## 2. Base de datos

El modelo de datos completo —tabla por tabla, con sus invariantes y dónde se
imponen— está en
[`docs/operacion/MODELO_DE_DATOS.md`](../docs/operacion/MODELO_DE_DATOS.md).

En una base nueva, Flyway aplica 19 migraciones: `V1` y de `V9` a `V26`, en
[`src/main/resources/db/migration`](./src/main/resources/db/migration). Qué hace
cada una y qué tabla toca está en
[`docs/operacion/MODELO_DE_DATOS.md`](../docs/operacion/MODELO_DE_DATOS.md); este
archivo no repite la lista para que no se quede atrás.

La numeración salta de `V1` a `V9` a propósito: las migraciones `V1`–`V8`
originales se consolidaron en la nueva `V1`, y `V9` se conservó porque ya se
había aplicado en bases existentes. **No hay migraciones perdidas.**

No se insertan datos transaccionales de ejemplo ni se ejecutan migraciones
destructivas. Las cuentas demo solo se crean con el perfil `dev` mediante
`DataInitializer`.

Para recrear una base local Docker desde cero, detenga el stack y elimine solo
su volumen local (`docker compose down -v`). Nunca ejecute ese comando sobre
una base productiva.

```sql
-- (con el usuario superusuario de PostgreSQL)
CREATE USER sicot WITH PASSWORD 'sicot_dev_password';
CREATE DATABASE sicot OWNER sicot;
```

El esquema se crea automáticamente con **Flyway** al primer arranque. La línea
base contiene estructura, constraints e índices, pero no inserta ni elimina
datos transaccionales demo.

Los **usuarios** se crean al arrancar (solo si la tabla está vacía) por `DataInitializer` con contraseñas codificadas en BCrypt:

| Email | Rol | Contraseña (solo desarrollo) |
|---|---|---|
| `administrador@soy.sena.edu.co` | ADMINISTRADOR | `Admin123*` |
| `gestion@soy.sena.edu.co` | GESTION | `Gestion123*` |
| `supervisor@soy.sena.edu.co` | SUPERVISOR | `Supervisor123*` |

> ⚠️ **Estas contraseñas son públicas** (están en este archivo, en un repositorio
> compartido) y por eso estas cuentas **solo existen bajo el perfil `dev`**.
> `DataInitializer` no las crea con ningún otro perfil, `docker-compose.prod.yml`
> fija `SPRING_PROFILES_ACTIVE=prod` de forma literal, y desde ADR-011 el perfil
> por defecto de la aplicación es `prod`: un arranque que olvide declarar el
> perfil no cae en `dev`, se detiene. Si alguna vez ve estas cuentas en un
> despliegue real, ese despliegue está corriendo con el perfil equivocado.

## 3. Configuración (variables de entorno)

Copie `.env.example` a un `.env` (o exporte las variables) — los valores por defecto en `application.properties` solo funcionan en desarrollo:

| Variable | Descripción |
|---|---|
| `SPRING_PROFILES_ACTIVE` | **`prod` por defecto** (arranque *fail closed*, ver ADR-011). Sin declararlo, el backend exige `JWT_SECRET` real y se niega a arrancar sin él. `dev` —el único perfil que siembra los usuarios de prueba de la tabla de abajo— se activa solo en los caminos de desarrollo: `./mvnw spring-boot:run` y `docker compose up` con el archivo base |
| `DB_URL` | URL JDBC (por defecto `jdbc:postgresql://localhost:5432/sicot`) |
| `DB_USERNAME` / `DB_PASSWORD` | Credenciales de la base |
| `JWT_SECRET` | Clave HMAC-SHA256 ≥ 32 bytes **en Base64** (`openssl rand -base64 48`) |
| `JWT_EXPIRATION_MS` | Vigencia del token en ms (por defecto 8 h) |
| `CORS_ALLOWED_ORIGINS` | Orígenes permitidos separados por coma |
| `MAIL_HOST` / `MAIL_PORT` / `MAIL_USERNAME` / `MAIL_PASSWORD` / `MAIL_FROM` | Entrega real de credenciales por correo — sin esto, el envío falla honestamente en vez de fingir éxito |
| `OLLAMA_URL` | URL del servidor Ollama (por defecto `http://localhost:11434` — debe correr en la misma máquina que este backend) |
| `OLLAMA_MODEL` | Modelo a usar — ver "Elegir el modelo de Ollama" abajo |
| `OLLAMA_TIMEOUT_SECONDS` | Tiempo máximo de espera por una respuesta de la IA (por defecto 240 = 4 min). Por el túnel de Cloudflare una petición sin respuesta se corta a los 100 s: lo que pasa por ahí tiene su propio tope o llega en vivo |
| `PORT` | Puerto HTTP (por defecto 8080) |

### Elegir el modelo de Ollama

SICOT nunca llama a un servicio de IA pago — todo corre en un Ollama local, en la misma
máquina que este backend, es decir, en el servidor. Las aplicaciones de escritorio y de
teléfono no llevan modelo: le preguntan al servidor.

El modelo es **`qwen2.5:7b`**, y el porqué —y las mediciones contra las alternativas— está en
[ADR-006](../docs/decisiones/ADR-006-modelo-de-ia.md). Corre en CPU; las preguntas del proceso
que el Copiloto contesta sin pasar por el modelo no dependen de él.

Si algún día se cambia, es `ollama pull <modelo>` en el servidor y ajustar `OLLAMA_MODEL` en
su `.env`, sin cambiar código; pero un cambio de modelo es una decisión que se registra
reabriendo ADR-006, no un ajuste de configuración.

## 4. Ejecutar

```bash
./mvnw spring-boot:run
```

`spring-boot:run` activa el perfil `dev` desde la configuración del plugin en el
`pom.xml`; no hace falta declarar nada.

El JAR empaquetado **no**. Es deliberado (ADR-011): el perfil por defecto de la
aplicación es `prod`, así que un `java -jar` sin configurar se detiene con un
mensaje que dice qué falta, en vez de levantarse con el secreto de firma
publicado en este repositorio y las cuentas demo sembradas. Para ejecutarlo a
mano en desarrollo hay que decirlo:

```bash
./mvnw clean package
SPRING_PROFILES_ACTIVE=dev java -jar target/sicot-backend-1.0.0.jar
```

- API: <http://localhost:8080/api>
- Swagger UI: <http://localhost:8080/swagger-ui.html>
- Actuator: <http://localhost:8080/actuator/health>

### Problemas frecuentes al arrancar

| Síntoma | Causa | Solución |
|---|---|---|
| `Fatal error compiling: error: release version 25 not supported` | La máquina tiene un JDK anterior (p. ej. 21). El proyecto compila con `--release 25` | Instalar JDK 25 (`winget install EclipseAdoptium.Temurin.25.JDK`) y apuntar `JAVA_HOME` ahí. El build vía Docker no se ve afectado: usa su propia imagen JDK 25 |
| `Found more than one migration with version 1` | `target/classes` conserva una migración Flyway vieja que ya se eliminó del código fuente (Maven no borra artefactos huérfanos al renombrar un archivo) | `./mvnw clean` antes de volver a arrancar. **Correr `./mvnw clean` siempre después de un pull que consolide o renombre migraciones** |
| `Migration checksum mismatch` / `Detected applied migration not resolved locally` | La base local trae un historial de Flyway anterior a la consolidación de migraciones | No editar `flyway_schema_history` a mano; sobre una base local desechable, lo más simple es recrearla (`docker compose down -v`) |
| `IaNoDisponibleException` al usar el Copiloto | Ollama no está corriendo | `ollama serve` en la misma máquina que el backend, y verificar `OLLAMA_URL` |

## 5. Autenticación

1. `POST /api/auth/login` con `{"email": "...", "password": "..."}` → devuelve el `token`.
2. Enviar el token en cada petición: `Authorization: Bearer <token>`.

## 6. Endpoints

La API tiene **63 endpoints en 18 controladores**. La lista completa —ruta, método,
rol y, sobre todo, **dónde** se comprueba el acceso de cada una— está en
[`docs/api/INVENTARIO_ENDPOINTS.md`](../docs/api/INVENTARIO_ENDPOINTS.md), y
`InventarioDeEndpointsTest` falla si se añade una ruta sin documentarla allí. La
forma exacta de cada petición y respuesta la da Swagger (`/swagger-ui.html`). Aquí
solo el mapa:

| Controlador | Rutas | Para qué |
|---|---|---|
| `AuthController` | 1 | Iniciar sesión (`POST /api/auth/login`, la única pública) |
| `CuentaController` | 2 | Cambiar la contraseña propia y cerrar la sesión en el servidor |
| `UsuarioController` | 6 | Cuentas de usuario y envío de credenciales (ADMINISTRADOR) |
| `FirmaElectronicaController` | 4 | Firmas electrónicas de las cuentas |
| `ContratoController` | 12 | Contratos: alta, edición, asignar o invitar al supervisor, estado, cronograma, verificación contra los datos abiertos del SECOP y solicitud de pedido |
| `ArranqueDelContratoController` | 6 | Paso 2: entregas acordadas, contactos de SST y ambiental, y contacto del contratista desde el SECOP |
| `EtapaController` · `SubetapaController` | 2 · 2 | Las 6 etapas y 21 sub-pasos de GCCON-P-010 y su avance |
| `DocumentoController` | 6 | Cargar, generar, firmar y descargar documentos, y verificar su integridad |
| `CopilotoController` · `IAController` | 3 · 2 | Copiloto (respuesta completa, en vivo y precalentado) y extracción de datos de un PDF |
| `AlertaController` | 3 | Alertas y marcarlas como leídas |
| `RegistroController` | 3 | Auditoría (registros) y novedades del contrato, con las que dos equipos se ven (ADR-016) |
| `FormatoDocumentalController` | 4 | Catálogo de formatos (sin pantalla desde el 06-11-2026) |
| `ListaChequeoController` | 2 | Listas de chequeo oficiales, de solo lectura |
| `AutomatizacionController` | 3 | Estado y operación del motor de automatizaciones (§9) |
| `SeguimientoController` | 1 | Avance de los supervisores, para el Administrador |
| `SaludController` | 1 | Qué servicios del sistema están caídos, para el aviso en pantalla |

El acceso no siempre se decide por rol: la carga de documentos
(`POST /api/contratos/{contratoId}/documentos`) admite SUPERVISOR, GESTION y
ADMINISTRADOR, y el servicio limita al SUPERVISOR a su propio contrato. Por eso la
fuente es el inventario y no esta tabla.

**Reglas de negocio destacadas:**
- Al cambiar el estado de una subetapa se recalcula automáticamente el porcentaje y estado de su etapa (todas COMPLETADA → etapa COMPLETADA 100%).
- Solo usuarios con rol SUPERVISOR pueden ser asignados como supervisores.
- Número de contrato y email de usuario son únicos.
- Toda operación de trámite queda registrada en la tabla `registros` (auditoría).
- El catálogo de listas de chequeo es de solo lectura y se sirve desde
  `src/main/resources/listas-chequeo/`: es el texto de un formato institucional, no un dato
  transaccional. Ver [docs/producto/LISTAS_DE_CHEQUEO.md](../docs/producto/LISTAS_DE_CHEQUEO.md).

## 7. Estructura del proyecto

```
co.sena.sicot
├── automatizacion/ → motor de automatizaciones (ADR-008): reglas, cola persistente,
│                  ejecutor con reintentos. Determinista de punta a punta. Ver §9.
├── config/      → OpenAPI, DataInitializer (usuarios de desarrollo)
├── controller/  → REST + Swagger
├── dto/         → request/response (validación con Bean Validation)
├── entity/      → JPA + enums (Rol, EstadoContrato, EstadoEtapa, …)
├── exception/   → errores y manejador global (@RestControllerAdvice)
├── ia/          → Copiloto IA: OllamaClient (único punto de salida hacia Ollama),
│                  ExtraccionContratoService, GeneracionDocumentoService,
│                  CopilotoChatService, PlantillaDocumentoIA, PdfTextExtractor,
│                  DocxTextExtractor, PdfInstitucional (los PDF con formato del Centro)
├── mapper/      → entidad ↔ DTO
├── repository/  → Spring Data JPA
├── salud/       → vigilancia de los servicios (IA, correo, respaldo, almacenamiento),
│                  reparación automática de la IA e informe para el técnico
├── security/    → JWT, filtro, CORS, BCrypt, autorización por rol y por contrato
└── service/     → lógica de negocio (incluye GcconP010Plantilla: las 6 etapas/21 subetapas,
                   y ListaChequeoService: catálogo de listas de chequeo oficiales)

src/main/resources/listas-chequeo/  → las 8 listas de chequeo oficiales en JSON
tools/extraer_listas_chequeo.py     → regenera ese catálogo desde los .xlsx de CompromISO
```

## 8. Pruebas

```bash
./mvnw test
```

El grueso de la suite usa **H2 en memoria** (perfil `test`) por velocidad. Ese
montaje, sin embargo, es incapaz de detectar que una migración y una entidad
dejaron de coincidir: Hibernate genera el esquema a partir de las propias
entidades, así que siempre concuerda consigo mismo. Dos pruebas cubren ese hueco:

| Prueba | Necesita base | Qué detecta |
|---|---|---|
| `RestriccionesDeEnumEnMigracionesTest` | No | Un enum de Java cuyos valores ya no coinciden con su `CHECK` en las migraciones |
| `EsquemaPostgreSqlIntegrationTest` | Sí, PostgreSQL | Que Flyway construya el esquema y Hibernate lo valide; restricciones e índices ausentes; que `V10` sepa reparar una base desfasada |

La segunda **se salta sola** si no hay base, así que `./mvnw verify` sigue en verde
en cualquier máquina. En CI el servicio de PostgreSQL siempre está, así que allí
siempre corre. Para ejecutarla a mano, con la base del proyecto arriba:

```bash
SICOT_IT_DB_URL=jdbc:postgresql://localhost:5432/sicot SICOT_IT_DB_USERNAME=sicot SICOT_IT_DB_PASSWORD=sicot_dev_password ./mvnw test -Dtest=EsquemaPostgreSqlIntegrationTest
```

No toca los datos de la base de desarrollo: trabaja sobre un esquema desechable
(`sicot_verificacion_esquema`) que borra y recrea en cada corrida; el esquema
`public` queda intacto.

## 9. Motor de automatizaciones

Genera alertas y avisos sin que nadie los dispare a mano. Vive **dentro** del
backend, no en n8n ni en un proceso aparte — el porqué está en
[ADR-008](../docs/decisiones/ADR-008-motor-de-automatizaciones.md).

### Cómo está armado

```
Algo pasa en SICOT                    El calendario avanza
  (RegistroService.registrar)           (@Scheduled 06:00)
         │                                      │
         ▼                                      ▼
   ReglaDeEvento                        ReglaDeCalendario
         │                                      │
         └──────────────┬───────────────────────┘
                        ▼
              TareaSolicitada  (la regla DECIDE, no hace)
                        │
                        ▼
           tareas_automatizadas  (cola persistente, clave UNIQUE)
                        │
                        ▼  EjecutorDeTareas — sondeo cada minuto,
                        │   pool propio, reintentos exponenciales
         ┌──────────────┼──────────────┐
         ▼              ▼              ▼
   CrearAlerta    EnviarCorreo   RedaccionDeResumen
         │              │              │
    AlertaService  EmailService    plantillas
                                 (sin OllamaClient)
```

**Las cuatro reglas invariantes** (ADR-008): ninguna regla escribe a la base
directamente; la regla decide y la acción solo redacta, con plantillas y nunca
con el modelo (ver la nota de abajo); una regla es una clase con su prueba; toda
tarea es idempotente por clave.

### Las reglas que hay hoy

| Código | Tipo | Qué detecta |
|---|---|---|
| `vencimiento-proximo` | calendario | Quedan 30, 15 o 7 días de plazo |
| `contrato-vencido` | calendario | Pasó la fecha de fin y sigue ACTIVO |
| `cronograma-atrasado` | calendario | Brecha ≥ 30 puntos entre plazo consumido y avance |
| `supervisor-asignado` | evento | Alerta + correo al supervisor recién asignado |
| `integridad-comprometida` | evento | Documento firmado cuyo contenido ya no coincide con su huella |
| `entrega-acordada` | calendario | Una entrega acordada con el contratista (paso 2.4) llega en 3 días o menos, o es hoy |
| `resumen-semanal` | calendario | Resumen del periodo, compuesto con los datos registrados |

> **El motor no usa el modelo de IA.** La regla `resumen-semanal` se llamó
> `resumen-semanal-ia` y su texto lo escribía Ollama; nacía apagada por eso. Se
> midió el 10 de septiembre de 2026 y ninguno de los tres tamaños de modelo
> probados sostenía los hechos sin alterarlos — las cifras están en la sección
> «Revisión» de [ADR-008](../docs/decisiones/ADR-008-motor-de-automatizaciones.md).
> Ahora el resumen se compone con plantillas, y el motor completo funciona en un
> servidor sin Ollama instalado. El modelo local sigue en SICOT para el chat del
> copiloto y la extracción de datos de un PDF (§ correspondiente), donde su
> trabajo no es repetir cifras.

### Operarlo

```bash
curl -s localhost:8080/api/automatizaciones/estado  -H "Authorization: Bearer $TOKEN_ADMIN"
curl -s localhost:8080/api/automatizaciones/tareas?estado=FALLIDA -H "Authorization: Bearer $TOKEN_ADMIN"
curl -s -X POST localhost:8080/api/automatizaciones/evaluar -H "Authorization: Bearer $TOKEN_ADMIN"
```

Las tres rutas exigen rol **ADMINISTRADOR**. `POST /evaluar` es idempotente:
fuerza una pasada del calendario sin esperar a las 06:00, útil para comprobar una
regla recién desplegada.

Métricas en `/actuator/prometheus`: `sicot_automatizacion_tareas_encoladas`,
`_completadas`, `_descartadas`, `_fallidas`, `sicot_automatizacion_reglas_fallos`.

### Añadir una regla

1. Crear la clase en `automatizacion/reglas/`, implementando `ReglaDeEvento` o
   `ReglaDeCalendario`, anotada con `@Component`. Spring la descubre sola.
2. Elegir una clave de idempotencia que identifique **el hecho, no el momento**.
3. Escribir su prueba en `ReglasDeCalendarioTest` — sin Spring y sin base: se le
   pasa una `FotoDelContrato` y se compara la lista devuelta.

### Configuración

Todo bajo `sicot.automatizacion.*` en `application.properties`, con variables de
entorno equivalentes. Las que más se tocan:

| Variable | Por defecto | Para qué |
|---|---|---|
| `AUTOMATIZACION_HABILITADA` | `true` | Apaga el motor entero sin afectar al resto |
| `AUTOMATIZACION_DIAS_AVISO` | `30,15,7` | Umbrales de aviso previo al vencimiento |
| `AUTOMATIZACION_TRABAJADORES` | `2` | Hilos propios del motor (no los de Tomcat) |
| `AUTOMATIZACION_RESUMEN_DIAS` | `7` | Periodo que abarca el resumen y ritmo con el que se emite |
| `AUTOMATIZACION_RETENCION` | `P30D` | Cuánto se conservan las tareas ya resueltas |
| `RESPALDO_DIRECTORIO` | *(vacío)* | Dónde escribe `respaldo-sicot.sh`; sin esto no hay vigilancia del RPO. En `docker-compose.prod.yml` es **obligatoria** y es la ruta del servidor: se monta en solo lectura y dentro del contenedor el backend siempre mira `/respaldos` |
| `RESPALDO_RPO_HORAS` | `24` | Antigüedad máxima aceptada del último respaldo (ADR-002) |
| `SICOT_ZONA_HORARIA` | `America/Bogota` | Zona en la que se decide qué día es «hoy» (semáforo, calendario del motor, fecha de los PDF) y a qué hora corren las tareas programadas. El contenedor sigue en UTC; ver [`config/ZonaHoraria.java`](./src/main/java/co/sena/sicot/config/ZonaHoraria.java). Tiene que coincidir con la hora del servidor donde corre el temporizador del respaldo |

## 10. Cronograma del contrato

`GET /api/contratos/{id}/cronograma` devuelve el semáforo, la brecha entre plazo
consumido y avance, la etapa en curso y su cierre estimado.

**Es el único cálculo de cronograma del sistema** ([`service/Cronograma.java`](./src/main/java/co/sena/sicot/service/Cronograma.java)).
Antes había dos: el panel del supervisor lo calculaba en el navegador con un
criterio y la regla de automatización con otro, así que SICOT podía decir «va a
tiempo» en la pantalla y «atrasado 39 puntos» en la bandeja del mismo contrato el
mismo día. Ahora la API calcula y el frontend pinta.

La prueba que impide que vuelva a duplicarse es
`CronogramaIntegrationTest.laPantallaYLaAlertaDicenLoMismoSobreElMismoContrato`.

## 11. Vigilancia del respaldo

ADR-002 compromete un RPO de 24 h apoyado en `scripts/respaldo-sicot.sh`, que corre
a diario a las 02:00 con el temporizador de systemd `sicot-respaldo.timer`
([`scripts/systemd/`](../scripts/systemd)). Lo instala una vez en el servidor
`sudo ./scripts/instalar-respaldo.sh`; tiene `Persistent=true`, así que si el equipo
estaba apagado a esa hora, el respaldo corre al prenderlo.

Como «un paso manual escrito en un documento no es un control» (la lección de
ADR-006), el sistema lo comprueba solo: al arrancar y cada tres horas mira la antigüedad del respaldo
más reciente en `RESPALDO_DIRECTORIO`, avisa en el log si supera el RPO y publica
`sicot.respaldo.antiguedad.horas` en `/actuator/prometheus` (`-1` = no se pudo
determinar). Sin la variable configurada, el arranque avisa de que el compromiso
de ADR-002 está sin verificar.

**En el despliegue con Docker** la variable del `.env` no llega sola al backend:
el `.env` solo rellena las `${…}` del archivo de Compose. Durante un tiempo eso
dejó la vigilancia apagada en producción aunque la guía se siguiera al pie de la
letra. Ahora `docker-compose.prod.yml` exige `RESPALDO_DIRECTORIO`, monta esa
carpeta del servidor en `/respaldos` y fija la variable del contenedor a esa
ruta. El paso «Validar los archivos de Compose» del CI comprueba que siga siendo
así.

## 12. Pendiente (fases siguientes)

- Descarga de los documentos del SECOP II (las capturas del expediente). La consulta de los
  datos abiertos ya existe; la descarga de los archivos responde 403 a un programa y SICOT no
  intenta evadirlo, así que queda para una versión futura
- Firma electrónica con proveedor PKI real (hoy es una referencia interna registrada en el
  sistema, no una integración con un proveedor externo de firma)
- OCR de documentos escaneados sin texto legible (PaddleOCR)
- RAG (base vectorial) para que el Copiloto consulte documentos largos en vez de solo el
  contexto que ya recibe en el prompt
- Obligar a cambiar la contraseña temporal en el primer ingreso (hallazgo E de la
  auditoría del 8 de septiembre)
- Auditoría completa de accesibilidad (Resolución 1519 de 2020). Lo que hay de
  verificación automática es el linter del frontend con `eslint-plugin-jsx-a11y`, que
  corre en el CI en cada PR
- Recolector de métricas: el backend publica once y nadie las raspa
