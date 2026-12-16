-- ═══════════════════════════════════════════════════════════════════════════
-- HMAC con llave propia para la huella de la firma.
--
-- EL PROBLEMA QUE RESUELVE
-- ------------------------
-- firma_hash_sha256 (V13) detecta que los bytes de un documento cambiaron
-- después de firmado, pero SIN LLAVE: cualquiera que pueda escribir en esta
-- misma tabla puede alterar `contenido` y recalcular el SHA-256 correcto
-- para el contenido nuevo, y la verificación seguiría diciendo íntegro. Eso
-- protege de un error o una restauración mal hecha, pero no de alguien con
-- acceso de escritura a la base (una cuenta de administrador comprometida,
-- una inyección SQL, un DBA deshonesto) que quiera forjar o alterar una
-- firma sin que se note.
--
-- CÓMO FUNCIONA
-- -------------
-- Al firmar se calcula además un HMAC-SHA256 del mismo contenido, con una
-- llave (FIRMA_HMAC_SECRET) que vive SOLO en el entorno del servidor, nunca
-- en la base de datos ni en este repositorio (ver FirmaHmacService). Quien
-- solo tiene acceso de escritura a esta tabla no puede fabricar un HMAC
-- válido para un contenido alterado, aunque conozca el algoritmo completo:
-- sin la llave, no hay forma de reproducirlo.
--
-- Esto no reemplaza firma_hash_sha256: esa columna sigue siendo la huella
-- pública, la que se muestra al supervisor y la que cualquiera puede
-- recalcular para verificar a mano (ese es su propósito). El HMAC es un
-- segundo candado, interno, que endurece la MISMA verificación cuando está
-- disponible, sin cambiar lo que se le muestra a nadie.
--
-- LOS DOCUMENTOS YA FIRMADOS SE QUEDAN EN NULL, A PROPÓSITO
-- --------------------------------------------------------
-- Igual que en V13: rellenar esta columna para firmas anteriores con el HMAC
-- del contenido de HOY sería una mentira (describiría los bytes actuales, no
-- los que había al firmar) y, peor aún, no demuestra nada si esos bytes ya
-- fueron alterados antes de esta migración. Se dejan en NULL; la
-- verificación sigue apoyándose solo en firma_hash_sha256 para esas firmas,
-- exactamente como hacía antes de este cambio.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE documentos
    ADD COLUMN IF NOT EXISTS firma_hmac_sha256 VARCHAR(64);

-- Mismo formato que firma_hash_sha256: hexadecimal en minúsculas, 64
-- caracteres. HMAC-SHA256 produce una salida del mismo tamaño que SHA-256.
ALTER TABLE documentos
    DROP CONSTRAINT IF EXISTS ck_documentos_firma_hmac;
ALTER TABLE documentos
    ADD CONSTRAINT ck_documentos_firma_hmac
    CHECK (firma_hmac_sha256 IS NULL OR firma_hmac_sha256 ~ '^[0-9a-f]{64}$');
