-- ═══════════════════════════════════════════════════════════════════════════
-- El plazo pactado y la fecha de aprobación de las garantías, en el contrato.
--
-- POR QUÉ. El Informe de Supervisión (GCCON-F-031), el Acta de Recibo
-- (GIL-F-010) y la certificación piden estos dos datos CADA VEZ que se generan,
-- y son la misma respuesta siempre para el mismo contrato: no son datos «de un
-- documento» (no están en PlantillaDocumentoIA.POR_DOCUMENTO, que es la lista
-- de los que a propósito no se arrastran de un informe al siguiente).
--
-- Y SICOT ya los tiene delante: los dos vienen en el Acta de Inicio, que lee al
-- registrar el contrato. Lo que faltaba era dónde guardarlos.
--
-- EL PLAZO NO SE DEDUCE DE LAS FECHAS. RedactorDeDocumentos.plazo() solo lo
-- deduce cuando la diferencia entre inicio y fin es un número exacto de meses,
-- y con razón: un plazo pactado de «dos meses» no siempre coincide con la
-- diferencia de fechas, y SICOT no debe afirmar un plazo que no conoce. Por eso
-- hace falta la columna: para lo pactado, no para lo calculado.
--
-- Las dos NULL y sin valor por omisión: un contrato que ya existe no tiene por
-- qué tenerlas, y los documentos siguen comportándose como hasta ahora
-- —escriben el plazo deducido, o dejan el dato pendiente— mientras estén
-- vacías. Solo se añaden columnas, así que la versión anterior de SICOT sigue
-- funcionando con ellas si el servidor tiene que volver atrás.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE contratos
    ADD COLUMN plazo VARCHAR(100),
    ADD COLUMN fecha_aprobacion_garantias DATE;

COMMENT ON COLUMN contratos.plazo IS
    'Plazo pactado, tal como lo escribe el contrato: «Tres (03) meses». No se deduce de las fechas.';
COMMENT ON COLUMN contratos.fecha_aprobacion_garantias IS
    'Fecha en que la entidad aprobó las garantías constituidas por el contratista.';
