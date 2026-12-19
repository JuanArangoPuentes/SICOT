package co.sena.sicot.dto.documento;

import co.sena.sicot.service.FirmaCriptograficaService;
import co.sena.sicot.service.SelloDeTiempoService;

import java.time.Instant;

/**
 * Resultado de comprobar que un documento firmado no cambió desde que se firmó.
 *
 * <p>Se devuelve también en la cabecera {@code X-SICOT-Integridad} de la
 * descarga, para que un script de auditoría pueda comprobarlo sin una segunda
 * petición.
 */
public record VerificacionIntegridadResponse(
        Long documentoId,
        String nombre,
        Estado estado,
        /** Huella guardada en el momento de firmar. {@code null} si no aplica. */
        String hashRegistrado,
        /** Huella recalculada ahora sobre los bytes almacenados. */
        String hashActual,
        String firmaId,
        Instant fechaFirma,
        String firmadoPorNombre,
        /** Explicación en lenguaje llano, lista para mostrarse al funcionario. */
        String mensaje,
        /**
         * Firma criptográfica de SICOT: si corresponde al contenido actual y si
         * la clave es de SICOT. Ver V31__firma_criptografica_y_sello_de_tiempo.sql.
         */
        FirmaCriptograficaService.Estado firmaCriptografica,
        /** SHA256withECDSA o SHA256withRSA; {@code null} sin firma criptográfica. */
        String firmaAlgoritmo,
        /** La firma en Base64, para comprobarla fuera de SICOT con OpenSSL. */
        String firma,
        /** Clave pública con la que se firmó (SubjectPublicKeyInfo DER en Base64). */
        String clavePublica,
        /** SHA-256 en hexadecimal de esa clave pública. */
        String huellaClave,
        /** Sello de tiempo RFC 3161 sobre la firma. */
        SelloDeTiempoService.Estado selloDeTiempo,
        /** Fecha y hora que certifica la autoridad; {@code null} sin sello. */
        Instant selloFecha,
        /** Autoridad que emitió el sello. */
        String selloAutoridad,
        /** Token del sello (TimeStampToken DER en Base64), para comprobarlo fuera de SICOT. */
        String selloToken
) {

    public enum Estado {
        /** Firmado y los bytes coinciden con la huella registrada. */
        INTEGRO,
        /** Firmado pero los bytes actuales NO coinciden: el documento cambió. */
        ALTERADO,
        /** Sin firmar: no hay nada que verificar todavía. */
        SIN_FIRMA,
        /**
         * Firmado antes de que existiera la columna de huella. No se puede
         * afirmar ni negar la integridad, y se dice así en vez de asumir lo
         * conveniente.
         */
        NO_VERIFICABLE
    }
}
