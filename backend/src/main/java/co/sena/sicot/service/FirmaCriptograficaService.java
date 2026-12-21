package co.sena.sicot.service;

import org.bouncycastle.asn1.pkcs.PrivateKeyInfo;
import org.bouncycastle.jce.provider.BouncyCastleProvider;
import org.bouncycastle.openssl.PEMEncryptedKeyPair;
import org.bouncycastle.openssl.PEMKeyPair;
import org.bouncycastle.openssl.PEMParser;
import org.bouncycastle.openssl.jcajce.JcaPEMKeyConverter;
import org.bouncycastle.pkcs.PKCS8EncryptedPrivateKeyInfo;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.io.StringReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.Signature;
import java.security.interfaces.RSAPrivateCrtKey;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.RSAPublicKeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Firma criptográfica de SICOT sobre los documentos que se firman — ver
 * {@code V31__firma_criptografica_y_sello_de_tiempo.sql}.
 *
 * <p>SICOT tiene un par de claves (EC o RSA). Al firmar un documento se firman
 * sus bytes con la clave privada; cualquiera que tenga la clave pública lo
 * comprueba con OpenSSL, sin SICOT:
 * <pre>openssl dgst -sha256 -verify publica.pem -signature firma.bin documento.pdf</pre>
 *
 * <p><b>Es opcional.</b> Sin clave configurada el backend arranca igual, avisa
 * en el log y los documentos se firman como antes (huella y HMAC), sin firma
 * criptográfica. Una clave configurada pero ilegible, en cambio, detiene el
 * arranque: quien la configuró espera que se use, y firmar en silencio sin
 * ella sería peor que no arrancar.
 *
 * <p>No es una firma digital certificada: la clave no la emite una entidad de
 * certificación acreditada. Prueba que el documento salió de SICOT y no
 * cambió, no la identidad jurídica de quien firmó.
 */
@Service
public class FirmaCriptograficaService {

    private static final Logger log = LoggerFactory.getLogger(FirmaCriptograficaService.class);

    /** Solo se usa para leer claves; no se registra como proveedor global. */
    static final BouncyCastleProvider BC = new BouncyCastleProvider();

    static final String ECDSA = "SHA256withECDSA";
    static final String RSA = "SHA256withRSA";

    /** Algoritmo de firma → algoritmo de la clave. Lo que no está aquí no se acepta al verificar. */
    private static final Map<String, String> ALGORITMOS = Map.of(ECDSA, "EC", RSA, "RSA");

    /** Por debajo de esto una clave RSA ya no se considera segura (NIST SP 800-131A). */
    private static final int MINIMO_BITS_RSA = 2048;

    /** Lo que se guarda en la fila del documento. */
    public record Firma(String firmaBase64, String algoritmo, String clavePublicaBase64, String huellaClave) {
    }

    public enum Estado {
        /** La firma corresponde al contenido actual y la clave es de SICOT. */
        VALIDA,
        /** La firma no corresponde al contenido actual, o la fila está incompleta o dañada. */
        INVALIDA,
        /**
         * La firma corresponde al contenido, pero con una clave que este
         * servidor no reconoce como suya: puede ser una clave anterior que
         * nadie declaró en FIRMA_CLAVES_ANTERIORES, o una firma fabricada con
         * otra clave por alguien con acceso a la base.
         */
        CLAVE_NO_RECONOCIDA,
        /** Firmado sin firma criptográfica (antes de esta función, o sin clave configurada). */
        SIN_FIRMA
    }

    private final PrivateKey privada;
    private final String algoritmo;
    private final String clavePublicaBase64;
    private final String huellaPropia;
    private final Set<String> reconocidas;

    public FirmaCriptograficaService(
            @Value("${sicot.firma.clave-privada:}") String clavePrivada,
            @Value("${sicot.firma.clave-privada-archivo:}") String archivo,
            @Value("${sicot.firma.claves-anteriores:}") String clavesAnteriores) {
        KeyPair par = cargar(clavePrivada, archivo);
        Set<String> conocidas = new LinkedHashSet<>(huellas(clavesAnteriores));
        if (par == null) {
            this.privada = null;
            this.algoritmo = null;
            this.clavePublicaBase64 = null;
            this.huellaPropia = null;
            log.warn("FIRMA CRIPTOGRÁFICA APAGADA: no hay FIRMA_CLAVE_PRIVADA_ARCHIVO ni FIRMA_CLAVE_PRIVADA. "
                    + "Los documentos se siguen firmando con huella y HMAC, pero sin firma de SICOT que un "
                    + "tercero pueda comprobar. Ver docs/operacion/FIRMA_CRIPTOGRAFICA.md.");
        } else {
            this.privada = par.getPrivate();
            this.algoritmo = "EC".equals(privada.getAlgorithm()) ? ECDSA : RSA;
            this.clavePublicaBase64 = Base64.getEncoder().encodeToString(par.getPublic().getEncoded());
            this.huellaPropia = huellaDe(par.getPublic().getEncoded());
            conocidas.add(huellaPropia);
        }
        this.reconocidas = Set.copyOf(conocidas);
        if (privada != null) {
            comprobarQueFirma();
            log.info("Firma criptográfica de SICOT activa: {} con la clave de huella {}.", algoritmo, huellaPropia);
        }
    }

    /** Si hay clave configurada: sin ella {@link #firmar} no firma nada. */
    public boolean habilitada() {
        return privada != null;
    }

    /** Huella SHA-256 (hex) de la clave pública activa, o {@code null} si no hay clave. */
    public String huellaClavePropia() {
        return huellaPropia;
    }

    /**
     * Firma los bytes con la clave de SICOT.
     *
     * @return vacío si no hay clave configurada o no hay contenido.
     */
    public Optional<Firma> firmar(byte[] contenido) {
        if (privada == null || contenido == null) {
            return Optional.empty();
        }
        try {
            Signature firmador = Signature.getInstance(algoritmo);
            firmador.initSign(privada);
            firmador.update(contenido);
            String firma = Base64.getEncoder().encodeToString(firmador.sign());
            return Optional.of(new Firma(firma, algoritmo, clavePublicaBase64, huellaPropia));
        } catch (GeneralSecurityException e) {
            // La clave se probó al arrancar (comprobarQueFirma): si ahora falla,
            // el entorno está roto. Se detiene la firma entera en vez de dejar un
            // documento firmado sin la firma que el servidor dice tener activa.
            throw new IllegalStateException("No se pudo firmar con la clave de SICOT: " + e.getMessage(), e);
        }
    }

    /**
     * Comprueba la firma guardada contra el contenido actual.
     *
     * <p>Usa la clave pública guardada en la fila, no la activa: así una firma
     * sigue verificando después de rotar la clave. Que esa clave sea de SICOT
     * lo dice su huella, que se compara con la clave activa y con las
     * declaradas en FIRMA_CLAVES_ANTERIORES.
     */
    public Estado verificar(byte[] contenido, String firmaBase64, String algoritmoFirma,
                            String clavePublicaGuardada, String huellaGuardada) {
        if (firmaBase64 == null) {
            return Estado.SIN_FIRMA;
        }
        String algoritmoClave = algoritmoFirma == null ? null : ALGORITMOS.get(algoritmoFirma);
        if (contenido == null || algoritmoClave == null || clavePublicaGuardada == null || huellaGuardada == null) {
            return Estado.INVALIDA;
        }
        try {
            byte[] spki = Base64.getDecoder().decode(clavePublicaGuardada);
            // La huella guardada tiene que ser la de la clave guardada: si no,
            // alguien cambió una de las dos y la fila ya no dice la verdad.
            String huellaReal = huellaDe(spki);
            if (!MessageDigest.isEqual(huellaReal.getBytes(StandardCharsets.US_ASCII),
                    huellaGuardada.getBytes(StandardCharsets.US_ASCII))) {
                return Estado.INVALIDA;
            }
            PublicKey clave = KeyFactory.getInstance(algoritmoClave).generatePublic(new X509EncodedKeySpec(spki));
            Signature verificador = Signature.getInstance(algoritmoFirma);
            verificador.initVerify(clave);
            verificador.update(contenido);
            if (!verificador.verify(Base64.getDecoder().decode(firmaBase64))) {
                return Estado.INVALIDA;
            }
            return reconocidas.contains(huellaReal) ? Estado.VALIDA : Estado.CLAVE_NO_RECONOCIDA;
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            // Base64 roto, clave que no es del algoritmo declarado, firma con
            // formato inválido: nada de eso es una firma que corresponda.
            return Estado.INVALIDA;
        }
    }

    /** SHA-256 en hexadecimal minúsculo de una clave pública codificada (SubjectPublicKeyInfo DER). */
    static String huellaDe(byte[] spki) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(spki));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("El entorno de ejecución no ofrece SHA-256.", e);
        }
    }

    // ── Carga de la clave ──────────────────────────────────────────────────

    /**
     * Lee la clave privada de la configuración, o {@code null} si no hay.
     *
     * <p>El archivo tiene prioridad: es la forma recomendada (un volumen de
     * solo lectura o un secreto de Docker), porque una clave PEM de varias
     * líneas no cabe bien en un .env. La variable acepta el PEM tal cual o en
     * Base64 de una sola línea ({@code base64 -w0 clave.pem}).
     */
    static KeyPair cargar(String texto, String archivo) {
        String contenido;
        if (archivo != null && !archivo.isBlank()) {
            try {
                contenido = Files.readString(Path.of(archivo.strip()), StandardCharsets.US_ASCII);
            } catch (IOException | RuntimeException e) {
                throw new IllegalStateException("No se pudo leer FIRMA_CLAVE_PRIVADA_ARCHIVO (" + archivo.strip()
                        + "): " + e.getMessage() + ". Revise la ruta y que el usuario del backend pueda leerla.", e);
            }
        } else if (texto != null && !texto.isBlank()) {
            contenido = texto;
        } else {
            return null;
        }
        return parPara(contenido.strip());
    }

    private static KeyPair parPara(String contenido) {
        String pem = contenido;
        if (!pem.startsWith("-----BEGIN")) {
            byte[] decodificado;
            try {
                decodificado = Base64.getMimeDecoder().decode(pem);
            } catch (IllegalArgumentException e) {
                throw new IllegalStateException(MENSAJE_FORMATO, e);
            }
            String comoTexto = new String(decodificado, StandardCharsets.US_ASCII).strip();
            if (comoTexto.startsWith("-----BEGIN")) {
                pem = comoTexto;
            } else {
                return completar(desdePkcs8(decodificado));
            }
        }
        Object leido;
        try (PEMParser lector = new PEMParser(new StringReader(pem))) {
            leido = lector.readObject();
        } catch (IOException | RuntimeException e) {
            throw new IllegalStateException(MENSAJE_FORMATO, e);
        }
        if (leido instanceof PEMEncryptedKeyPair || leido instanceof PKCS8EncryptedPrivateKeyInfo) {
            throw new IllegalStateException("La clave privada de firma está cifrada con contraseña y SICOT no la "
                    + "puede abrir sin intervención. Guárdela sin contraseña en un archivo que solo lea el backend: "
                    + "openssl pkey -in cifrada.pem -out clave.pem");
        }
        JcaPEMKeyConverter conversor = new JcaPEMKeyConverter().setProvider(BC);
        try {
            if (leido instanceof PEMKeyPair par) {
                // getKeyPair y no getPrivateKey(getPrivateKeyInfo()): en el
                // formato tradicional de OpenSSL los parámetros de la curva
                // pueden venir solo con la parte pública.
                return completar(par.getPublicKeyInfo() != null
                        ? conversor.getKeyPair(par).getPrivate()
                        : conversor.getPrivateKey(par.getPrivateKeyInfo()));
            }
            if (leido instanceof PrivateKeyInfo info) {
                return completar(conversor.getPrivateKey(info));
            }
        } catch (IOException e) {
            throw new IllegalStateException(MENSAJE_FORMATO, e);
        }
        throw new IllegalStateException(MENSAJE_FORMATO);
    }

    private static final String MENSAJE_FORMATO = """
            La clave privada de firma no es una clave PEM válida. Genere una con:
              openssl ecparam -name prime256v1 -genkey -noout | openssl pkcs8 -topk8 -nocrypt -out clave.pem
            y apunte FIRMA_CLAVE_PRIVADA_ARCHIVO a ese archivo (ver docs/operacion/FIRMA_CRIPTOGRAFICA.md).""";

    private static PrivateKey desdePkcs8(byte[] der) {
        for (String tipo : new String[] {"EC", "RSA"}) {
            try {
                return KeyFactory.getInstance(tipo, BC).generatePrivate(new PKCS8EncodedKeySpec(der));
            } catch (GeneralSecurityException e) {
                // Se prueba el siguiente tipo.
            }
        }
        throw new IllegalStateException(MENSAJE_FORMATO);
    }

    /**
     * Pasa la clave a la implementación estándar de Java y deriva su pública:
     * la clave privada es todo lo que se configura, y la pública sale de ella.
     */
    private static KeyPair completar(PrivateKey leida) {
        try {
            String tipo = leida.getAlgorithm().toUpperCase(Locale.ROOT);
            if ("ECDSA".equals(tipo)) {
                tipo = "EC";
            }
            if ("EC".equals(tipo)) {
                var bc = (org.bouncycastle.jce.interfaces.ECPrivateKey)
                        KeyFactory.getInstance("EC", BC).generatePrivate(new PKCS8EncodedKeySpec(leida.getEncoded()));
                var parametros = bc.getParameters();
                var punto = parametros.getG().multiply(bc.getD()).normalize();
                PublicKey publicaBc = KeyFactory.getInstance("EC", BC).generatePublic(
                        new org.bouncycastle.jce.spec.ECPublicKeySpec(punto, parametros));
                KeyFactory estandar = KeyFactory.getInstance("EC");
                return new KeyPair(
                        estandar.generatePublic(new X509EncodedKeySpec(publicaBc.getEncoded())),
                        estandar.generatePrivate(new PKCS8EncodedKeySpec(leida.getEncoded())));
            }
            if ("RSA".equals(tipo)) {
                KeyFactory estandar = KeyFactory.getInstance("RSA");
                PrivateKey privada = estandar.generatePrivate(new PKCS8EncodedKeySpec(leida.getEncoded()));
                if (!(privada instanceof RSAPrivateCrtKey crt)) {
                    throw new IllegalStateException("La clave RSA de firma no trae el exponente público. "
                            + "Expórtela completa: openssl pkcs8 -topk8 -nocrypt -in clave.pem -out completa.pem");
                }
                RSAPublicKey publica = (RSAPublicKey) estandar.generatePublic(
                        new RSAPublicKeySpec(crt.getModulus(), crt.getPublicExponent()));
                if (publica.getModulus().bitLength() < MINIMO_BITS_RSA) {
                    throw new IllegalStateException("La clave RSA de firma tiene " + publica.getModulus().bitLength()
                            + " bits y SICOT exige al menos " + MINIMO_BITS_RSA + ".");
                }
                return new KeyPair(publica, privada);
            }
            throw new IllegalStateException("La clave de firma es de tipo " + leida.getAlgorithm()
                    + "; SICOT solo firma con claves EC (P-256 recomendada) o RSA.");
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(MENSAJE_FORMATO, e);
        }
    }

    /** Huellas de claves anteriores, separadas por comas, espacios o saltos de línea. */
    private static Set<String> huellas(String lista) {
        Set<String> resultado = new LinkedHashSet<>();
        if (lista == null || lista.isBlank()) {
            return resultado;
        }
        for (String parte : lista.split("[,\\s]+")) {
            String huella = parte.strip().toLowerCase(Locale.ROOT);
            if (huella.isEmpty()) {
                continue;
            }
            if (!huella.matches("[0-9a-f]{64}")) {
                throw new IllegalStateException("FIRMA_CLAVES_ANTERIORES tiene un valor que no es una huella SHA-256 "
                        + "en hexadecimal (64 caracteres): «" + parte.strip() + "». Ver docs/operacion/FIRMA_CRIPTOGRAFICA.md.");
            }
            resultado.add(huella);
        }
        return resultado;
    }

    /** Firma y verifica algo al arrancar: una clave que no firma se descubre aquí, no al primer documento. */
    private void comprobarQueFirma() {
        byte[] prueba = "SICOT".getBytes(StandardCharsets.US_ASCII);
        Firma firma = firmar(prueba).orElseThrow();
        if (verificar(prueba, firma.firmaBase64(), firma.algoritmo(), firma.clavePublicaBase64(),
                firma.huellaClave()) != Estado.VALIDA) {
            throw new IllegalStateException("La clave de firma configurada no produce firmas que verifiquen.");
        }
    }
}
