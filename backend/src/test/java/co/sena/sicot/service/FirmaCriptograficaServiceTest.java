package co.sena.sicot.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyPair;
import java.security.Signature;
import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class FirmaCriptograficaServiceTest {

    private static final byte[] DOCUMENTO = "%PDF-1.7 acta de inicio".getBytes(StandardCharsets.UTF_8);

    private static FirmaCriptograficaService con(String pem) {
        return new FirmaCriptograficaService(pem, "", "");
    }

    private static FirmaCriptograficaService.Estado verificar(FirmaCriptograficaService servicio, byte[] contenido,
                                                              FirmaCriptograficaService.Firma f) {
        return servicio.verificar(contenido, f.firmaBase64(), f.algoritmo(), f.clavePublicaBase64(), f.huellaClave());
    }

    @Test
    void sinClaveArrancaPeroNoFirma() {
        FirmaCriptograficaService servicio = new FirmaCriptograficaService("", "  ", null);

        assertThat(servicio.habilitada()).isFalse();
        assertThat(servicio.huellaClavePropia()).isNull();
        assertThat(servicio.firmar(DOCUMENTO)).isEmpty();
        assertThat(servicio.verificar(DOCUMENTO, null, null, null, null))
                .isEqualTo(FirmaCriptograficaService.Estado.SIN_FIRMA);
    }

    @Test
    void unaClaveEcFirmaYLaFirmaVerificaContraElContenido() {
        KeyPair par = ClavesDePrueba.ec();
        FirmaCriptograficaService servicio = con(ClavesDePrueba.pkcs8Pem(par));

        FirmaCriptograficaService.Firma firma = servicio.firmar(DOCUMENTO).orElseThrow();

        assertThat(servicio.habilitada()).isTrue();
        assertThat(firma.algoritmo()).isEqualTo("SHA256withECDSA");
        assertThat(firma.clavePublicaBase64())
                .isEqualTo(Base64.getEncoder().encodeToString(par.getPublic().getEncoded()));
        assertThat(firma.huellaClave()).matches("[0-9a-f]{64}").isEqualTo(servicio.huellaClavePropia());
        assertThat(verificar(servicio, DOCUMENTO, firma)).isEqualTo(FirmaCriptograficaService.Estado.VALIDA);
        assertThat(servicio.firmar(null)).isEmpty();
    }

    /**
     * La promesa hacia afuera: la firma la comprueba cualquiera con la clave
     * pública y la API estándar, sin nada de SICOT. Es lo mismo que hace
     * {@code openssl dgst -sha256 -verify}.
     */
    @Test
    void laFirmaLaCompruebaUnTerceroConLaClavePublicaYNadaDeSicot() throws Exception {
        KeyPair par = ClavesDePrueba.ec();
        FirmaCriptograficaService.Firma firma = con(ClavesDePrueba.pkcs8Pem(par)).firmar(DOCUMENTO).orElseThrow();

        Signature tercero = Signature.getInstance("SHA256withECDSA");
        tercero.initVerify(par.getPublic());
        tercero.update(DOCUMENTO);

        assertThat(tercero.verify(Base64.getDecoder().decode(firma.firmaBase64()))).isTrue();
    }

    @Test
    void unByteDistintoInvalidaLaFirma() {
        FirmaCriptograficaService servicio = con(ClavesDePrueba.pkcs8Pem(ClavesDePrueba.ec()));
        FirmaCriptograficaService.Firma firma = servicio.firmar(DOCUMENTO).orElseThrow();
        byte[] alterado = DOCUMENTO.clone();
        alterado[alterado.length - 1] ^= 1;

        assertThat(verificar(servicio, alterado, firma)).isEqualTo(FirmaCriptograficaService.Estado.INVALIDA);
    }

    /**
     * Alguien con acceso a la base cambia el contenido y lo vuelve a firmar con
     * su propia clave, guardando su clave pública en la fila: la firma
     * corresponde, pero la clave no es de SICOT, y eso es lo que se dice.
     */
    @Test
    void unaFirmaHechaConOtraClaveNoSeDaPorDeSicot() {
        FirmaCriptograficaService sicot = con(ClavesDePrueba.pkcs8Pem(ClavesDePrueba.ec()));
        FirmaCriptograficaService.Firma ajena = con(ClavesDePrueba.pkcs8Pem(ClavesDePrueba.ec()))
                .firmar(DOCUMENTO).orElseThrow();

        assertThat(verificar(sicot, DOCUMENTO, ajena)).isEqualTo(FirmaCriptograficaService.Estado.CLAVE_NO_RECONOCIDA);
        // Sin clave configurada el servidor no reconoce ninguna como suya.
        assertThat(verificar(new FirmaCriptograficaService("", "", ""), DOCUMENTO, ajena))
                .isEqualTo(FirmaCriptograficaService.Estado.CLAVE_NO_RECONOCIDA);
    }

    /** Tras rotar la clave, las firmas de la anterior siguen contando si se declara su huella. */
    @Test
    void lasFirmasDeUnaClaveAnteriorDeclaradaSiguenSiendoDeSicot() {
        FirmaCriptograficaService anterior = con(ClavesDePrueba.pkcs8Pem(ClavesDePrueba.ec()));
        FirmaCriptograficaService.Firma vieja = anterior.firmar(DOCUMENTO).orElseThrow();

        FirmaCriptograficaService nueva = new FirmaCriptograficaService(
                ClavesDePrueba.pkcs8Pem(ClavesDePrueba.ec()), "",
                " " + anterior.huellaClavePropia().toUpperCase() + ",\n");

        assertThat(verificar(nueva, DOCUMENTO, vieja)).isEqualTo(FirmaCriptograficaService.Estado.VALIDA);
    }

    @Test
    void unaFilaManipuladaOIncompletaNoVerifica() {
        FirmaCriptograficaService servicio = con(ClavesDePrueba.pkcs8Pem(ClavesDePrueba.ec()));
        FirmaCriptograficaService.Firma f = servicio.firmar(DOCUMENTO).orElseThrow();
        String otraClave = Base64.getEncoder().encodeToString(ClavesDePrueba.ec().getPublic().getEncoded());

        // La huella no es la de la clave guardada.
        assertThat(servicio.verificar(DOCUMENTO, f.firmaBase64(), f.algoritmo(), otraClave, f.huellaClave()))
                .isEqualTo(FirmaCriptograficaService.Estado.INVALIDA);
        // Algoritmo fuera de la lista.
        assertThat(servicio.verificar(DOCUMENTO, f.firmaBase64(), "MD5withRSA", f.clavePublicaBase64(),
                f.huellaClave())).isEqualTo(FirmaCriptograficaService.Estado.INVALIDA);
        // Algoritmo que no es el de la clave.
        assertThat(servicio.verificar(DOCUMENTO, f.firmaBase64(), "SHA256withRSA", f.clavePublicaBase64(),
                f.huellaClave())).isEqualTo(FirmaCriptograficaService.Estado.INVALIDA);
        // Base64 roto.
        assertThat(servicio.verificar(DOCUMENTO, "no*es*base64", f.algoritmo(), f.clavePublicaBase64(),
                f.huellaClave())).isEqualTo(FirmaCriptograficaService.Estado.INVALIDA);
        // Firma con formato inválido.
        assertThat(servicio.verificar(DOCUMENTO, "AAAA", f.algoritmo(), f.clavePublicaBase64(), f.huellaClave()))
                .isEqualTo(FirmaCriptograficaService.Estado.INVALIDA);
        // Piezas que faltan.
        assertThat(servicio.verificar(DOCUMENTO, f.firmaBase64(), null, f.clavePublicaBase64(), f.huellaClave()))
                .isEqualTo(FirmaCriptograficaService.Estado.INVALIDA);
        assertThat(servicio.verificar(DOCUMENTO, f.firmaBase64(), f.algoritmo(), null, f.huellaClave()))
                .isEqualTo(FirmaCriptograficaService.Estado.INVALIDA);
        assertThat(servicio.verificar(DOCUMENTO, f.firmaBase64(), f.algoritmo(), f.clavePublicaBase64(), null))
                .isEqualTo(FirmaCriptograficaService.Estado.INVALIDA);
        assertThat(servicio.verificar(null, f.firmaBase64(), f.algoritmo(), f.clavePublicaBase64(), f.huellaClave()))
                .isEqualTo(FirmaCriptograficaService.Estado.INVALIDA);
    }

    @Test
    void aceptaElFormatoTradicionalDeOpenSslYElPemEnBase64DeUnaLinea() {
        KeyPair par = ClavesDePrueba.ec();
        String huella = FirmaCriptograficaService.huellaDe(par.getPublic().getEncoded());

        assertThat(con(ClavesDePrueba.tradicionalPem(par)).huellaClavePropia()).isEqualTo(huella);
        String enUnaLinea = Base64.getEncoder().encodeToString(
                ClavesDePrueba.pkcs8Pem(par).getBytes(StandardCharsets.US_ASCII));
        assertThat(con(enUnaLinea).huellaClavePropia()).isEqualTo(huella);
        String derEnBase64 = Base64.getEncoder().encodeToString(par.getPrivate().getEncoded());
        assertThat(con(derEnBase64).huellaClavePropia()).isEqualTo(huella);
    }

    @Test
    void leeLaClaveDeUnArchivoQueTienePrioridadSobreLaVariable(@TempDir Path carpeta) throws Exception {
        KeyPair delArchivo = ClavesDePrueba.ec();
        Path archivo = carpeta.resolve("clave.pem");
        Files.writeString(archivo, ClavesDePrueba.pkcs8Pem(delArchivo));

        FirmaCriptograficaService servicio = new FirmaCriptograficaService(
                ClavesDePrueba.pkcs8Pem(ClavesDePrueba.ec()), archivo.toString(), "");

        assertThat(servicio.huellaClavePropia())
                .isEqualTo(FirmaCriptograficaService.huellaDe(delArchivo.getPublic().getEncoded()));
    }

    @Test
    void unaClaveRsaDeAlMenos2048BitsFirmaConSha256WithRsa() {
        KeyPair par = ClavesDePrueba.rsa(2048);
        FirmaCriptograficaService servicio = con(ClavesDePrueba.pkcs8Pem(par));
        FirmaCriptograficaService.Firma firma = servicio.firmar(DOCUMENTO).orElseThrow();

        assertThat(firma.algoritmo()).isEqualTo("SHA256withRSA");
        assertThat(verificar(servicio, DOCUMENTO, firma)).isEqualTo(FirmaCriptograficaService.Estado.VALIDA);
        assertThat(con(ClavesDePrueba.tradicionalPem(par)).huellaClavePropia()).isEqualTo(servicio.huellaClavePropia());
    }

    @Test
    void unaClaveRsaCortaDetieneElArranque() {
        assertThatThrownBy(() -> con(ClavesDePrueba.pkcs8Pem(ClavesDePrueba.rsa(1024))))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("2048");
    }

    /** Una clave Ed25519 o DSA se puede generar sin querer con openssl; el mensaje dice qué tipos sirven (MDL-149). */
    @Test
    void unaClaveDeOtroTipoDetieneElArranqueYDiceCualesSirven() throws Exception {
        java.security.KeyPairGenerator ed = java.security.KeyPairGenerator.getInstance("Ed25519");
        assertThatThrownBy(() -> con(ClavesDePrueba.pkcs8Pem(ed.generateKeyPair())))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("solo firma con claves EC (P-256 recomendada) o RSA");
    }

    /** Configurada pero inservible: mejor no arrancar que firmar en silencio sin ella. */
    @Test
    void unaClaveConfiguradaPeroInservibleDetieneElArranqueConUnMensajeQueDiceQueHacer(@TempDir Path carpeta) {
        assertThatThrownBy(() -> con(ClavesDePrueba.pkcs8CifradoPem(ClavesDePrueba.ec())))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("cifrada");
        // Cabecera armada por partes para que el escáner de secretos no la tome por una clave real.
        String pemRoto = "-----BEGIN " + "PRIVATE KEY-----\nAAAA\n-----END " + "PRIVATE KEY-----";
        assertThatThrownBy(() -> con(pemRoto))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("openssl");
        assertThatThrownBy(() -> con(ClavesDePrueba.publicaPem(ClavesDePrueba.ec())))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("no es una clave PEM válida");
        assertThatThrownBy(() -> con("esto no es una clave"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("no es una clave PEM válida");
        assertThatThrownBy(() -> con(Base64.getEncoder().encodeToString("basura".getBytes(StandardCharsets.UTF_8))))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("no es una clave PEM válida");
        String inexistente = carpeta.resolve("no-existe.pem").toString();
        assertThatThrownBy(() -> new FirmaCriptograficaService("", inexistente, ""))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("FIRMA_CLAVE_PRIVADA_ARCHIVO");
    }

    @Test
    void unaHuellaAnteriorMalEscritaDetieneElArranque() {
        assertThatThrownBy(() -> new FirmaCriptograficaService("", "", "abc123"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("FIRMA_CLAVES_ANTERIORES");
    }
}
