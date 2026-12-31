package co.sena.sicot.ia;

import co.sena.sicot.dto.documento.DocumentoGeneradoResponse;
import co.sena.sicot.dto.ia.GenerarDocumentoRequest;
import co.sena.sicot.entity.Usuario;
import co.sena.sicot.exception.BusinessException;
import co.sena.sicot.exception.ResourceNotFoundException;
import co.sena.sicot.service.ContratoService;
import co.sena.sicot.service.DatosDeDocumentosService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.Clock;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

/**
 * El reintento de un documento tras un corte recoge el borrador del primer
 * intento en vez de pagar otra redacción (MDL-187).
 */
class GeneracionRepetibleTest {

    private final GeneracionDocumentoService generacion = mock(GeneracionDocumentoService.class);
    private final ContratoService contratoService = mock(ContratoService.class);
    private final DatosDeDocumentosService datosDeDocumentos = mock(DatosDeDocumentosService.class);
    private final GeneracionRepetible servicio =
            new GeneracionRepetible(generacion, contratoService, datosDeDocumentos, Clock.systemUTC(), 5);

    @BeforeEach
    void entrar() {
        entrarComo(1L);
    }

    @AfterEach
    void salir() {
        SecurityContextHolder.clearContext();
    }

    @Test
    @DisplayName("el reintento se engancha al documento que se está redactando, y el que llega después lo recoge")
    void elReintentoRecogeElMismoBorrador() throws Exception {
        CountDownLatch dentro = new CountDownLatch(1);
        CountDownLatch suelta = new CountDownLatch(1);
        DocumentoGeneradoResponse borrador = borrador();
        given(generar()).willAnswer(i -> {
            dentro.countDown();
            suelta.await(5, TimeUnit.SECONDS);
            return borrador;
        });

        CompletableFuture<DocumentoGeneradoResponse> primero = enOtroHilo(1L, peticion("a1"));
        assertThat(dentro.await(5, TimeUnit.SECONDS)).isTrue();
        CompletableFuture<DocumentoGeneradoResponse> reintento = enOtroHilo(1L, peticion("a1"));
        // El reintento comprueba el acceso antes de esperar: así se sabe que llegó.
        verify(contratoService, org.mockito.Mockito.timeout(5000)).buscar(7L);
        suelta.countDown();

        assertThat(primero.get(5, TimeUnit.SECONDS)).isSameAs(borrador);
        assertThat(reintento.get(5, TimeUnit.SECONDS)).isSameAs(borrador);
        assertThat(servicio.generar(7L, peticion("a1"))).isSameAs(borrador);
        verificarVeces(1);
    }

    @Test
    @DisplayName("otro identificador, o ninguno, es otro documento")
    void otroIdentificadorEsOtraSolicitud() {
        given(generar()).willAnswer(i -> borrador());

        servicio.generar(7L, peticion("a1"));
        servicio.generar(7L, peticion("a2"));
        servicio.generar(7L, peticion(null));
        servicio.generar(7L, peticion(null));

        verificarVeces(4);
    }

    @Test
    @DisplayName("los datos del contrato se recuerdan al generar, una vez, y no si la generación se rechaza")
    void recuerdaLosDatosSoloDeLoQueSeGenero() {
        given(generar()).willThrow(new co.sena.sicot.exception.BusinessException("mal escrito"))
                .willAnswer(i -> borrador());

        org.assertj.core.api.Assertions.assertThatThrownBy(() -> servicio.generar(7L, peticion("a1")))
                .hasMessage("mal escrito");
        org.mockito.Mockito.verifyNoInteractions(datosDeDocumentos);

        servicio.generar(7L, peticion("a2"));
        servicio.generar(7L, peticion("a2"));
        verify(datosDeDocumentos, times(1)).recordar(org.mockito.ArgumentMatchers.eq(7L), any(), any(), any());
    }

    @Test
    @DisplayName("otra cuenta con el mismo identificador no recoge el borrador ajeno")
    void otraCuentaNoRecogeElBorradorAjeno() {
        given(generar()).willAnswer(i -> borrador());
        DocumentoGeneradoResponse propio = servicio.generar(7L, peticion("a1"));

        entrarComo(2L);

        assertThat(servicio.generar(7L, peticion("a1"))).isNotSameAs(propio);
        verificarVeces(2);
    }

    @Test
    @DisplayName("quien perdió el contrato entre un intento y otro no recoge el borrador")
    void quienPerdioElContratoNoLoRecoge() {
        given(generar()).willAnswer(i -> borrador());
        servicio.generar(7L, peticion("a1"));
        given(contratoService.buscar(7L)).willThrow(new ResourceNotFoundException("Contrato no encontrado"));

        assertThatThrownBy(() -> servicio.generar(7L, peticion("a1"))).isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    @DisplayName("un fallo no se guarda: corregido el problema, el mismo identificador vuelve a generar")
    void unFalloNoSeGuarda() {
        DocumentoGeneradoResponse borrador = borrador();
        given(generar()).willThrow(new BusinessException("no cuadra")).willReturn(borrador);

        assertThatThrownBy(() -> servicio.generar(7L, peticion("a1"))).isInstanceOf(BusinessException.class);
        assertThat(servicio.generar(7L, peticion("a1"))).isSameAs(borrador);
    }

    private DocumentoGeneradoResponse generar() {
        return generacion.generar(anyLong(), any(), any(), any(), any(), any(), anyBoolean());
    }

    private void verificarVeces(int veces) {
        verify(generacion, times(veces)).generar(anyLong(), any(), any(), any(), any(), any(), anyBoolean());
    }

    private CompletableFuture<DocumentoGeneradoResponse> enOtroHilo(Long usuario, GenerarDocumentoRequest peticion) {
        return CompletableFuture.supplyAsync(() -> {
            entrarComo(usuario);
            try {
                return servicio.generar(7L, peticion);
            } finally {
                SecurityContextHolder.clearContext();
            }
        });
    }

    private static GenerarDocumentoRequest peticion(String idSolicitud) {
        return new GenerarDocumentoRequest("INFORME_SUPERVISION", 3L, "mis notas", null, null, null, idSolicitud);
    }

    private static DocumentoGeneradoResponse borrador() {
        return new DocumentoGeneradoResponse(null, "texto", true, null, "huella");
    }

    private static void entrarComo(Long id) {
        Usuario usuario = new Usuario();
        usuario.setId(id);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(usuario, null, List.of()));
    }
}
