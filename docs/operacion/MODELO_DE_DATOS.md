# Modelo de datos de SICOT

Referencia única del esquema de la base de datos: qué guarda cada tabla, qué
reglas impone, dónde se imponen y por qué. Para levantar o conectarse a una base
local, ver [LOCAL_DATABASE.md](LOCAL_DATABASE.md); para respaldos,
[BACKUP_Y_RESTAURACION.md](BACKUP_Y_RESTAURACION.md).

## Reglas de propiedad del esquema

Tres reglas gobiernan todo lo que sigue. Romper cualquiera de las tres es lo que
produjo el desfase que se describe más abajo.

1. **Flyway es el único dueño del esquema.** Las tablas se crean y se alteran
   exclusivamente desde `backend/src/main/resources/db/migration/`. Ni pgAdmin,
   ni Adminer, ni `psql` a mano, ni Hibernate.
2. **Hibernate valida, no genera.** En todos los perfiles salvo `test`,
   `spring.jpa.hibernate.ddl-auto=validate`. Si una entidad y el esquema dejan de
   coincidir, el backend se niega a arrancar en vez de operar sobre un esquema
   que no entiende.
3. **Las migraciones aplicadas no se editan nunca.** Flyway guarda una suma de
   verificación de cada archivo; cambiar uno ya aplicado hace fallar el arranque.
   Toda corrección va en una migración nueva.

## Diagrama entidad-relación

```mermaid
erDiagram
    USUARIOS ||--o{ CONTRATOS : "supervisa"
    USUARIOS ||--o{ FIRMAS_ELECTRONICAS : "es titular de"
    USUARIOS ||--o{ DOCUMENTOS : "sube"
    USUARIOS ||--o{ FORMATOS_DOCUMENTALES : "carga"
    USUARIOS ||--o{ REGISTROS : "ejecuta"

    CONTRATOS ||--o{ ETAPAS : "se divide en"
    CONTRATOS ||--o{ DOCUMENTOS : "acumula"
    CONTRATOS ||--o{ ALERTAS : "genera"
    CONTRATOS ||--o{ REGISTROS : "deja traza en"
    CONTRATOS ||--o{ TAREAS_AUTOMATIZADAS : "encola trabajo de"

    ETAPAS ||--o{ SUBETAPAS : "se divide en"
    SUBETAPAS ||--o{ DOCUMENTOS : "respalda con"
    FORMATOS_DOCUMENTALES ||--o{ DOCUMENTOS : "da formato a"

    USUARIOS {
        bigserial id PK
        varchar email UK "único, en minúsculas"
        varchar password "hash BCrypt"
        varchar rol "ADMINISTRADOR | GESTION | SUPERVISOR"
        boolean activo
    }
    CONTRATOS {
        bigserial id PK
        varchar numero_contrato UK
        numeric valor "18,2 — no negativo"
        varchar estado "BORRADOR | ACTIVO | SUSPENDIDO | FINALIZADO | CANCELADO"
        bigint supervisor_id FK
    }
    ETAPAS {
        bigserial id PK
        bigint contrato_id FK
        int numero "único por contrato"
        int porcentaje "0..100, calculado"
    }
    SUBETAPAS {
        bigserial id PK
        bigint etapa_id FK
        varchar codigo "único por etapa (1.1, 1.2, …)"
        varchar estado "PENDIENTE | EN_CURSO | COMPLETADA"
    }
    DOCUMENTOS {
        bigserial id PK
        bigint contrato_id FK
        bigint subetapa_id FK "opcional"
        bytea contenido "el archivo, en la base"
        varchar firma_id "evidencia de firma, copiada"
    }
    FIRMAS_ELECTRONICAS {
        bigserial id PK
        bigint usuario_id FK
        varchar firma_id UK
        boolean activa "máx. una activa por usuario"
    }
    FORMATOS_DOCUMENTALES {
        bigserial id PK
        varchar codigo UK "GCCON-F-031, …"
        varchar version "v1, v2, … del formato SENA"
        bytea contenido
    }
    ALERTAS {
        bigserial id PK
        bigint contrato_id FK "nulo = alerta del sistema"
        boolean leida
    }
    REGISTROS {
        bigserial id PK
        bigint contrato_id FK
        bigint usuario_id FK
        varchar accion "auditoría, solo inserción"
    }
```

## Las tablas, una por una

### `usuarios`

Las cuentas del sistema. `password` guarda un hash BCrypt, nunca la contraseña.
`email` es la identidad de inicio de sesión y se normaliza a minúsculas en
`UsuarioService` antes de guardarse, para que la unicidad de la columna no se
pueda burlar cambiando mayúsculas.

Regla que no vive en la base: **siempre debe quedar al menos un administrador
activo**. La impone `UsuarioService`, en los dos caminos que podrían violarla
(desactivar la cuenta y cambiarle el rol). No es una restricción SQL porque
depende de un conteo sobre el resto de la tabla, y expresarlo como CHECK exigiría
un disparador; el punto único de escritura es la API, y ahí está cubierto.

### `contratos`

El contrato como objeto administrativo. `supervisor_id` puede ser nulo: un
contrato nace en `BORRADOR` sin supervisor y se le asigna después. Los contratos
**no se borran** — no existe endpoint de eliminación — porque son el ancla de
toda la trazabilidad del sistema.

| Restricción | Qué impide |
| --- | --- |
| `ck_contratos_estado` | Un estado fuera del enum `EstadoContrato` |
| `ck_contratos_valor` | Valor negativo |
| `ck_contratos_fechas` | Fecha de fin anterior a la de inicio |
| `contratos_numero_contrato_key` | Dos contratos con el mismo número |

Las transiciones de estado permitidas las decide `TransicionesDeEstado`, no la
base: la máquina de estados completa del SENA no está confirmada y el código solo
cierra lo que sí contradice el procedimiento (volver a `BORRADOR`).

### `etapas` y `subetapas`

Las 6 etapas y 21 subetapas del procedimiento **GCCON-P-010**, creadas
automáticamente al crear un contrato desde la plantilla fija
`GcconP010Plantilla`. `etapas.porcentaje` y `etapas.estado` son **derivados**: los
recalcula `EtapaService` a partir del estado de las subetapas cada vez que una
cambia. No se editan directamente.

`uq_etapas_contrato_numero` y `uq_subetapas_etapa_codigo` impiden duplicar un paso
del procedimiento dentro del mismo contrato.

### `documentos`

Los archivos del expediente contractual, guardados **en la base** como `bytea` y
no en disco. Es deliberado: un archivo en disco y una fila que lo referencia se
desincronizan (respaldo parcial, restauración a otra máquina, borrado manual), y
en un expediente contractual la fila sin el archivo no sirve de nada. El límite de
25 MB por archivo lo impone `spring.servlet.multipart.max-file-size`.

`firma_id` copia el identificador de `firmas_electronicas.firma_id` en el momento
de firmar y **no es clave foránea a propósito**: es evidencia histórica. Si la
firma del usuario se revoca o se reemplaza después, el documento debe seguir
diciendo con qué firma se selló, no apuntar a la vigente.

`subetapa_id` es opcional y `ON DELETE SET NULL`: un documento puede existir sin
estar atado a un paso concreto del procedimiento.

`formato_id` dice **de qué formato institucional es instancia** este archivo — el
Acta de Inicio, el GCCON-F-031 del paquete de asignación—. No confundir con
`tipo`, que guarda el formato del ARCHIVO (`PDF`, `DOCX`, `XLSX`, `IMAGEN`,
`OTRO`) y no el papel que el documento cumple en el proceso: sin esta columna,
los cuatro documentos que el SENA envía al asignar un contrato eran
indistinguibles entre sí una vez cargados.

Es opcional por dos motivos. Los documentos anteriores a la `V14` no tienen forma
de saber a qué formato corresponden y rellenarlos adivinando sería inventar; y no
todo documento de un contrato es la instancia de un formato oficial — un soporte
cualquiera que adjunta el supervisor no lo es, y obligar a clasificarlo empujaría
a elegir cualquier entrada del catálogo con tal de poder guardar. Va con
`ON DELETE SET NULL` y no `CASCADE`: retirar una entrada del catálogo no puede
llevarse por delante los documentos reales de un contrato; se pierde la etiqueta,
no el archivo.

`captura_fecha`, `captura_latitud` y `captura_longitud` (`V17`) dicen **cuándo y
dónde se tomó una foto de evidencia**, leídos de su EXIF al cargarla
(`LectorDeCaptura`). La subetapa 3.2 pide evidencia fotográfica
georreferenciada, y la foto se guarda tal como sale de la cámara justamente para
no perder esos datos. Son `NULL` cuando la foto no los trae, y así se quedan:
nunca se rellenan con la fecha de carga ni con una ubicación aproximada, porque
un dato de evidencia inventado es peor que uno ausente. La restricción
`ck_documentos_captura_ubicacion` exige las dos coordenadas o ninguna, y dentro
de rango. Si el EXIF no trae desfase horario, la hora se interpreta en la zona
del Centro (`sicot.zona-horaria`).

### `firmas_electronicas`

La firma electrónica asignada a una cuenta. Dos reglas, ambas en la base:

- `uq_firmas_electronicas_firma_id` — el identificador es único en todo el
  sistema. Sin esto, un `documentos.firma_id` dejaría de identificar a una sola
  persona y la trazabilidad de la firma se perdería.
- `uq_firma_activa_por_usuario` — **índice parcial** (`WHERE activa = TRUE`): un
  usuario tiene como máximo una firma activa, pero puede acumular cuantas
  revocadas haga falta. `DocumentoService.firmar` resuelve la firma con
  `findFirstByUsuarioIdAndActivaTrue`; con dos activas, "primera" sería el orden
  arbitrario del motor.

Asignar una firma a alguien que ya tiene revoca la anterior automáticamente
(`FirmaElectronicaService.crear`). Las firmas revocadas se conservan, nunca se
borran: los documentos ya firmados con ellas deben seguir siendo rastreables.

### `formatos_documentales`

Catálogo de los formatos institucionales del SENA (GCCON-F-031, GIL-F-010, …) que
el Administrador cargaba como referencia (`POST /api/formatos` es solo suyo). Desde
el 06-11-2026 no tiene pantalla: la tabla y `/api/formatos` conservan lo ya
cargado, y la generación de documentos no la lee (reproduce los formatos desde el
código, `docs/formatos/README.md`). `version` es la versión del **formato del SENA**
(v1, v2, …) y la calcula la aplicación al recargar el mismo código — no confundir
con `lock_version`, que es del control de concurrencia.

### `alertas` y `registros`

Las dos tablas que **crecen sin techo** con el uso normal del sistema; el resto
está acotado por lo que el centro alcanza a tramitar. De ahí dos decisiones:

- Los listados globales paginan con un tope duro de 500 filas
  (`AlertaService`, `RegistroService`).
- Tienen índices compuestos `(contrato_id, fecha DESC)` además del índice por
  fecha global, para que el listado por contrato no ordene la tabla en memoria.

`registros` es la auditoría y es de **solo inserción**: sus filas nunca se
modifican ni se borran. `alertas.contrato_id` puede ser nulo (alerta del sistema,
no de un contrato concreto).

### `sesiones_cerradas`

Los tokens cuya sesión se cerró, añadida en `V25`. Es lo que hace que «cerrar
sesión» cierre la sesión **en el servidor**: hasta el 20-11-2026 era una
operación solo del cliente —se borraba el token del equipo y seguía siendo
válido ocho horas más— y no existía ningún endpoint de cierre.

Es una lista de **negación**, no de sesiones válidas, y eso es la decisión de
diseño: la autenticación sigue sin estado (el JWT se valida por su firma) y lo
único que se guarda son las excepciones, que son pocas y se borran solas.

- La clave primaria es el `jti` del token (RFC 7519), no un id propio: la
  comprobación que corre en **cada petición autenticada** es exactamente
  «¿existe esta clave?», y así es una búsqueda por índice único que además no
  se puede duplicar. Cerrar sesión dos veces con el mismo token es idempotente
  por construcción.
- `expira_en` es la expiración del propio token. Pasada esa fecha la fila ya no
  protege de nada y `SesionesCerradas.limpiarCaducadas` la borra a diario. Sin
  esa columna habría que conservarlas para siempre o adivinar cuándo sobran.
- `usuario_id` no hace falta para la comprobación y se guarda igual: sin él, una
  revisión de seguridad no puede responder «¿de quién era la sesión que se cerró
  a las 15:40?».

Un token emitido **antes** de `V25` no lleva `jti`, así que no se puede anotar
aquí: para esos, cerrar sesión recurre a `usuarios.version_credenciales` y
cierra la cuenta entera. Es más de lo pedido pero nunca menos, y el caso
desaparece solo en ocho horas.

### `ingresos`, `eventos_de_seguridad` y `muestras_de_rendimiento`

Las tres se añaden en `V27` y existen por el mismo motivo: **el informe semanal
del estado del servidor no se podía escribir sin inventárselo.** Se pidió que
dijera desde qué dispositivos se entró, cuánto tiempo y si el servidor estuvo
lento, y ninguno de esos tres datos se guardaba en ninguna parte.

Lo que había antes y por qué no alcanzaba:

| Pregunta | Qué existía | Por qué no servía |
| --- | --- | --- |
| ¿Desde qué dispositivo se entró? | Nada | `registros` guarda **qué** se hizo, no desde dónde |
| ¿Cuánto tiempo? | Nada | — |
| ¿Cuántos intentos de acceso fallidos? | `LoginAttemptService`, **en memoria** | Un reinicio del contenedor los borraba |
| ¿Estuvo lento el martes? | Micrometer, **en el presente** | Nadie guardaba las medidas |

**`ingresos`** — una fila por sesión: quién, desde qué IP, con qué cliente,
cuándo empezó, hasta cuándo hubo actividad y por qué terminó.

- `ultima_actividad` es la columna que hace honesto el «cuánto tiempo». La
  duración **no** se calcula con `fin`: cerrar el portátil no cierra la sesión,
  así que el token caduca ocho horas después y usar esa fecha diría que una
  visita de diez minutos duró una jornada. La refresca el filtro JWT con las
  peticiones que de verdad llegan, como mucho una vez cada cinco minutos, y de
  ahí sale la precisión que el informe declara.
- `cliente` y `dispositivo` vienen de cabeceras que **declara el cliente**. El
  servidor no lo puede deducir: la instalación de escritorio usa el motor web
  del sistema y su `User-Agent` es idéntico al de un navegador. El informe lo
  presenta como declaración, no como prueba.

**`eventos_de_seguridad`** — lo que no debería haber pasado, de forma que
sobreviva al reinicio. La columna `veces` no es una optimización: dos de los
tipos (token no válido y petición mal formada) los puede provocar cualquiera
**sin autenticarse**, así que se cuentan agrupados en memoria y se vuelcan cada
pocos minutos como una fila con su total. Con una fila por hecho, llenar el
disco del servidor costaría minutos y la tabla que detecta ataques sería el
ataque. El conteo sigue siendo exacto porque el informe **suma `veces`**, no
filas.

`tipo` y `gravedad` llevan las dos restricción `CHECK`, igual que el resto de
los enums guardados como texto: lo exige
`RestriccionesDeEnumEnMigracionesTest`. Así que **añadir un tipo de detección
nuevo son dos cosas**, el valor en el enum de Java y una migración que recree la
restricción, exactamente como hizo `V26` con `registros.origen`.

**`muestras_de_rendimiento`** — una foto cada cinco minutos. Los contadores son
**del intervalo**, no acumulados; cuando la resta no se puede hacer (al
arrancar, o tras un reinicio, cuando los contadores de Micrometer vuelven a
cero) la fila queda marcada `comparable = FALSE` con los contadores nulos. Un
hueco honesto en la serie es mejor que un número falso, y contar esas filas da
gratis **el número de reinicios de la semana**.

**Las tres son datos personales y las tres se purgan solas.** Guardan IP,
dispositivo y los correos con los que se intentó entrar (Ley 1581 de 2012). El
plazo es una sola variable, `sicot.vigilancia.retencion-dias`, con 90 días por
omisión, y cada componente borra lo suyo a diario. Ninguna de las tres es camino
crítico: si escribir falla, la petición de la persona **no** falla por eso.

### `tareas_automatizadas`

La cola del motor de automatizaciones (ADR-008), añadida en `V15`. Es la
**tercera tabla que crece sin techo**, y la única cuyo crecimiento se poda solo:
`sicot.automatizacion.retencion-de-tareas` purga a diario las `COMPLETADA` y
`DESCARTADA` pasado el plazo. Las `FALLIDA` **no** se purgan nunca — una tarea
fallida es la evidencia de un problema y se queda hasta que alguien la mire.

Tres detalles del esquema hacen el trabajo que de otro modo tendría que hacer el
código, y por eso están en la base y no en Java:

- `uq_tareas_automatizadas_idempotencia UNIQUE (clave_idempotencia)` — es lo que
  garantiza que una regla que se evalúa dos veces no encole la misma tarea dos
  veces. Sin esa restricción, la idempotencia dependería de que dos hilos no
  consultaran a la vez, que es exactamente la clase de garantía que falla en
  producción y no en las pruebas.
- `idx_tareas_automatizadas_pendientes` es un índice **parcial**
  (`WHERE estado = 'PENDIENTE'`): una cola sana tiene casi todas sus filas en
  `COMPLETADA`, y esas no aportan nada a la consulta que corre cada minuto.
- `contrato_id` es nulable y `ON DELETE CASCADE`: hay tareas que no pertenecen a
  ningún contrato, y borrar un contrato debe llevarse su trabajo pendiente.

`V15` añade además `registros.origen` (`USUARIO` | `SISTEMA`). Existe porque
`registros.usuario_id` es `ON DELETE SET NULL`, y sin esta columna borrar una
cuenta dejaba las acciones de esa persona atribuidas al «Sistema» — en el
registro que existe precisamente para saber quién hizo qué.

`V24` añade `registros.hecho_sin_conexion_en`, nula salvo en lo que el
supervisor hizo sin red y llegó después por la cola de cambios de
[ADR-015](../decisiones/ADR-015-trabajo-sin-conexion-del-supervisor.md). `fecha`
sigue siendo la hora en que el servidor lo recibió, que es la única que SICOT
garantiza; la nueva columna guarda aparte la que declaró el portátil, porque su
dueño puede cambiarle el reloj.

`V16` retoca esta misma tabla cuando el resumen periódico dejó de pasar por el
modelo de IA (ver la sección «Revisión» de
[ADR-008](../decisiones/ADR-008-motor-de-automatizaciones.md)). Cambia tres
valores de texto —`tipo`, `regla` y `clave_idempotencia`— y rehace el `CHECK` de
`tipo`, y conviene saber por qué migra **las filas que ya existían** y no solo la
restricción:

- El `tipo` se persiste como texto sujeto a un `CHECK`. Una tarea encolada con el
  nombre anterior dejaría de mapear contra el enum de Java y fallaría al leerse,
  que es un fallo silencioso hasta que alguien mira la cola.
- La `clave_idempotencia` lleva dentro el código de la regla, que también cambió.
  Sin migrarla, la primera evaluación tras el despliegue volvería a encolar el
  resumen de un periodo ya resumido: la clave nueva no chocaría con la vieja y el
  `UNIQUE` no la pararía.
- El `CHECK` se suelta **antes** de tocar las filas. Con la restricción vigente,
  el `UPDATE` a un valor que todavía no está en su lista sería rechazado.

## Concurrencia: `lock_version`

Siete tablas tienen una columna `lock_version` que gestiona Hibernate
(`@Version`). En cada `UPDATE`, Hibernate exige que la versión no haya cambiado
desde que leyó la fila; si otra transacción la movió, la escritura falla y
`GlobalExceptionHandler` responde **409** pidiendo recargar.

Sin esto, dos transacciones que leían la misma fila y la guardaban una tras otra
terminaban ambas con éxito y el cambio de la primera desaparecía sin dejar
rastro.

**Alcance actual:** protege transacciones que se solapan en el servidor. **No**
cubre el caso "abrí el formulario hace cinco minutos y guardo ahora": esa
petición vuelve a leer la fila y sobrescribe sin conflicto. Cerrar también ese
escenario exige que el cliente devuelva la versión que leyó, lo que implica
exponer `lock_version` en los DTO de respuesta y exigirla en los de
actualización. La columna es el requisito previo de eso.

`alertas` y `registros` no la llevan: `registros` nunca se actualiza y `alertas`
solo cambia por `leida = true`, donde "gana la última escritura" es el
comportamiento correcto.

## Qué NO está en la base (y por qué)

- **Las listas de chequeo** (GCCON-F-026, -F-049, …) viven en
  `backend/src/main/resources/listas-chequeo/*.json`. No son datos
  transaccionales: son el texto de un formato institucional que cambia solo
  cuando el SENA publica una versión nueva, y esa versión se integra regenerando
  el JSON. El catálogo se carga al arrancar y el arranque falla si un archivo
  está corrupto o repite un código.
- **La plantilla de las 6 etapas / 21 subetapas** está en `GcconP010Plantilla`,
  por la misma razón. Lo que sí se guarda son las etapas concretas de cada
  contrato, instanciadas desde esa plantilla.
- **Los usuarios de demostración** los crea `DataInitializer` solo en los perfiles
  `dev` y `test`. Ninguna migración inserta ni borra datos.

## Inventario de migraciones

| Archivo | Qué hace |
| --- | --- |
| `V1__create_sicot_schema.sql` | Línea base: nueve tablas, sus restricciones e índices (la décima, `tareas_automatizadas`, llega en `V15`) |
| `V9__add_indices_fecha_alertas_registros.sql` | Índices por fecha para los listados globales |
| `V10__reconcilia_esquema_con_la_linea_base.sql` | Restaura las siete restricciones que faltaban en las bases antiguas |
| `V11__indices_compuestos_tablas_de_crecimiento_libre.sql` | `(contrato_id, fecha DESC)` en `alertas` y `registros` |
| `V12__bloqueo_optimista.sql` | Columna `lock_version` en siete tablas |
| `V13__huella_de_integridad_en_la_firma.sql` | `firma_hash_sha256` y `firmado_por_id` en `documentos` |
| `V14__formato_institucional_del_documento.sql` | `formato_id` en `documentos`: qué formato del catálogo representa cada archivo |
| `V15__motor_de_automatizaciones.sql` | Tabla `tareas_automatizadas` (la cola de ADR-008) y `registros.origen` |
| `V16__resumen_semanal_sin_modelo.sql` | Renombra el tipo de tarea, la regla y la clave de idempotencia del resumen periódico, y rehace su `CHECK`: el motor deja de usar el modelo de IA |
| `V17__fecha_y_lugar_de_captura_de_las_fotos.sql` | Fecha y lugar de captura de las fotos de evidencia (MDL-205) |
| `V18__documentos_formales_los_arma_sicot.sql` | Las cinco subetapas con documento formal dejan de decir que lo genera el Copiloto |
| `V19__version_de_credenciales.sql` | Cambiar la contraseña cierra las sesiones abiertas |
| `V20__proceso_real_del_supervisor.sql` | Los datos que pide el proceso real del supervisor (lista de Alex, 15-10-2026) |
| `V21__solicitud_de_pedido_al_contratista.sql` | La solicitud de pedido al contratista |
| `V22__acuerdo_de_entregas_y_contactos.sql` | Fechas de entrega acordadas, contactos de SST y ambiental, teléfono del contratista |
| `V23__entregas_acordadas_tambien_al_reabrir.sql` | La exigencia del 2.4 también para los cerrados antes de la `V22` |
| `V24__hora_declarada_sin_conexion.sql` | `registros.hecho_sin_conexion_en`: la hora que declara el equipo para lo hecho sin red (ADR-015) |
| `V25__cierre_de_sesion_real.sql` | Tabla `sesiones_cerradas`: cerrar sesión invalida el token en el servidor y no solo en el cliente |
| `V26__quien_actuo_fue_un_agente.sql` | `registros.origen = AGENTE` y `registros.agente`: una acción del servidor MCP deja de ser indistinguible de una de la persona |
| `V27__rastro_de_accesos_seguridad_y_rendimiento.sql` | Tablas `ingresos`, `eventos_de_seguridad` y `muestras_de_rendimiento`: lo que hacía falta para que el informe semanal del servidor no tuviera que inventar nada |
| `V28__contrasena_temporal.sql` | `usuarios.contrasena_temporal`: la contraseña que asigna otra persona hay que cambiarla al entrar |
| `V29__plazo_y_garantias_del_contrato.sql` | `contratos.plazo` y `contratos.fecha_aprobacion_garantias`: dos datos que el acta de inicio trae y que los formatos pedían a mano en cada documento |

El salto de `V1` a `V9` es intencional: las `V1`–`V8` originales se consolidaron
en la `V1` actual y la `V9` se conservó porque ya estaba aplicada en bases
existentes. No falta ninguna migración.

### La consolidación fue una excepción irrepetible

Consolidar migraciones ya aplicadas exige reparar a mano el historial de Flyway
de cada base existente. Eso fue viable en agosto de 2026 porque todas las bases
eran de desarrollo y desechables.

**Sobre una base con datos oficiales no se puede hacer.** Con
`validate-on-migrate=true` y `baseline-on-migrate=false` (ver
`application.properties`, donde ambos están declarados en voz alta justamente
por esto), cambiar el contenido de una migración ya aplicada hace que el backend
**se niegue a arrancar** con `Migration checksum mismatch`, y la única salida es
editar `flyway_schema_history` en producción — sobre datos que no se pueden
volver a generar.

La regla, a partir del primer despliegue real: **una migración aplicada nunca se
edita, se renombra ni se borra.** Todo cambio de esquema es una migración nueva
con el número siguiente, por pequeño que parezca. Si una migración ya desplegada
resulta estar mal, se corrige con otra migración que deshaga o ajuste lo que
hizo, nunca modificando la original.

## El desfase de esquema de agosto de 2026, y cómo no se repite

**Qué pasó.** Al consolidar `V1`–`V8` en la nueva `V1`, esta añadió siete objetos
de integridad que las originales no tenían. Para que las bases existentes no
fallaran la validación de sumas de verificación, se reparó su historial de Flyway
marcando la `V1` nueva como aplicada. Pero el SQL nuevo nunca se ejecutó: esos
siete objetos quedaron ausentes en toda base creada antes de la consolidación.

**Qué se rompió.** El proyecto pasó a tener dos esquemas distintos con el mismo
historial. Una base de desarrollo antigua aceptaba `valor = -1` y dos firmas
activas por usuario; una base creada después las rechazaba. Los defectos que
dependían de eso solo aparecían en las bases nuevas — es decir, en el primer
despliegue de producción. `FirmaElectronicaService` tenía uno exactamente así:
reasignar firma fallaba con un 409 incomprensible sobre PostgreSQL, y en las
pruebas pasaba porque H2 no tiene índices parciales.

**Por qué no se detectó.** Toda la suite corría sobre H2 con
`ddl-auto=create-drop`: Hibernate derivaba el esquema de las propias entidades y
Flyway ni se ejecutaba. Ese montaje es incapaz por construcción de detectar un
desfase — valida el esquema que él mismo acaba de generar.

**Qué lo impide ahora.** Tres controles, en orden de rapidez:

| Control | Dónde | Qué detecta |
| --- | --- | --- |
| `RestriccionesDeEnumEnMigracionesTest` | Cada `mvn test`, sin base | Un enum de Java cuyos valores ya no coinciden con su `CHECK` |
| `EsquemaPostgreSqlIntegrationTest` | CI, con PostgreSQL real | Migraciones y entidades que dejaron de coincidir; restricciones e índices ausentes; que `V10` sepa reparar una base desfasada |
| `ddl-auto=validate` | Arranque de la aplicación | Última red: el backend no arranca sobre un esquema que no entiende |

La segunda se salta sola si no hay base, así que `mvn verify` sigue en verde en
una máquina sin PostgreSQL. En CI el servicio siempre está, así que allí siempre
corre. Para ejecutarla a mano, ver el javadoc de la clase.

## Comparar dos bases

Cuando haga falta confirmar que dos bases (por ejemplo la nativa del `5432` y la
del contenedor en el `5433`) tienen el mismo esquema, esta consulta produce una
firma comparable línea a línea con `diff`:

```sql
SELECT 'COLUMNA  ' || table_name || '.' || column_name || ' ' || data_type
       || ' null=' || is_nullable || ' def=' || COALESCE(column_default, '-')
  FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name <> 'flyway_schema_history'
UNION ALL
SELECT 'RESTRIC  ' || rel.relname || '.' || con.conname || ' ' || pg_get_constraintdef(con.oid)
  FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace n ON n.oid = rel.relnamespace
 WHERE n.nspname = 'public' AND rel.relname <> 'flyway_schema_history'
UNION ALL
SELECT 'INDICE   ' || tablename || '.' || indexname || ' '
       || regexp_replace(indexdef, '^CREATE (UNIQUE )?INDEX \S+ ON \S+ ', '')
  FROM pg_indexes
 WHERE schemaname = 'public' AND tablename <> 'flyway_schema_history'
ORDER BY 1;
```

Consultar los catálogos `pg_constraint` y `pg_indexes` **siempre filtrando por
esquema**: son catálogos de toda la base, no del esquema actual. Una consulta sin
ese filtro encuentra objetos de otros esquemas —por ejemplo el esquema desechable
que crea la prueba de verificación— y da falsos positivos.
