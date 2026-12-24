# SICOT — Sistema Inteligente para la Gestión y Acompañamiento de Contratos

Plataforma para el **SENA — Centro Tecnológico del Mobiliario** para gestionar el ciclo de vida
de contratos: etapas del flujo GCCON-P-010, documentos, alertas, registros de auditoría y roles
(`ADMINISTRADOR`, `GESTION`, `SUPERVISOR`). Backend como autoridad funcional: el frontend no
inventa datos ni reglas de negocio — lo que se ve viene de la API real o de un estado vacío
honesto.

> **Versión 1.0.0 — en producción desde el 1 de diciembre de 2026** en
> <https://sicot.medialab-sena.com>.
> [Historial de versiones](./CHANGELOG.md) · [Notas de la 1.0.0](./docs/versiones/v1.0.0.md) ·
> [Autoría](./AUTORIA.md) · [Licencia MIT](./LICENSE)

## Quién lo usa

| Rol | Qué hace en SICOT |
| --- | --- |
| `GESTION` | Crea y carga los contratos (con la ficha extraída del PDF o `.docx` por la IA local), designa al supervisor y le entrega los documentos de asignación |
| `SUPERVISOR` | Recorre cada contrato por el procedimiento **GCCON-P-010** —6 etapas y 21 sub-pasos—, carga evidencias y fotos, genera y firma los documentos del Centro, atiende las alertas y consulta al Copiloto. Puede trabajar sin red desde el escritorio o el teléfono |
| `ADMINISTRADOR` | Supervisa el avance de los supervisores, administra las cuentas y asigna las firmas |

Cómo se usa, pantalla por pantalla: [**Manual de usuario**](./docs/producto/MANUAL_DE_USUARIO.md).
Las siglas del proceso (CDP, RP, ESUCON, GCCON-F-0xx…): [**Glosario**](./docs/producto/GLOSARIO.md).

## Documentación

| Para | Documento |
| --- | --- |
| Entender SICOT de cero | [Informe de empalme](./docs/producto/INFORME_DE_EMPALME.md) y [proceso real del supervisor](./docs/producto/PROCESO_REAL_EN_SICOT.md) |
| Usarlo | [Manual de usuario](./docs/producto/MANUAL_DE_USUARIO.md) y [glosario](./docs/producto/GLOSARIO.md) |
| Instalarlo en un servidor | [`INSTALACION.md`](./INSTALACION.md) y la [guía de la salida a producción](./docs/operacion/SALIDA_A_PRODUCCION.md) |
| Operarlo | [Cuando algo falla](./docs/operacion/CUANDO_ALGO_FALLA.md), [actualización automática](./docs/operacion/ACTUALIZACION_AUTOMATICA.md), [respaldo y restauración](./docs/operacion/BACKUP_Y_RESTAURACION.md), [secretos](./docs/operacion/GESTION_DE_SECRETOS.md) |
| Desarrollar sobre él | [`CONTRIBUTING.md`](./CONTRIBUTING.md), [backend](./backend/README.md), [frontend](./frontend/README.md), [MCP](./mcp/README.md), [modelo de datos](./docs/operacion/MODELO_DE_DATOS.md), [endpoints](./docs/api/INVENTARIO_ENDPOINTS.md) |
| Saber por qué es así | [Decisiones de arquitectura (21 ADR)](./docs/decisiones/README.md) |
| Reportar un fallo de seguridad | [`SECURITY.md`](./SECURITY.md) |

## Arquitectura

En producción:

```mermaid
flowchart LR
    subgraph Clientes
        N[Navegador]
        E[Escritorio Windows<br/>Tauri · se actualiza solo]
        A[APK Android<br/>Tauri · trabaja sin red]
    end
    N & E & A -->|HTTPS| CF[Túnel de Cloudflare<br/>sicot.medialab-sena.com]
    subgraph Servidor del Centro · Docker Compose
        CF --> P[Caddy<br/>proxy]
        P -->|/| F[nginx<br/>aplicación web]
        P -->|/api · /actuator/health| B[Backend<br/>Spring Boot 4 · Java 25]
        B --> DB[(PostgreSQL 18)]
        B --> O[Ollama<br/>qwen2.5:7b, IA local]
    end
    T[sicot-auto-actualizar.timer<br/>cada 10 min mira master] -.->|respalda, reconstruye<br/>y vuelve atrás si falla| B
    M[Servidor MCP<br/>para asistentes de IA] -->|misma API, como una cuenta real| P
```

En desarrollo, `docker compose up` levanta lo mismo sin el proxy ni el túnel: el
frontend en `:8443`, el backend en `:8080` y PostgreSQL en `127.0.0.1:5433`.

Dentro del backend corre además el **motor de automatizaciones** (ADR-008): un
módulo que genera las alertas del sistema —vencimientos, atrasos de cronograma,
asignación de supervisor, integridad de documentos— sin ninguna herramienta
externa. Reglas en Java, cola persistente en la misma base y plantillas para los
textos: **el motor no llama al modelo de IA**, así que las alertas funcionan en
un servidor sin Ollama instalado. Detalle en
[`backend/README.md §9`](./backend/README.md).

| Carpeta | Qué es | README |
|---|---|---|
| [`frontend/`](./frontend) | UI en React 19 + TypeScript + Vite, con CSS propio por variables (ADR-004); Tauri 2 para escritorio y Android | [Frontend](./frontend/README.md) |
| [`backend/`](./backend) | API en Spring Boot 4 + Java 25 + PostgreSQL + JWT | [Backend](./backend/README.md) |
| [`mcp/`](./mcp) | Servidor MCP delgado sobre la API real, para asistentes de IA | [MCP](./mcp/README.md) |
| [`docs/producto/`](./docs/producto) | Qué hace SICOT: especificación funcional y el [informe de empalme](./docs/producto/INFORME_DE_EMPALME.md), que lo explica de cero a quien no lo ha visto | — |
| [`docs/api/`](./docs/api) | Inventario de endpoints: rol, control de acceso y forma de respuesta | — |
| [`docs/operacion/`](./docs/operacion) | Operación día a día: [modelo de datos](./docs/operacion/MODELO_DE_DATOS.md), [actualización automática](./docs/operacion/ACTUALIZACION_AUTOMATICA.md), base de datos local, backup y restauración | — |
| [`docs/decisiones/`](./docs/decisiones) | Decisiones de arquitectura (ADR): despliegue, respaldo, IA, automatizaciones | — |
| [`docs/formatos/`](./docs/formatos) | Qué se decidió para cada formato institucional al armarlo desde SICOT | — |
| [`docs/historico/`](./docs/historico) | Fotos de una fecha: auditorías, revisiones y fases cerradas. No describen el SICOT de hoy | [Histórico](./docs/historico/README.md) |

## Correr todo con Docker — entorno de trabajo estándar

> **Decidido el 26 de agosto de 2026:** el entorno de trabajo es este.
> La base de datos de desarrollo es la del contenedor `sicot-db` (**puerto 5433**),
> no un PostgreSQL instalado a mano. Así el esquema con el que se trabaja sale
> siempre de las migraciones del repositorio, con un solo comando y sin instalar
> ni versionar nada por separado.

La base de datos se crea y versiona con Flyway desde el backend. Una instalacion
nueva aplica el esquema de `backend/src/main/resources/db/migration` y no carga
datos transaccionales demo. Los usuarios de desarrollo solo aparecen con el
perfil `dev`.

Requiere [Docker Desktop](https://www.docker.com/products/docker-desktop/) abierto y corriendo.
Desde la raíz del repo:

```bash
docker compose up -d --build
```

Esto levanta 4 contenedores (agrupados en Docker Desktop bajo el proyecto **sicot**):

| Contenedor | URL | Qué es |
|---|---|---|
| `sicot-frontend` | http://localhost:8443 | UI |
| `sicot-backend` | http://localhost:8080/swagger-ui.html | API + Swagger/OpenAPI |
| `sicot-db` | `localhost:5433` | PostgreSQL 18, base `sicot` |
| `sicot-adminer` | http://localhost:8081 | Panel visual de la base de datos |

**Panel de PostgreSQL (Adminer)** en http://localhost:8081 — el campo Servidor ya viene
precargado (`db`); solo falta Usuario `sicot`, Contraseña (`sicot_dev_password` en desarrollo,
o el valor de `DB_PASSWORD` si se sobrescribió) y Base de datos `sicot`.

Configuración opcional: copie [`.env.example`](./.env.example) a `.env` en esta carpeta antes de
levantar el stack para sobrescribir contraseñas/secretos de desarrollo.

```bash
docker compose ps                 # estado y salud de cada contenedor
docker compose logs -f backend    # seguir logs de un servicio
docker compose down               # apagar
docker compose down -v            # apagar y borrar también los datos de Postgres
```

La `-v` del último comando borra el volumen de la base. Aquí no importa, porque
los datos son de desarrollo; en el servidor del Centro ese comando no se usa
nunca (ver [`INSTALACION.md`](./INSTALACION.md) § «Si algo no arranca»).

## Despliegue en producción (multi-máquina)

El comando de arriba (`docker compose up`) está pensado para desarrollo en una
sola máquina: publica el puerto de Postgres y levanta Adminer sin
autenticación, cosas razonables en un laptop de desarrollo pero no en un
servidor real. El procedimiento completo para un servidor está en
[`INSTALACION.md`](./INSTALACION.md) (opción B); en resumen, se despliega con
[`docker-compose.prod.yml`](./docker-compose.prod.yml) encima del archivo base:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

Esto añade:
- Un proxy Caddy que termina TLS y es el único servicio con puertos
  publicados (80 y 443, [ADR-009](./docs/decisiones/ADR-009-terminacion-tls.md)).
  Postgres, el backend y el frontend solo se alcanzan por la red interna de
  Docker.
- Adminer no arranca por defecto (agregar `--profile tools` al comando de
  arriba para usarlo puntualmente).
- `DB_PASSWORD`, `JWT_SECRET`, `FIRMA_HMAC_SECRET`, `SICOT_DOMINIO` y
  `RESPALDO_DIRECTORIO` obligatorias, y el perfil `prod` fijado de forma
  literal. La firma criptográfica (`FIRMA_CLAVE_PRIVADA`) es opcional
  ([`FIRMA_CRIPTOGRAFICA.md`](./docs/operacion/FIRMA_CRIPTOGRAFICA.md)).

En el `.env` del servidor conviene descomentar `COMPOSE_FILE` (ver
[`.env.example`](./.env.example)): así cualquier `docker compose …` de esa
carpeta carga el archivo de producción aunque se olviden los `-f`, y un comando
escrito deprisa no recrea el backend con la configuración de desarrollo.

El servidor del Centro corre además la capa del túnel de Cloudflare
(`docker-compose.tunel.yml`, que publica SICOT por HTTPS sin abrir puertos) y se
actualiza solo: cada diez minutos mira `master` y, si avanzó, respalda,
reconstruye y vuelve atrás si la versión nueva no queda sana
([ADR-017](./docs/decisiones/ADR-017-actualizacion-automatica.md)). Por eso
fusionar a `master` **es** desplegar. La salida a producción de la 1.0.0 está
escrita paso a paso en
[`docs/operacion/SALIDA_A_PRODUCCION.md`](./docs/operacion/SALIDA_A_PRODUCCION.md).

Backup/restauración de la base de datos: ver
[`docs/operacion/BACKUP_Y_RESTAURACION.md`](./docs/operacion/BACKUP_Y_RESTAURACION.md).

## Correr sin Docker (desarrollo día a día)

1. PostgreSQL nativo en `localhost:5432`, base `sicot` (detalle en
   [`backend/README.md`](./backend/README.md)).
2. Backend: `cd backend && ./mvnw spring-boot:run` → http://localhost:8080
3. Frontend: `cd frontend && npm install && npm run dev` → http://localhost:8443

> ⚠️ **Este modo NO es el entorno estándar** — ver la sección de Docker arriba.
> Úselo solo para depurar el backend desde el IDE.
>
> **Son dos bases de datos distintas, no la misma vista desde dos puertos.** El Postgres
> **nativo** (`localhost:5432`) que usa este modo y el Postgres **del contenedor**
> (`localhost:5433`) son instancias independientes con datos independientes: un contrato creado
> en una **no** aparece en la otra. Si alguien reporta que "los datos desaparecieron", lo primero
> a verificar es contra cuál de las dos está corriendo el backend (variable `DB_URL`).

## Cuentas de desarrollo

| Email | Rol |
|---|---|
| `administrador@soy.sena.edu.co` | ADMINISTRADOR |
| `gestion@soy.sena.edu.co` | GESTION |
| `supervisor@soy.sena.edu.co` | SUPERVISOR |

Contraseñas en [`backend/README.md`](./backend/README.md). Son exclusivamente de
desarrollo/demo — nunca deben usarse en producción.

## Primer arranque en producción

Estas cuentas **no existen** fuera de los perfiles `dev` y `test`: las siembra
`DataInitializer`, que está restringido a ellos precisamente porque sus contraseñas
están publicadas en este repositorio.

En un despliegue real la tabla de usuarios arranca vacía, y como
`POST /api/usuarios` exige rol ADMINISTRADOR y el login es el único endpoint
público, hace falta crear la primera cuenta desde el entorno. Se declara en el
`.env` del servidor antes del primer `docker compose up`:

```bash
SICOT_ADMIN_EMAIL=nombre.apellido@sena.edu.co
SICOT_ADMIN_PASSWORD=<al menos 12 caracteres — genérela con: openssl rand -base64 24>
```

Con la base vacía y sin estas variables, **el backend se niega a arrancar** y
dice por qué. Es deliberado: un sistema en pie al que nadie puede entrar es peor
que un despliegue que falla con un mensaje claro.

Después del primer arranque ambas variables pueden retirarse — solo se usan
cuando no hay ningún usuario. Cambie esa contraseña desde el panel de
administración en cuanto entre.

## Operación

| Documento | Para qué |
| --- | --- |
| [`BACKUP_Y_RESTAURACION.md`](./docs/operacion/BACKUP_Y_RESTAURACION.md) | Respaldo automático verificado y restauración manual |
| [`GESTION_DE_SECRETOS.md`](./docs/operacion/GESTION_DE_SECRETOS.md) | Dónde viven las credenciales, cómo rotarlas y qué hacer ante una filtración |
| [`MODELO_DE_DATOS.md`](./docs/operacion/MODELO_DE_DATOS.md) | Las tablas, sus reglas y el inventario de migraciones |
| [`LOCAL_DATABASE.md`](./docs/operacion/LOCAL_DATABASE.md) | Base de datos local para desarrollo |
| [`SALIDA_A_PRODUCCION.md`](./docs/operacion/SALIDA_A_PRODUCCION.md) | La salida a producción de la 1.0.0, paso a paso y con qué comprobar |
| [`ACTUALIZACION_AUTOMATICA.md`](./docs/operacion/ACTUALIZACION_AUTOMATICA.md) | Cómo se actualizan solos el servidor y la aplicación de escritorio, y cómo publicar una versión |
| [`CUANDO_ALGO_FALLA.md`](./docs/operacion/CUANDO_ALGO_FALLA.md) | Qué vigila SICOT de sí mismo, qué repara solo y a quién avisa |
| [`PRUEBA_MANUAL_APK.md`](./docs/operacion/PRUEBA_MANUAL_APK.md) | La prueba manual del APK antes de publicar una versión |
| [`PROBAR_EN_OTRO_DISPOSITIVO.md`](./docs/operacion/PROBAR_EN_OTRO_DISPOSITIVO.md) | Probar SICOT desde otro equipo o un teléfono en la red local |
| [`PRUEBA_DEL_SUPERVISOR.md`](./docs/operacion/PRUEBA_DEL_SUPERVISOR.md) | Hoja para acompañar una prueba con un supervisor, con el PC de desarrollo como servidor (`Prender SICOT.bat`, `Apagar SICOT.bat`, `Estado de SICOT.bat`) |

Para ensayar una migración contra una copia de los datos reales antes de
llevarla a producción está `docker-compose.ensayo.yml`; la regla de migraciones
compatibles hacia atrás, en
[`ACTUALIZACION_AUTOMATICA.md`](./docs/operacion/ACTUALIZACION_AUTOMATICA.md).

## Decisiones de arquitectura

Las decisiones que **no son evidentes leyendo el código** —y que alguien tendría
que volver a tomar, probablemente mal, si no estuvieran escritas— viven en
[`docs/decisiones/`](./docs/decisiones/README.md):

| ADR | Decide |
| --- | --- |
| [001](./docs/decisiones/ADR-001-bifurcamiento-de-despliegue.md) | Qué significa "instalación local" para el Supervisor |
| [002](./docs/decisiones/ADR-002-continuidad-y-perdida-aceptable.md) | Cuánta información es aceptable perder y en cuánto tiempo se vuelve a estar en pie |
| [003](./docs/decisiones/ADR-003-umbral-de-migracion-de-documentos.md) | Cuándo dejar de guardar los archivos dentro de PostgreSQL |
| [004](./docs/decisiones/ADR-004-un-solo-sistema-de-estilos.md) | Un solo sistema de estilos en el frontend |
| [005](./docs/decisiones/ADR-005-gestion-de-secretos.md) | Dónde viven las credenciales y cómo se rotan |
| [006](./docs/decisiones/ADR-006-modelo-de-ia.md) | Qué modelo de IA local usa el Copiloto |
| [007](./docs/decisiones/ADR-007-enrutado-y-enlaces-profundos.md) | Enrutado por URL y enlaces compartibles |
| [008](./docs/decisiones/ADR-008-motor-de-automatizaciones.md) | Dónde viven las automatizaciones: dentro del backend, ni n8n ni un proceso aparte |
| [009](./docs/decisiones/ADR-009-terminacion-tls.md) | Dónde termina TLS: un proxy inverso delante del stack |
| [010](./docs/decisiones/ADR-010-versionado-de-la-api.md) | Versionado de la API: política de compatibilidad en vez de prefijo |
| [011](./docs/decisiones/ADR-011-arranque-fail-closed-y-compuertas-de-seguridad.md) | Arranque *fail closed* y qué escáner es compuerta en el CI |
| [012](./docs/decisiones/ADR-012-aplicacion-movil.md) | Qué es «la aplicación móvil» de SICOT |
| [013](./docs/decisiones/ADR-013-firma-y-distribucion-del-apk.md) | Cómo se firma y se reparte la aplicación de Android |
| [014](./docs/decisiones/ADR-014-salir-de-spring-boot-3-5.md) | Cuándo y cómo salir de Spring Boot 3.5 (hecho: Spring Boot 4.1; hoy 4.1.4) |
| [015](./docs/decisiones/ADR-015-trabajo-sin-conexion-del-supervisor.md) | Trabajo sin conexión del supervisor |
| [016](./docs/decisiones/ADR-016-propagacion-entre-equipos.md) | Que dos equipos del mismo supervisor se vean casi al instante |
| [017](./docs/decisiones/ADR-017-actualizacion-automatica.md) | Que el servidor y la aplicación se actualicen solos |
| [018](./docs/decisiones/ADR-018-imagen-del-frontend.md) | Cómo se construye la imagen que sirve la aplicación web (sobre Alpine) |
| [019](./docs/decisiones/ADR-019-que-vigila-sicot-de-si-mismo.md) | Qué vigila SICOT de sí mismo, y qué queda fuera |
| [020](./docs/decisiones/ADR-020-imagen-del-backend.md) | Cómo se mantienen al día los paquetes de la imagen del backend |
| [021](./docs/decisiones/ADR-021-lo-que-se-pulsa-es-un-boton.md) | Lo que se pulsa es un `<button>` |

Un ADR **no se edita para cambiar la decisión**: se escribe uno nuevo que lo
reemplaza. El historial de por qué el sistema tuvo una forma anterior es parte
del valor.

## Reglas del proyecto

Las reglas de estabilidad, alcance y "no inventar" que gobiernan este repo están en
[`.github/copilot-instructions.md`](./.github/copilot-instructions.md) y aplican a cualquier
persona o agente que contribuya. Su §33 define además qué áreas piden cuidado aparte.

## Integración continua

[`.github/workflows/ci.yml`](./.github/workflows/ci.yml) corre en cada PR hacia `develop` o
`master` nueve trabajos: las pruebas del backend con PostgreSQL 18 real y umbral de cobertura;
tipos, linter con accesibilidad, formato, pruebas con umbral y build del frontend; el MCP; las
imágenes Docker escaneadas con Trivy; vulnerabilidades en dependencias; análisis estático
(Semgrep y Gitleaks sobre todo el historial); la suite de extremo a extremo con Playwright en
escritorio y en teléfono; la prueba del script de respaldo y un informe OWASP. Un PR con el CI
en rojo no se fusiona. Qué hace cada trabajo y cuáles son obligatorios:
[`CONTRIBUTING.md`](./CONTRIBUTING.md#pull-requests).

Al 24-12-2026, en `develop`: **1 625 pruebas del backend (una omitida), 1 000 del frontend y 40 de extremo a extremo** (escritorio y teléfono), todas en verde.

## Distribución a los usuarios finales

> **Decidido el 26 de agosto de 2026:** los instaladores se publican como **GitHub Releases**
> de este repositorio. No se usa GitHub Pages ni una página de descarga aparte.

El motivo es la trazabilidad: en un sistema institucional hay que poder responder *"¿qué versión
tiene instalada este supervisor?"* y poder revertir una entrega defectuosa. Releases lo resuelve
de forma nativa —cada versión queda con su etiqueta, su fecha y sus notas de cambios— mientras
que una página de descarga obligaría a construir ese control a mano. Ambas opciones son
gratuitas, así que la diferencia está en el versionado, no en el costo.

Cada publicación llevará:

- El instalador de Windows como *asset* descargable.
- Etiqueta de versión semántica (`v1.0.0`) y fecha.
- Notas de cambios redactadas para el usuario final, no en lenguaje técnico.

### El instalador del Supervisor

La duda que bloqueaba este trabajo —si el supervisor necesita trabajar sin conexión— la resolvió
primero [ADR-001](./docs/decisiones/ADR-001-bifurcamiento-de-despliegue.md) (1 de septiembre,
interpretación B: la misma aplicación web en una ventana propia, con conexión), y la
reabrió [ADR-015](./docs/decisiones/ADR-015-trabajo-sin-conexion-del-supervisor.md) el 26 de
octubre, cuando se decidió que SICOT sea 100 % local: desde la v0.8.0 la misma ventana guarda una
copia, encola los cambios y los envía al volver la red, sin un segundo motor en el cliente. El
escenario de «varios GB con el asistente de IA dentro» que se temía **no aplica**: bajo esa
interpretación el modelo vive en el host del despliegue —`docker-compose.yml` apunta a
`host.docker.internal:11434`— y la máquina del supervisor solo corre la ventana.

El empaquetado vive en [`frontend/src-tauri/`](./frontend/src-tauri), sobre el mismo frontend y sin
una segunda base de código:

```bash
cd frontend
npm run tauri:build     # genera el instalador de Windows (NSIS y MSI)
npm run tauri:dev       # abre la ventana de escritorio contra el frontend en desarrollo
```

Requiere la cadena de herramientas de Rust (`rustup`) y las *Build Tools* de Visual Studio con el
componente C++. WebView2 ya viene con Windows 11.

**A qué servidor se conecta.** La dirección se guarda en cada máquina y se cambia desde
**Configuración → Servidor**; la que viene de fábrica es solo el valor por defecto. Desde la
1.0.0, el instalador y el APK oficiales vienen con el servidor del Centro
(`https://sicot.medialab-sena.com`), así que una instalación nueva funciona sin tocar nada; la
dirección guardada en el equipo siempre manda, de modo que el mismo artefacto sirve para otro
despliegue. Desde la 0.10.0 la aplicación de escritorio se actualiza sola al abrirse.

**Lo que todavía no tiene.** El instalador no está firmado con un certificado de código, así que
Windows muestra una advertencia de editor desconocido al instalarlo. Firmarlo exige un certificado
de pago, lo que choca con la regla de que SICOT se mantenga en herramientas gratuitas; es una
decisión que corresponde al SENA y hay que plantearla en la reunión institucional.

### SICOT en el teléfono

La tercera forma de SICOT, sobre el mismo frontend y otra vez sin una segunda base de código
([`ADR-012`](./docs/decisiones/ADR-012-aplicacion-movil.md)).

**Qué funciona hoy:** la interfaz está adaptada a pantalla estrecha en los tres roles — la
navegación pasa a la fila inferior, al alcance del pulgar, y las tablas se convierten en fichas
con sus campos etiquetados en vez de recortar columnas. Eso sirve igual abriendo SICOT en el
navegador del teléfono que dentro de la aplicación empaquetada. El proyecto de Android existe y
vive en [`frontend/src-tauri/gen/android`](./frontend/src-tauri).

**Qué hay además:** el APK firmado se publica en cada versión desde la v0.4.0
([ADR-013](./docs/decisiones/ADR-013-firma-y-distribucion-del-apk.md)), junto con uno de pruebas
que acepta `http://`; y desde la v0.8.0 el supervisor trabaja sin red y su trabajo llega al volver
([ADR-015](./docs/decisiones/ADR-015-trabajo-sin-conexion-del-supervisor.md)).

**Qué no hay:** publicación en Google Play —exige una cuenta de pago a nombre de alguien— ni versión
para iPhone —exige macOS con Xcode y un programa de pago—.

Cómo compilarlo y qué cadena de herramientas exige está en
[`frontend/README.md`](./frontend/README.md). El estado medido de la interfaz en un teléfono, con
el antes y el después, en [la auditoría del 16 de septiembre](./docs/historico/AUDITORIA_MOVIL_2026-09-16.md).

## Autoría

SICOT lo concibió, diseñó y construyó **Juan Santiago Arango Puentes**, con
**Claude** (Anthropic) como asistente de desarrollo, para el SENA — Centro
Tecnológico del Mobiliario, Regional Antioquia. El detalle está en
[`AUTORIA.md`](./AUTORIA.md).
