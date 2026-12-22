package co.sena.sicot.service;

import co.sena.sicot.dto.documento.VerificacionIntegridadResponse;
import co.sena.sicot.entity.Contrato;
import co.sena.sicot.entity.Documento;
import co.sena.sicot.exception.BusinessException;
import co.sena.sicot.ia.EstampaDeFirma;
import co.sena.sicot.repository.DocumentoRepository;
import co.sena.sicot.repository.FirmaElectronicaRepository;
import co.sena.sicot.repository.FormatoDocumentalRepository;
import co.sena.sicot.repository.SubetapaRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

/**
 * Los bordes de {@link DocumentoService} que las pruebas de integración no
 * recorren: los nombres y archivos que se rechazan antes de leer nada, el sello
 * de tiempo que no puede convertir una firma hecha en un error, y la
 * verificación de integridad de los documentos firmados antes del HMAC
 * (MDL-149).
 */
class DocumentoServiceBordesTest {

    private final DocumentoRepository documentos = mock(DocumentoRepository.class);
    private final ContratoService contratos = mock(ContratoService.class);
    private final ArchivoValidator validador = mock(ArchivoValidator.class);
    private final FirmaHmacService hmac = mock(FirmaHmacService.class);
    private final FirmaCriptograficaService cripto = mock(FirmaCriptograficaService.class);
    private final SelloDeTiempoService sello = mock(SelloDeTiempoService.class);
    private DocumentoService servicio;

    @BeforeEach
    void construir() {
        servicio = new DocumentoService(documentos, contratos, mock(SubetapaRepository.class),
                mock(FirmaElectronicaRepository.class), mock(FormatoDocumentalRepository.class),
                mock(RegistroService.class), validador, mock(LectorDeCaptura.class), mock(EstampaDeFirma.class),
                hmac, cripto, sello);
        given(contratos.buscar(1L)).willReturn(new Contrato());
    }

    @Nested
    @DisplayName("subir: lo que se rechaza antes de leer el archivo")
    class Subir {

        private final MockMultipartFile vacio =
                new MockMultipartFile("archivo", "acta.pdf", "application/pdf", new byte[0]);

        @Test
        @DisplayName("sin nombre ni archivo, pide el nombre")
        void sinNombreNiArchivo() {
            assertThatThrownBy(() -> servicio.subir(1L, null, null, "  ", null))
                    .isInstanceOf(BusinessException.class)
                    .hasMessage("El nombre del documento es obligatorio.");
        }

        @Test
        @DisplayName("sin nombre escrito toma el del archivo, y un archivo vacío no se carga")
        void sinNombreTomaElDelArchivo() {
            assertThatThrownBy(() -> servicio.subir(1L, null, null, null, vacio))
                    .isInstanceOf(BusinessException.class)
                    .hasMessage("Debe seleccionar un archivo para cargar.");
            verifyNoInteractions(validador);
        }

        @Test
        @DisplayName("un nombre que llegó en otra codificación, o con caracteres de control, se rechaza")
        void unNombreDanado() {
            for (String nombre : new String[] {"Informe de supervisi\uFFFDn", "Acta\u0007 de inicio"}) {
                assertThatThrownBy(() -> servicio.subir(1L, null, null, nombre, vacio))
                        .as(nombre)
                        .isInstanceOf(BusinessException.class)
                        .hasMessage("El nombre del documento tiene caracteres no válidos; escríbalo de nuevo.");
            }
        }
    }

    @Nested
    @DisplayName("sellarFirma: nunca convierte una firma hecha en un error")
    class SellarFirma {

        private final String firma = Base64.getEncoder().encodeToString("firma".getBytes(StandardCharsets.UTF_8));

        @Test
        @DisplayName("sin autoridad de sellado configurada, no sella ni consulta nada")
        void sinAutoridad() {
            assertThat(servicio.sellarFirma(7L)).isFalse();
            verifyNoInteractions(documentos);
        }

        @Test
        @DisplayName("sin firma criptográfica guardada, no hay nada que sellar")
        void sinFirma() {
            given(sello.habilitado()).willReturn(true);

            assertThat(servicio.sellarFirma(7L)).isFalse();
            verify(sello, never()).sellar(any());
        }

        @Test
        @DisplayName("con el sello guardado dice que quedó sellado")
        void sellaYGuarda() {
            given(sello.habilitado()).willReturn(true);
            given(documentos.firmaCriptograficaDe(7L)).willReturn(firma);
            Instant fecha = Instant.parse("2026-12-22T15:00:00Z");
            given(sello.sellar(any())).willReturn(Optional.of(new SelloDeTiempoService.Sello("TOKEN", fecha, "TSA")));
            given(documentos.guardarSelloDeTiempo(7L, "TOKEN", fecha, "TSA")).willReturn(1);

            assertThat(servicio.sellarFirma(7L)).isTrue();
        }

        @Test
        @DisplayName("si guardar el sello falla, lo registra y devuelve falso sin lanzar")
        void unFalloAlGuardarNoLanza() {
            given(sello.habilitado()).willReturn(true);
            given(documentos.firmaCriptograficaDe(7L)).willReturn(firma);
            given(sello.sellar(any())).willReturn(Optional.of(new SelloDeTiempoService.Sello("TOKEN",
                    Instant.now(), "TSA")));
            given(documentos.guardarSelloDeTiempo(eq(7L), anyString(), any(), anyString()))
                    .willThrow(new IllegalStateException("conexión perdida"));

            assertThat(servicio.sellarFirma(7L)).isFalse();
        }
    }

    @Nested
    @DisplayName("estadoDelSello")
    class EstadoDelSello {

        @Test
        @DisplayName("sin sello guardado dice SIN_SELLO sin consultar a la autoridad")
        void sinSello() {
            assertThat(servicio.estadoDelSello(new Documento())).isEqualTo(SelloDeTiempoService.Estado.SIN_SELLO);
            verifyNoInteractions(sello);
        }

        @Test
        @DisplayName("una firma guardada que no es Base64 hace inválido el sello")
        void firmaIlegible() {
            Documento d = new Documento();
            d.setFirmaSelloTiempo("TOKEN");
            d.setFirmaCripto("esto no es base64 %%%");

            assertThat(servicio.estadoDelSello(d)).isEqualTo(SelloDeTiempoService.Estado.INVALIDO);
        }

        @Test
        @DisplayName("con sello y sin firma criptográfica, la autoridad decide")
        void selloSinFirma() {
            Documento d = new Documento();
            d.setFirmaSelloTiempo("TOKEN");
            given(sello.verificar(null, "TOKEN")).willReturn(SelloDeTiempoService.Estado.INVALIDO);

            assertThat(servicio.estadoDelSello(d)).isEqualTo(SelloDeTiempoService.Estado.INVALIDO);
        }
    }

    @Nested
    @DisplayName("estadoDeIntegridad de un documento firmado antes del HMAC")
    class IntegridadSinHmac {

        private final byte[] contenido = "%PDF-1.7 contenido firmado".getBytes(StandardCharsets.UTF_8);

        private Documento firmado(String huella) {
            Documento d = new Documento();
            d.setFirmaId("FIRMA-1");
            d.setContenido(contenido);
            d.setFirmaHashSha256(huella);
            return d;
        }

        @Test
        @DisplayName("sin firma no hay nada que verificar")
        void sinFirma() {
            assertThat(servicio.estadoDeIntegridad(new Documento()))
                    .isEqualTo(VerificacionIntegridadResponse.Estado.SIN_FIRMA);
        }

        @Test
        @DisplayName("con la huella SHA-256 de entonces: íntegro si coincide, alterado si no")
        void conLaHuellaDeEntonces() {
            assertThat(servicio.estadoDeIntegridad(firmado(HuellaDeDocumento.calcular(contenido))))
                    .isEqualTo(VerificacionIntegridadResponse.Estado.INTEGRO);
            assertThat(servicio.estadoDeIntegridad(firmado(HuellaDeDocumento.calcular("otro".getBytes()))))
                    .isEqualTo(VerificacionIntegridadResponse.Estado.ALTERADO);
            verify(hmac, never()).calcular(any());
        }

        @Test
        @DisplayName("sin HMAC ni huella no se puede verificar, y se dice")
        void sinNadaConQueComparar() {
            assertThat(servicio.estadoDeIntegridad(firmado(null)))
                    .isEqualTo(VerificacionIntegridadResponse.Estado.NO_VERIFICABLE);
        }

        @Test
        @DisplayName("una firma criptográfica que no corresponde a los bytes es alteración")
        void firmaCriptograficaInvalida() {
            given(cripto.verificar(any(), any(), any(), any(), any()))
                    .willReturn(FirmaCriptograficaService.Estado.INVALIDA);

            assertThat(servicio.estadoDeIntegridad(firmado(HuellaDeDocumento.calcular(contenido))))
                    .isEqualTo(VerificacionIntegridadResponse.Estado.ALTERADO);
        }
    }
}
