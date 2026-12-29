package co.sena.sicot.service;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * El segundo candado de la firma, sin levantar Spring. Hasta el 29-12-2026
 * solo lo ejercitaban las pruebas de integración, y las pruebas de mutación
 * (perfil {@code mutacion} del pom) mostraron que ninguna prueba unitaria
 * notaba si {@code calcular} devolvía siempre lo mismo, si {@code coincide}
 * decía que sí a todo o si se aceptaba una llave corta.
 */
class FirmaHmacServiceTest {

    /** 32 bytes (0, 1, …, 31): el mínimo que se acepta. */
    private static final String LLAVE_DE_32 = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=";

    /** 31 bytes: uno menos que el mínimo. */
    private static final String LLAVE_DE_31 = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHg==";

    private final FirmaHmacService servicio = new FirmaHmacService(LLAVE_DE_32);

    @Test
    void calculaElHmacSha256DeLosBytesConLaLlave() {
        // Valor de referencia calculado aparte (Python: hmac.new(llave, b"SICOT", sha256)).
        assertThat(servicio.calcular("SICOT".getBytes(StandardCharsets.UTF_8)))
                .isEqualTo("30f0004345e4297a034b919b11e4167788e3090a434c3d931b97c9df468441b9");
    }

    @Test
    void otroContenidoUOtraLlaveDanOtroHmac() {
        byte[] contenido = "acta firmada".getBytes(StandardCharsets.UTF_8);
        byte[] alterado = "acta firmadA".getBytes(StandardCharsets.UTF_8);
        String otraLlave = "AQECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=";

        assertThat(servicio.calcular(contenido)).isNotEqualTo(servicio.calcular(alterado));
        assertThat(new FirmaHmacService(otraLlave).calcular(contenido)).isNotEqualTo(servicio.calcular(contenido));
        assertThat(servicio.calcular(contenido)).isEqualTo(servicio.calcular(contenido.clone()));
    }

    @Test
    void sinContenidoNoHayNadaQueFirmar() {
        assertThat(servicio.calcular(null)).isNull();
    }

    @Test
    void coincideSoloConElMismoValor() {
        String hmac = servicio.calcular("x".getBytes(StandardCharsets.UTF_8));
        assertThat(servicio.coincide(hmac, hmac)).isTrue();
        assertThat(servicio.coincide(hmac, servicio.calcular("y".getBytes(StandardCharsets.UTF_8)))).isFalse();
        assertThat(servicio.coincide(null, hmac)).isFalse();
        assertThat(servicio.coincide(hmac, null)).isFalse();
        assertThat(servicio.coincide(null, null)).isFalse();
    }

    @Test
    void sinLlaveElServidorNoArranca() {
        assertThatThrownBy(() -> new FirmaHmacService(null))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("Falta FIRMA_HMAC_SECRET");
        assertThatThrownBy(() -> new FirmaHmacService("   "))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("Falta FIRMA_HMAC_SECRET");
    }

    @Test
    void unaLlaveQueNoEsBase64NoSirve() {
        assertThatThrownBy(() -> new FirmaHmacService("esto no es base64 !!"))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("no es Base64");
    }

    @Test
    void treintaYDosBytesSirvenYTreintaYUnoNo() {
        assertThatThrownBy(() -> new FirmaHmacService(LLAVE_DE_31))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("31 bytes");
        // Con espacios alrededor (copiada de un editor) también sirve.
        assertThat(new FirmaHmacService("  " + LLAVE_DE_32 + "\n").calcular(new byte[0])).hasSize(64);
    }
}
