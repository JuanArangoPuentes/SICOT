-- ═══════════════════════════════════════════════════════════════════════════
-- Lo que hacía falta para poder informar sin inventar
--
-- POR QUÉ EXISTEN ESTAS TRES TABLAS
-- ---------------------------------
-- Se pidió un informe semanal del estado del servidor que diga, entre otras
-- cosas, «desde qué dispositivos se entró a SICOT, cuánto tiempo, y si el
-- servidor estuvo lento». Al ir a escribirlo apareció el problema de fondo:
-- ESOS DATOS NO SE GUARDABAN EN NINGUNA PARTE.
--
--   - La bitácora (`registros`) guarda QUÉ se hizo, QUIÉN y CUÁNDO. No desde
--     dónde, ni con qué, ni cuánto duró la sesión.
--   - Los intentos fallidos de acceso los contaba `LoginAttemptService` EN
--     MEMORIA, para bloquear durante quince minutos. Un reinicio del backend
--     los borraba, así que no se podía decir cuántos hubo en una semana.
--   - El rendimiento lo publicaba Micrometer para que alguien lo mirara EN ESE
--     INSTANTE. Nadie lo guardaba, así que la pregunta «¿estuvo lento el
--     martes?» no tenía respuesta posible.
--
-- Un informe con esos datos habría tenido que inventarlos, y un informe que
-- inventa es peor que no tener informe: se actúa sobre él.
--
-- LO QUE ESTO CUESTA, DICHO AQUÍ
-- ------------------------------
-- Guardar la IP y el dispositivo de cada ingreso es tratar DATOS PERSONALES
-- (Ley 1581 de 2012). No es un efecto secundario: es el propósito. Por eso:
--
--   - El plazo de conservación es UNA variable, `sicot.vigilancia.retencion-dias`,
--     y la purga corre sola. El valor por omisión son 90 días; cambiarlo es una
--     decisión del Centro, no del código.
--   - El dispositivo se guarda como ETIQUETA GRUESA («Windows · Chrome»), no
--     como la cabecera User-Agent completa. Sirve para el informe y no sirve
--     para identificar un equipo concreto entre varios iguales.
--   - La IP se guarda tal cual porque sin ella un acceso no autorizado no se
--     puede investigar, que es justo para lo que se pidió esto.
--
-- NINGUNA DE LAS TRES ES CAMINO CRÍTICO
-- -------------------------------------
-- Si escribir en ellas falla, la petición de la persona NO puede fallar por
-- eso: entrar a SICOT no depende de que su rastro se guarde. El código que las
-- escribe traga sus propias excepciones y las deja en el log. Es lo contrario
-- de lo que se hace con `registros`, que sí es parte de la operación.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. Quién entró, desde dónde, con qué y cuánto tiempo ────────────────────
CREATE TABLE ingresos (
    id           BIGSERIAL    PRIMARY KEY,

    -- ON DELETE CASCADE, igual que `sesiones_cerradas`: la fila no significa
    -- nada sin la cuenta. SICOT no borra usuarios (no hay endpoint que lo
    -- haga: se desactivan con `activo=false`), así que en la práctica esto no
    -- se dispara; está por corrección, no por costumbre.
    usuario_id   BIGINT       NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,

    -- El `jti` del token que abrió la sesión (V25). Es lo que permite CERRAR
    -- esta fila cuando la persona cierra sesión de verdad, en vez de dejarla
    -- abierta para siempre. Nulo solo para tokens emitidos antes de V25.
    jti          VARCHAR(64),

    -- IPv4 o IPv6. 45 caracteres es el máximo de una IPv6 con zona.
    origen       VARCHAR(45),

    -- Con qué se entró, en grueso. Ver `ClienteDeAcceso`.
    cliente      VARCHAR(20)  NOT NULL,

    -- Etiqueta legible para el informe: «Windows · Chrome», «Android · app de
    -- SICOT». Nunca el User-Agent completo.
    dispositivo  VARCHAR(80),

    inicio       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    -- LA COLUMNA QUE HACE HONESTO EL «CUÁNTO TIEMPO».
    --
    -- La duración NO se calcula con `fin`, y el motivo importa: si una persona
    -- entra, trabaja diez minutos y cierra el portátil sin pulsar «cerrar
    -- sesión», su token caduca ocho horas después. Usar esa caducidad como fin
    -- diría «estuvo ocho horas», que es falso y además es el número que más
    -- fácilmente se cuela en un informe.
    --
    -- Esta columna la refresca el filtro JWT con la última petición que de
    -- verdad llegó, y no en cada una: solo cuando han pasado unos minutos
    -- desde la última anotada (ver `RastroDeIngresos`). Así una sesión cuesta
    -- unas pocas escrituras por hora en lugar de una por clic, y la duración
    -- que sale es «tiempo con actividad», con esa granularidad. El informe lo
    -- dice con esas palabras.
    ultima_actividad TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Cuándo y por qué se cerró. Nulo mientras siga abierta.
    fin          TIMESTAMPTZ,
    motivo_fin   VARCHAR(20),

    CONSTRAINT ck_ingresos_cliente CHECK (
        cliente IN ('NAVEGADOR', 'ESCRITORIO', 'ANDROID', 'AGENTE', 'DESCONOCIDO')),

    -- Sin `motivo_fin IS NULL OR` delante, y a propósito: un CHECK solo falla
    -- cuando su expresión da FALSO, y `NULL IN (...)` da UNKNOWN, que pasa. Así
    -- una sesión abierta (motivo nulo) es válida igual, y de paso la
    -- restricción queda en la forma que reconoce
    -- RestriccionesDeEnumEnMigracionesTest, el guardián que comprueba que cada
    -- enum guardado como texto liste en la base exactamente los valores del
    -- enum de Java. Con la otra forma el guardián no la veía.
    CONSTRAINT ck_ingresos_motivo_fin CHECK (
        motivo_fin IN ('CIERRE', 'CADUCIDAD', 'REVOCACION')),

    -- Las dos columnas del cierre van juntas o no van: una fila con `fin` y sin
    -- motivo no se puede explicar en un informe, y una con motivo y sin fecha
    -- no se puede ordenar.
    CONSTRAINT ck_ingresos_cierre_completo CHECK (
        (fin IS NULL AND motivo_fin IS NULL) OR (fin IS NOT NULL AND motivo_fin IS NOT NULL))
);

-- Único y parcial: un `jti` identifica UNA sesión, y dos filas con el mismo
-- serían dos duraciones para la misma. Parcial porque los tokens de antes de
-- V25 no lo tienen y varios nulos no pueden chocar entre sí.
CREATE UNIQUE INDEX ux_ingresos_jti ON ingresos (jti) WHERE jti IS NOT NULL;

-- El informe pregunta siempre «qué pasó en estos siete días».
CREATE INDEX idx_ingresos_inicio ON ingresos (inicio);

-- Y una revisión pregunta «qué hizo esta cuenta», con lo más reciente arriba.
CREATE INDEX idx_ingresos_usuario_inicio ON ingresos (usuario_id, inicio DESC);

-- Para el cierre de las abandonadas, que busca exactamente estas.
CREATE INDEX idx_ingresos_abiertos ON ingresos (ultima_actividad) WHERE fin IS NULL;

-- ── 2. Lo que no debería haber pasado ───────────────────────────────────────
CREATE TABLE eventos_de_seguridad (
    id          BIGSERIAL    PRIMARY KEY,

    tipo        VARCHAR(30)  NOT NULL,
    gravedad    VARCHAR(12)  NOT NULL,

    origen      VARCHAR(45),

    -- El correo con el que se INTENTÓ entrar. Puede no existir como cuenta
    -- —eso es precisamente lo interesante de un rociado de contraseñas— así
    -- que es texto y no una clave ajena.
    correo      VARCHAR(255),

    -- La cuenta, cuando se sabe cuál es. ON DELETE SET NULL y no CASCADE: el
    -- rastro de un hecho de seguridad no se borra porque la cuenta se vaya. Es
    -- el mismo criterio que `registros.usuario_id`.
    usuario_id  BIGINT       REFERENCES usuarios (id) ON DELETE SET NULL,

    detalle     TEXT,

    -- CUÁNTAS VECES, y es la columna que impide que esta tabla sea un ataque.
    --
    -- Dos de los tipos que se detectan —un token no válido y una petición mal
    -- formada— los puede provocar CUALQUIERA SIN AUTENTICARSE, tan rápido como
    -- quiera: basta enviar basura al puerto. Con una fila por evento, llenar el
    -- disco del servidor del Centro costaría unos minutos, y la tabla que
    -- existe para detectar ataques sería el ataque.
    --
    -- Por eso los hechos INFORMATIVOS no se escriben uno por uno: se cuentan en
    -- memoria por tipo y origen y se vuelcan cada pocos minutos como UNA fila
    -- con el total en esta columna (ver `VigilanciaDeSeguridad`). El conteo
    -- sigue siendo exacto —el informe suma `veces`, no filas— y el número de
    -- filas queda acotado.
    --
    -- Los de gravedad SOSPECHA o GRAVE sí van de uno en uno, con `veces = 1`:
    -- son pocos por construcción (el límite de intentos los acota) y cada uno
    -- interesa por separado, con su hora y su detalle.
    veces       INTEGER      NOT NULL DEFAULT 1,

    fecha       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    CONSTRAINT ck_eventos_seguridad_tipo CHECK (
        tipo IN ('INTENTO_FALLIDO', 'BLOQUEO_POR_INTENTOS', 'CUENTA_INACTIVA',
                 'ACCESO_DENEGADO', 'TOKEN_RECHAZADO', 'PETICION_MALFORMADA',
                 'INTEGRIDAD_COMPROMETIDA')),

    CONSTRAINT ck_eventos_seguridad_gravedad CHECK (
        gravedad IN ('INFORMATIVA', 'SOSPECHA', 'GRAVE')),

    CONSTRAINT ck_eventos_seguridad_veces CHECK (veces >= 1)
);

-- LAS DOS COLUMNAS DE ENUM LLEVAN CHECK, y la primera versión de esta migración
-- dejaba `tipo` sin él «porque los tipos van a crecer y cada uno obligaría a una
-- migración». Era una excepción de conveniencia y el proyecto ya tiene decidido
-- lo contrario: RestriccionesDeEnumEnMigracionesTest exige que cada enum
-- guardado como texto liste en la base exactamente los valores del enum de Java,
-- y la V26 hizo justo ese trabajo —tirar y recrear `ck_registros_origen`— para
-- añadir UN valor. Si esa regla vale para la bitácora, vale aquí.
--
-- Añadir un tipo de detección nuevo, entonces, son dos cosas: el valor en el
-- enum de Java y una migración que recree esta restricción. Está dicho aquí para
-- que no sorprenda.

CREATE INDEX idx_eventos_seguridad_fecha ON eventos_de_seguridad (fecha);
CREATE INDEX idx_eventos_seguridad_tipo_fecha ON eventos_de_seguridad (tipo, fecha);

-- Para «¿qué más intentó esta dirección?», que es la primera pregunta cuando
-- algo aparece en el informe.
CREATE INDEX idx_eventos_seguridad_origen ON eventos_de_seguridad (origen, fecha)
    WHERE origen IS NOT NULL;

-- ── 3. Si estuvo lento, cuándo ──────────────────────────────────────────────
CREATE TABLE muestras_de_rendimiento (
    id                   BIGSERIAL    PRIMARY KEY,

    momento              TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    -- Lo ocurrido DESDE LA MUESTRA ANTERIOR, no acumulado desde el arranque.
    -- Un acumulado obliga a quien lea a restar, y se vuelve inservible en
    -- cuanto el proceso se reinicia a mitad de la semana.
    peticiones           BIGINT,
    peticiones_con_error BIGINT,

    -- Las dos que responden «¿estuvo lento?». La media dice cómo iba en
    -- general; el máximo, si alguien se quedó esperando. Hacen falta las dos:
    -- una media sana esconde perfectamente una petición de treinta segundos.
    duracion_media_ms    INTEGER,
    duracion_maxima_ms   INTEGER,

    -- Instantáneos, no del intervalo.
    heap_usado_mb        INTEGER,
    heap_maximo_mb       INTEGER,
    hilos                INTEGER,

    -- NULO cuando la muestra anterior no es comparable: al arrancar, y después
    -- de un reinicio (los contadores de Micrometer vuelven a cero, y restar
    -- daría negativo o un número enorme). Preferible un hueco honesto en la
    -- serie a un dato falso en el informe.
    comparable           BOOLEAN      NOT NULL DEFAULT TRUE
);

CREATE INDEX idx_muestras_rendimiento_momento ON muestras_de_rendimiento (momento);
