-- ═══════════════════════════════════════════════════════════════════════════
-- Firma criptográfica de SICOT y sello de tiempo RFC 3161.
--
-- EL PROBLEMA QUE RESUELVE
-- ------------------------
-- Con V13 y V30 una firma de SICOT prueba que los bytes no cambiaron, pero
-- solo frente a SICOT mismo: la huella SHA-256 la recalcula cualquiera (y por
-- eso cualquiera con acceso a la fila la puede rehacer), y el HMAC de V30 solo
-- lo puede comprobar quien tiene la llave secreta, es decir, el propio
-- servidor. Ninguno de los dos le sirve a un tercero (un auditor, una
-- veeduría, un juez) para comprobar por su cuenta que el documento salió de
-- SICOT y en qué momento.
--
-- CÓMO FUNCIONA
-- -------------
-- 1. Firma criptográfica. SICOT tiene un par de claves (EC P-256 o RSA). Al
--    firmar un documento, firma sus bytes con la clave PRIVADA, que vive solo
--    en el servidor (FIRMA_CLAVE_PRIVADA_ARCHIVO o FIRMA_CLAVE_PRIVADA, nunca
--    en la base ni en el repositorio). Cualquiera con la clave PÚBLICA puede
--    comprobar, con OpenSSL y sin SICOT, que el documento no cambió y que lo
--    firmó la clave de SICOT. Se guarda la clave pública junto a la firma para
--    que una firma siga verificando aunque la clave se rote; la huella de esa
--    clave dice si es una que SICOT reconoce como suya.
-- 2. Sello de tiempo. La firma se envía a una autoridad de sellado de tiempo
--    (TSA, RFC 3161, p. ej. freeTSA), que devuelve un token firmado por ella
--    con la fecha y hora en que vio esa firma. Así el momento de la firma lo
--    certifica un tercero, no el reloj del servidor. Es opcional: si el TSA no
--    responde, la firma se guarda igual y queda sin sello.
--
-- LO QUE NO ES
-- ------------
-- No es una firma digital certificada (Ley 527 de 1999, Decreto 2364 de 2012):
-- la clave de SICOT no la emite una entidad de certificación acreditada ante
-- la ONAC. Prueba que el documento salió de SICOT y no cambió, no la identidad
-- jurídica de la persona que firmó. Ver docs/operacion/FIRMA_CRIPTOGRAFICA.md.
--
-- LOS DOCUMENTOS YA FIRMADOS SE QUEDAN EN NULL, A PROPÓSITO
-- --------------------------------------------------------
-- Mismo motivo que V13 y V30: firmar hoy el contenido de un documento firmado
-- antes afirmaría algo que nadie comprobó en su momento. Esas firmas siguen
-- verificándose exactamente como antes (HMAC o SHA-256) y aparecen sin firma
-- criptográfica.
-- ═══════════════════════════════════════════════════════════════════════════

-- Firma en Base64 (DER para ECDSA, PKCS#1 v1.5 para RSA): la misma que
-- acepta `openssl dgst -sha256 -verify`.
ALTER TABLE documentos
    ADD COLUMN IF NOT EXISTS firma_cripto TEXT;

-- Nombre JCA del algoritmo: SHA256withECDSA o SHA256withRSA.
ALTER TABLE documentos
    ADD COLUMN IF NOT EXISTS firma_cripto_algoritmo VARCHAR(40);

-- Clave pública con la que se firmó, en Base64 (SubjectPublicKeyInfo DER).
ALTER TABLE documentos
    ADD COLUMN IF NOT EXISTS firma_cripto_clave_publica TEXT;

-- SHA-256 de esa clave pública, en hexadecimal: es lo que se compara con las
-- claves que SICOT reconoce como suyas.
ALTER TABLE documentos
    ADD COLUMN IF NOT EXISTS firma_cripto_huella_clave VARCHAR(64);

-- Token de sello de tiempo RFC 3161 (TimeStampToken DER) en Base64, la fecha
-- que certifica la autoridad y la dirección de la autoridad que lo emitió.
ALTER TABLE documentos
    ADD COLUMN IF NOT EXISTS firma_sello_tiempo TEXT;

ALTER TABLE documentos
    ADD COLUMN IF NOT EXISTS firma_sello_fecha TIMESTAMP WITH TIME ZONE;

ALTER TABLE documentos
    ADD COLUMN IF NOT EXISTS firma_sello_tsa VARCHAR(500);

ALTER TABLE documentos
    DROP CONSTRAINT IF EXISTS ck_documentos_firma_cripto_huella;
ALTER TABLE documentos
    ADD CONSTRAINT ck_documentos_firma_cripto_huella
    CHECK (firma_cripto_huella_clave IS NULL OR firma_cripto_huella_clave ~ '^[0-9a-f]{64}$');

-- Las tres piezas de la firma van juntas: una firma sin su algoritmo o sin su
-- clave pública no se puede comprobar, y una a medias es peor que ninguna.
ALTER TABLE documentos
    DROP CONSTRAINT IF EXISTS ck_documentos_firma_cripto_completa;
ALTER TABLE documentos
    ADD CONSTRAINT ck_documentos_firma_cripto_completa
    CHECK ((firma_cripto IS NULL AND firma_cripto_algoritmo IS NULL
                AND firma_cripto_clave_publica IS NULL AND firma_cripto_huella_clave IS NULL)
        OR (firma_cripto IS NOT NULL AND firma_cripto_algoritmo IS NOT NULL
                AND firma_cripto_clave_publica IS NOT NULL AND firma_cripto_huella_clave IS NOT NULL));

-- Un sello de tiempo solo tiene sentido sobre una firma criptográfica.
ALTER TABLE documentos
    DROP CONSTRAINT IF EXISTS ck_documentos_sello_con_firma;
ALTER TABLE documentos
    ADD CONSTRAINT ck_documentos_sello_con_firma
    CHECK (firma_sello_tiempo IS NULL OR firma_cripto IS NOT NULL);
