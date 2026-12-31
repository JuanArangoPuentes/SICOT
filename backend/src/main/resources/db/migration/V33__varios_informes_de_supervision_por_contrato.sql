-- ═══════════════════════════════════════════════════════════════════════════
-- Varios Informes de Supervisión por contrato, y los datos del contrato que
-- solo se escriben al hacer un documento.
--
-- POR QUÉ. El GCCON-F-031 es periódico: el contrato CO1.PCCNTR.10057820 tiene
-- pagos parciales y su informe 01 cubre del 14/10 al 20/11/2026. SICOT admitía
-- UNO por sub-paso, así que el informe 02 no se podía hacer. El número deja de
-- ser un texto dentro del PDF y pasa a la fila: con él se sabe cuál está
-- firmado, qué borrador se regenera y cuál sigue.
--
-- numero_informe va NULL en los demás documentos y en los informes anteriores a
-- esta versión. Uno firmado sin número cuenta como el 01: solo podía haber uno.
-- No se rellena aquí para que volver a la versión anterior no deje rastro.
--
-- periodo_hasta es hasta dónde llega el informe. Sirve para proponer que el
-- siguiente empiece al otro día: un día sin cubrir entre dos informes es un
-- hueco que Contratación devuelve.
--
-- datos_de_documentos guarda lo que es del CONTRATO y no tiene columna propia:
-- fecha de suscripción, forma de pago, póliza, rubro y el texto de las
-- obligaciones. Hasta ahora quedaba en el navegador, y el supervisor lo volvía
-- a copiar del contrato en cada equipo. Va en JSON porque sus claves son las
-- del catálogo de formatos (PlantillaDocumentoIA), que cambia con cada versión
-- de un formato, y nadie las consulta por separado.
--
-- NO guarda cédulas, cuentas bancarias, correos ni lo que es de un solo periodo
-- (ver PlantillaDocumentoIA.esPersonal y esPorDocumento).
--
-- Solo se añaden columnas y una tabla: la versión anterior de SICOT sigue
-- funcionando si el servidor tiene que volver atrás.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE documentos
    ADD COLUMN numero_informe VARCHAR(3),
    ADD COLUMN periodo_hasta DATE;

COMMENT ON COLUMN documentos.numero_informe IS
    'Número del Informe de Supervisión, con dos cifras («01»). NULL en los demás documentos; un informe sin número cuenta como el 01.';
COMMENT ON COLUMN documentos.periodo_hasta IS
    'Último día del periodo que cubre el Informe de Supervisión, si se dio.';

CREATE TABLE datos_de_documentos (
    id                  BIGSERIAL PRIMARY KEY,
    contrato_id         BIGINT NOT NULL UNIQUE REFERENCES contratos (id) ON DELETE CASCADE,
    contenido           TEXT NOT NULL,
    fecha_actualizacion TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE datos_de_documentos IS
    'Datos del contrato escritos al hacer un documento, para no volver a pedirlos. Sin cédulas ni cuentas.';
COMMENT ON COLUMN datos_de_documentos.contenido IS
    'JSON {"datos": {clave: valor}, "tablas": {clave: [[celda, …]]}} con las claves de PlantillaDocumentoIA.';
