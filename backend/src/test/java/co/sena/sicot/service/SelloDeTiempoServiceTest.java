package co.sena.sicot.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SelloDeTiempoServiceTest {

    private static final String AUTORIDAD = "https://tsa.prueba.invalid/tsr";
    private static final byte[] FIRMA = "firma de SICOT".getBytes(StandardCharsets.UTF_8);

    private static SelloDeTiempoService con(TsaSimulada tsa) {
        return new SelloDeTiempoService(tsa, AUTORIDAD, Duration.ofSeconds(2), "");
    }

    @Test
    void sinAutoridadNoSePideNada() {
        TsaSimulada tsa = new TsaSimulada();
        SelloDeTiempoService servicio = new SelloDeTiempoService(tsa, " ", Duration.ofSeconds(5), null);

        assertThat(servicio.habilitado()).isFalse();
        assertThat(servicio.sellar(FIRMA)).isEmpty();
        assertThat(tsa.peticiones()).isZero();
    }

    @Test
    void sellaLaFirmaYElSelloVerifica() {
        TsaSimulada tsa = new TsaSimulada();
        SelloDeTiempoService servicio = con(tsa);
        Instant antes = Instant.now().minusSeconds(1);

        SelloDeTiempoService.Sello sello = servicio.sellar(FIRMA).orElseThrow();

        assertThat(servicio.habilitado()).isTrue();
        assertThat(servicio.autoridadFijada()).isFalse();
        assertThat(sello.autoridad()).isEqualTo(AUTORIDAD);
        assertThat(sello.fecha()).isBetween(antes, Instant.now().plusSeconds(1));
        assertThat(servicio.verificar(FIRMA, sello.tokenBase64())).isEqualTo(SelloDeTiempoService.Estado.VALIDO);
        assertThat(servicio.sellar(null)).isEmpty();
    }

    /** El sello ata la hora a ESTA firma: con otra no vale. */
    @Test
    void elSelloNoValeParaOtraFirma() {
        SelloDeTiempoService servicio = con(new TsaSimulada());
        String token = servicio.sellar(FIRMA).orElseThrow().tokenBase64();

        assertThat(servicio.verificar("otra firma".getBytes(StandardCharsets.UTF_8), token))
                .isEqualTo(SelloDeTiempoService.Estado.INVALIDO);
        assertThat(servicio.verificar(null, token)).isEqualTo(SelloDeTiempoService.Estado.INVALIDO);
        assertThat(servicio.verificar(FIRMA, null)).isEqualTo(SelloDeTiempoService.Estado.SIN_SELLO);
        assertThat(servicio.verificar(FIRMA, "AAAA")).isEqualTo(SelloDeTiempoService.Estado.INVALIDO);
        assertThat(servicio.verificar(FIRMA, "no*es*base64")).isEqualTo(SelloDeTiempoService.Estado.INVALIDO);
    }

    /** Lo que pidió Juan: si la autoridad no responde, la firma sigue y queda sin sello. */
    @Test
    void siLaAutoridadNoRespondeNoHaySelloYNadaLanza() {
        TsaSimulada tsa = new TsaSimulada();
        tsa.modo(TsaSimulada.Modo.CAIDA);

        assertThat(con(tsa).sellar(FIRMA)).isEmpty();
        assertThat(tsa.peticiones()).isEqualTo(1);
    }

    @Test
    void unaRespuestaRechazadaOQueSellaOtraCosaNoSeGuarda() {
        TsaSimulada tsa = new TsaSimulada();
        SelloDeTiempoService servicio = con(tsa);

        tsa.modo(TsaSimulada.Modo.RECHAZA);
        assertThat(servicio.sellar(FIRMA)).isEmpty();

        tsa.modo(TsaSimulada.Modo.OTRO_RESUMEN);
        assertThat(servicio.sellar(FIRMA)).isEmpty();
    }

    @Test
    void unaRespuestaQueNoEsRfc3161NoSeGuarda() {
        SelloDeTiempoService servicio = new SelloDeTiempoService(
                (autoridad, peticion, espera) -> "<html>no soy una autoridad</html>".getBytes(StandardCharsets.UTF_8),
                AUTORIDAD, Duration.ofSeconds(1), "");

        assertThat(servicio.sellar(FIRMA)).isEmpty();
    }

    /** Un token de una autoridad cuyo certificado ya no estaba vigente al sellar no vale. */
    @Test
    void unCertificadoDeAutoridadVencidoNoProduceUnSelloValido() {
        TsaSimulada vencida = new TsaSimulada(Instant.now().minus(30, ChronoUnit.DAYS),
                Instant.now().minus(1, ChronoUnit.DAYS));

        assertThat(con(vencida).sellar(FIRMA)).isEmpty();
    }

    @Test
    void conCertificadoFijadoSoloSeAceptanLosSellosDeEsaAutoridad(@TempDir Path carpeta) throws Exception {
        TsaSimulada buena = new TsaSimulada();
        TsaSimulada otra = new TsaSimulada();
        Path certificado = carpeta.resolve("tsa.pem");
        Files.writeString(certificado, buena.certificadoPem());

        SelloDeTiempoService fijado = new SelloDeTiempoService(buena, AUTORIDAD, Duration.ofSeconds(2),
                certificado.toString());
        String deLaBuena = fijado.sellar(FIRMA).orElseThrow().tokenBase64();
        String deLaOtra = con(otra).sellar(FIRMA).orElseThrow().tokenBase64();

        assertThat(fijado.autoridadFijada()).isTrue();
        assertThat(fijado.verificar(FIRMA, deLaBuena)).isEqualTo(SelloDeTiempoService.Estado.VALIDO);
        assertThat(fijado.verificar(FIRMA, deLaOtra)).isEqualTo(SelloDeTiempoService.Estado.INVALIDO);
        // Y no se guarda un sello de otra autoridad aunque se lo devuelvan.
        assertThat(new SelloDeTiempoService(otra, AUTORIDAD, Duration.ofSeconds(2), certificado.toString())
                .sellar(FIRMA)).isEmpty();
    }

    @Test
    void unaConfiguracionInvalidaDetieneElArranque(@TempDir Path carpeta) throws Exception {
        TsaSimulada tsa = new TsaSimulada();
        assertThatThrownBy(() -> new SelloDeTiempoService(tsa, "ftp://tsa.prueba/tsr", Duration.ofSeconds(1), ""))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("FIRMA_TSA_URL");
        assertThatThrownBy(() -> new SelloDeTiempoService(tsa, "https:///sin-host", Duration.ofSeconds(1), ""))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("FIRMA_TSA_URL");
        assertThatThrownBy(() -> new SelloDeTiempoService(tsa, "https://tsa prueba", Duration.ofSeconds(1), ""))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("FIRMA_TSA_URL");
        assertThatThrownBy(() -> new SelloDeTiempoService(tsa, AUTORIDAD, Duration.ZERO, ""))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("TIEMPO_DE_ESPERA");
        assertThatThrownBy(() -> new SelloDeTiempoService(tsa, AUTORIDAD, null, ""))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("TIEMPO_DE_ESPERA");

        Path sinCertificado = carpeta.resolve("vacio.pem");
        Files.writeString(sinCertificado, ClavesDePrueba.publicaPem(ClavesDePrueba.ec()));
        assertThatThrownBy(() -> new SelloDeTiempoService(tsa, AUTORIDAD, Duration.ofSeconds(1),
                sinCertificado.toString()))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("no contiene un certificado");
        String inexistente = carpeta.resolve("no-existe.pem").toString();
        assertThatThrownBy(() -> new SelloDeTiempoService(tsa, AUTORIDAD, Duration.ofSeconds(1), inexistente))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("FIRMA_TSA_CERTIFICADO_ARCHIVO");
    }

    @Test
    void elTokenGuardadoEsUnTimeStampTokenDerEnBase64() {
        String token = con(new TsaSimulada()).sellar(FIRMA).orElseThrow().tokenBase64();

        // SEQUENCE de ASN.1: lo mismo que lee `openssl ts -reply -token_in`.
        assertThat(Base64.getDecoder().decode(token)[0]).isEqualTo((byte) 0x30);
    }
}
