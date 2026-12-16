package co.sena.sicot.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.InvalidKeyException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import java.util.HexFormat;

/**
 * Calcula el HMAC-SHA256 de los bytes de un documento, con una llave que vive
 * solo en el entorno del servidor.
 *
 * <p>Es el segundo candado de la huella de la firma — ver
 * {@code V30__hmac_de_la_firma.sql} para el problema que resuelve frente a
 * {@link HuellaDeDocumento} (SHA-256 sin llave, que cualquiera con acceso de
 * escritura a la fila puede recalcular). Sin la llave, nadie puede fabricar
 * un HMAC válido para un contenido que no sea el que de verdad se firmó.
 */
@Service
public class FirmaHmacService {

    private static final String ALGORITMO = "HmacSHA256";

    /** Igual que en JwtService: HMAC-SHA256 exige al menos tantos bytes de llave como de salida. */
    private static final int MINIMO_BYTES = 32;

    private final SecretKeySpec llave;

    public FirmaHmacService(@Value("${sicot.security.firma-hmac-secret}") String secreto) {
        this.llave = new SecretKeySpec(claveValidada(secreto), ALGORITMO);
    }

    /**
     * Convierte la propiedad en bytes de llave, o detiene el arranque.
     *
     * <p>Mismo razonamiento que {@code JwtService.claveValidada}: el perfil por
     * defecto es "prod" y no trae ningún secreto de conveniencia, así que
     * arrancar sin FIRMA_HMAC_SECRET se detiene aquí con un mensaje explícito,
     * en vez de firmar documentos con una llave publicada en el repositorio o
     * —peor— sin ningún candado adicional sobre firma_hash_sha256.
     */
    private static byte[] claveValidada(String secreto) {
        if (secreto == null || secreto.isBlank()) {
            throw new IllegalStateException("""
                    Falta FIRMA_HMAC_SECRET. El backend no arranca sin una llave propia para el HMAC de las firmas.

                    Genere una y póngala en el .env del despliegue:
                      openssl rand -base64 48

                    (Sólo los perfiles "dev" y "test" traen un valor de conveniencia, y ese \
                    valor está publicado en este repositorio: no sirve para un despliegue real.)""");
        }
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(secreto.trim());
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException(
                    "FIRMA_HMAC_SECRET no es Base64 válido. Genérelo con: openssl rand -base64 48", e);
        }
        if (bytes.length < MINIMO_BYTES) {
            throw new IllegalStateException(
                    "FIRMA_HMAC_SECRET decodifica a " + bytes.length + " bytes y HMAC-SHA256 exige al menos "
                            + MINIMO_BYTES + ". Genérelo con: openssl rand -base64 48");
        }
        return bytes;
    }

    /**
     * @param contenido bytes del archivo; {@code null} devuelve {@code null}
     *                  (un documento sin contenido no tiene nada que firmar).
     */
    public String calcular(byte[] contenido) {
        if (contenido == null) {
            return null;
        }
        try {
            Mac mac = Mac.getInstance(ALGORITMO);
            mac.init(llave);
            return HexFormat.of().formatHex(mac.doFinal(contenido));
        } catch (NoSuchAlgorithmException | InvalidKeyException e) {
            // HmacSHA256 es obligatorio en toda implementación de la plataforma
            // Java. Si falta o la llave no es válida para el algoritmo, el
            // entorno de ejecución está roto de una forma que no tiene sentido
            // intentar manejar aquí.
            throw new IllegalStateException("El entorno de ejecución no ofrece " + ALGORITMO + ".", e);
        }
    }

    /** Comparación en tiempo constante — mismo motivo que {@link HuellaDeDocumento#coincide}. */
    public boolean coincide(String registrado, String actual) {
        if (registrado == null || actual == null) {
            return false;
        }
        return MessageDigest.isEqual(
                registrado.getBytes(StandardCharsets.UTF_8),
                actual.getBytes(StandardCharsets.UTF_8));
    }
}
