package co.sena.sicot.service;

import org.bouncycastle.asn1.nist.NISTObjectIdentifiers;
import org.bouncycastle.cert.X509CertificateHolder;
import org.bouncycastle.cms.CMSSignedData;
import org.bouncycastle.cms.jcajce.JcaSimpleSignerInfoVerifierBuilder;
import org.bouncycastle.openssl.PEMParser;
import org.bouncycastle.tsp.TSPAlgorithms;
import org.bouncycastle.tsp.TimeStampRequest;
import org.bouncycastle.tsp.TimeStampRequestGenerator;
import org.bouncycastle.tsp.TimeStampResponse;
import org.bouncycastle.tsp.TimeStampToken;
import org.bouncycastle.util.Store;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.StringReader;
import java.math.BigInteger;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.Base64;
import java.util.Collection;
import java.util.Optional;

/**
 * Sello de tiempo RFC 3161 sobre la firma criptográfica de un documento — ver
 * {@code V31__firma_criptografica_y_sello_de_tiempo.sql}.
 *
 * <p>Se le envía a una autoridad de sellado de tiempo (TSA) el SHA-256 de la
 * firma, y ella devuelve un token firmado con la hora en que lo vio. Lo que se
 * sella es la firma y no el documento: la firma ya está atada al documento, y
 * así el token prueba que esa firma existía en ese momento. Se comprueba con
 * OpenSSL: {@code openssl ts -verify -data firma.bin -in sello.tst -token_in -CAfile tsa.pem}.
 *
 * <p><b>Es opcional y nunca rompe una firma.</b> Sin FIRMA_TSA_URL no se pide
 * nada. Si la autoridad no responde a tiempo, responde con error o devuelve un
 * token que no corresponde, {@link #sellar} devuelve vacío y deja la razón en
 * el log: el documento queda firmado, sin sello.
 *
 * <p>Si se configura FIRMA_TSA_CERTIFICADO_ARCHIVO, solo se aceptan tokens
 * firmados por ese certificado. Sin él se comprueba que el token esté bien
 * firmado por el certificado que trae dentro, pero no quién es esa autoridad:
 * por eso conviene configurarlo.
 */
@Service
public class SelloDeTiempoService {

    private static final Logger log = LoggerFactory.getLogger(SelloDeTiempoService.class);

    private static final SecureRandom AZAR = new SecureRandom();

    public record Sello(String tokenBase64, Instant fecha, String autoridad) {
    }

    public enum Estado {
        /** El token es de una autoridad aceptada y sella exactamente esta firma. */
        VALIDO,
        /** Hay token, pero no sella esta firma, no está bien firmado o lo firmó otra autoridad. */
        INVALIDO,
        /** La firma no tiene sello (sin autoridad configurada, o no respondió). */
        SIN_SELLO
    }

    private final ClienteTsa cliente;
    private final URI autoridad;
    private final Duration tiempoDeEspera;
    private final X509CertificateHolder certificadoAceptado;

    public SelloDeTiempoService(ClienteTsa cliente,
                                @Value("${sicot.firma.tsa.url:}") String url,
                                @Value("${sicot.firma.tsa.tiempo-de-espera:PT5S}") Duration tiempoDeEspera,
                                @Value("${sicot.firma.tsa.certificado-archivo:}") String certificadoArchivo) {
        this.cliente = cliente;
        this.autoridad = autoridadValidada(url);
        if (tiempoDeEspera == null || tiempoDeEspera.isNegative() || tiempoDeEspera.isZero()) {
            throw new IllegalStateException("FIRMA_TSA_TIEMPO_DE_ESPERA debe ser positivo (por ejemplo PT5S).");
        }
        this.tiempoDeEspera = tiempoDeEspera;
        this.certificadoAceptado = certificado(certificadoArchivo);
        if (autoridad != null) {
            log.info("Sello de tiempo activo con {} (espera máxima {} ms, {}).", autoridad, tiempoDeEspera.toMillis(),
                    certificadoAceptado == null ? "sin certificado fijado" : "certificado fijado");
        }
    }

    /** Si hay una autoridad configurada. */
    public boolean habilitado() {
        return autoridad != null;
    }

    /**
     * Si se fijó el certificado de la autoridad (FIRMA_TSA_CERTIFICADO_ARCHIVO).
     * Sin él, un sello {@link Estado#VALIDO} solo dice que el token está bien
     * firmado por el certificado que trae dentro, no que lo emitió la autoridad
     * de verdad: cualquiera con acceso de escritura a la base podría guardar un
     * token hecho con un certificado propio y la fecha que quisiera. Quien lea
     * la verificación tiene que saberlo (revisión de seguridad del 23-12-2026).
     */
    public boolean autoridadFijada() {
        return certificadoAceptado != null;
    }

    /**
     * Pide un sello para esta firma. Nunca lanza: cualquier problema con la
     * autoridad se registra en el log y devuelve vacío.
     */
    public Optional<Sello> sellar(byte[] firma) {
        if (autoridad == null || firma == null) {
            return Optional.empty();
        }
        try {
            TimeStampRequestGenerator generador = new TimeStampRequestGenerator();
            generador.setCertReq(true);
            TimeStampRequest peticion = generador.generate(TSPAlgorithms.SHA256, sha256(firma),
                    new BigInteger(64, AZAR));
            TimeStampResponse respuesta = new TimeStampResponse(
                    cliente.enviar(autoridad, peticion.getEncoded(), tiempoDeEspera));
            // validate comprueba que la respuesta contesta ESTA petición (mismo
            // resumen, mismo nonce, certificado pedido) y que la autoridad la
            // concedió; si no, lanza.
            respuesta.validate(peticion);
            TimeStampToken token = respuesta.getTimeStampToken();
            if (token == null) {
                log.warn("La autoridad de sellado {} no concedió el sello: {}", autoridad, respuesta.getStatusString());
                return Optional.empty();
            }
            String codificado = Base64.getEncoder().encodeToString(token.getEncoded());
            // No se guarda un token que luego no verificaría: se comprueba aquí
            // con la misma regla que se usará al verificar el documento.
            if (verificar(firma, codificado) != Estado.VALIDO) {
                log.warn("La autoridad de sellado {} devolvió un token que no verifica; la firma queda sin sello.",
                        autoridad);
                return Optional.empty();
            }
            return Optional.of(new Sello(codificado, token.getTimeStampInfo().getGenTime().toInstant(),
                    autoridad.toString()));
        } catch (IOException | RuntimeException | org.bouncycastle.tsp.TSPException e) {
            log.warn("No se obtuvo sello de tiempo de {}: {}. La firma queda guardada sin sello.",
                    autoridad, e.getMessage());
            return Optional.empty();
        }
    }

    /** Comprueba que el token guardado selle exactamente esta firma y venga de una autoridad aceptada. */
    public Estado verificar(byte[] firma, String tokenBase64) {
        if (tokenBase64 == null) {
            return Estado.SIN_SELLO;
        }
        if (firma == null) {
            return Estado.INVALIDO;
        }
        try {
            TimeStampToken token = new TimeStampToken(new CMSSignedData(Base64.getDecoder().decode(tokenBase64)));
            var info = token.getTimeStampInfo();
            if (!NISTObjectIdentifiers.id_sha256.equals(info.getMessageImprintAlgOID())
                    || !MessageDigest.isEqual(info.getMessageImprintDigest(), sha256(firma))) {
                return Estado.INVALIDO;
            }
            X509CertificateHolder certificado = certificadoDelFirmante(token);
            if (certificado == null) {
                return Estado.INVALIDO;
            }
            if (certificadoAceptado != null && !Arrays.equals(certificado.getEncoded(), certificadoAceptado.getEncoded())) {
                return Estado.INVALIDO;
            }
            // validate comprueba la firma del token con ese certificado, que el
            // certificado estuviera vigente en la hora sellada y que sea un
            // certificado de sellado de tiempo (uso extendido timeStamping).
            token.validate(new JcaSimpleSignerInfoVerifierBuilder()
                    .setProvider(FirmaCriptograficaService.BC).build(certificado));
            return Estado.VALIDO;
        } catch (Exception e) {
            // Token mal formado, firma rota, certificado vencido o sin el uso
            // de sellado: ninguno es un sello que se pueda dar por bueno.
            return Estado.INVALIDO;
        }
    }

    private static X509CertificateHolder certificadoDelFirmante(TimeStampToken token) {
        @SuppressWarnings("unchecked")
        Store<X509CertificateHolder> certificados = token.getCertificates();
        @SuppressWarnings("unchecked")
        Collection<X509CertificateHolder> coincidentes = certificados.getMatches(token.getSID());
        return coincidentes.isEmpty() ? null : coincidentes.iterator().next();
    }

    static byte[] sha256(byte[] datos) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(datos);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("El entorno de ejecución no ofrece SHA-256.", e);
        }
    }

    private static URI autoridadValidada(String url) {
        if (url == null || url.isBlank()) {
            return null;
        }
        URI uri;
        try {
            uri = URI.create(url.strip());
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException("FIRMA_TSA_URL no es una dirección válida: " + url.strip(), e);
        }
        if (!"https".equalsIgnoreCase(uri.getScheme()) && !"http".equalsIgnoreCase(uri.getScheme())
                || uri.getHost() == null) {
            throw new IllegalStateException("FIRMA_TSA_URL debe ser una dirección http(s) completa, por ejemplo "
                    + "https://freetsa.org/tsr. Se recibió: " + url.strip());
        }
        return uri;
    }

    private static X509CertificateHolder certificado(String archivo) {
        if (archivo == null || archivo.isBlank()) {
            return null;
        }
        try (PEMParser lector = new PEMParser(new StringReader(
                Files.readString(Path.of(archivo.strip()), StandardCharsets.US_ASCII)))) {
            if (lector.readObject() instanceof X509CertificateHolder certificado) {
                return certificado;
            }
        } catch (IOException | RuntimeException e) {
            throw new IllegalStateException("No se pudo leer FIRMA_TSA_CERTIFICADO_ARCHIVO (" + archivo.strip()
                    + "): " + e.getMessage(), e);
        }
        throw new IllegalStateException("FIRMA_TSA_CERTIFICADO_ARCHIVO (" + archivo.strip()
                + ") no contiene un certificado PEM.");
    }
}
