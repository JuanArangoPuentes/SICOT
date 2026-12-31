package co.sena.sicot.dto.documento;

import java.util.List;
import java.util.Map;

/**
 * Lo que ya se escribió del contrato al hacer documentos anteriores, para
 * ofrecerlo escrito en el siguiente. Las claves son las de
 * {@code GET /api/ia/plantillas}.
 *
 * @param datos  valor por clave de campo (fecha de suscripción, forma de pago,
 *               póliza, rubro…). Nunca cédulas, cuentas ni correos.
 * @param tablas filas por clave de tabla, solo con las columnas que son del
 *               contrato; lo hecho en un periodo va vacío.
 */
public record DatosDeDocumentosResponse(Map<String, String> datos, Map<String, List<List<String>>> tablas) {
}
