package co.sena.sicot.exception;

import co.sena.sicot.vigilancia.AvisoDeSeguridad;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.ServletRequestBindingException;
import org.springframework.web.context.request.ServletWebRequest;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.multipart.support.MissingServletRequestPartException;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.sql.SQLException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

/**
 * Los manejadores de error que ninguna prueba de integración provocaba
 * (revisión de seguridad del 23-12-2026, MDL-149). Lo que se fija es el código
 * y que el mensaje NO lleve lo que trae la excepción por dentro: el SQL de una
 * restricción, la ruta de un archivo del servidor o el detalle de un fallo de
 * concurrencia son para el registro, no para quien hizo la petición.
 */
class GlobalExceptionHandlerTest {

    private final GlobalExceptionHandler manejador = new GlobalExceptionHandler(mock(AvisoDeSeguridad.class));

    private static WebRequest peticion() {
        return new ServletWebRequest(new MockHttpServletRequest("POST", "/api/contratos/7/documentos"));
    }

    @Test
    void unaRestriccionDeLaBaseNoEnseñaElSql() {
        var ex = new DataIntegrityViolationException("could not execute statement",
                new SQLException("duplicate key value violates unique constraint \"uk_contrato_numero\" "
                        + "Detail: Key (numero_contrato)=(CO1.PCCNTR.1) already exists."));

        ResponseEntity<ErrorResponse> r = manejador.dataIntegrity(ex, peticion());

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(r.getBody().message()).doesNotContain("uk_contrato_numero").doesNotContain("numero_contrato")
                .doesNotContain("statement").contains("posible duplicado");
        assertThat(r.getBody().path()).isEqualTo("/api/contratos/7/documentos");
    }

    @Test
    void unaEdicionConcurrentePideRecargarSinElDetalleDeHibernate() {
        var ex = new OptimisticLockingFailureException(
                "Row was updated or deleted by another transaction: [co.sena.sicot.entity.Contrato#7]");

        ResponseEntity<ErrorResponse> r = manejador.conflictoDeConcurrencia(ex, peticion());

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(r.getBody().message()).doesNotContain("co.sena.sicot").contains("Recargue");
    }

    @Test
    void unFalloDeEntradaSalidaNoEnseñaLaRutaDelServidor() {
        var ex = new UncheckedIOException(new IOException("/var/lib/sicot/archivos/7/acta.pdf (No space left)"));

        ResponseEntity<ErrorResponse> r = manejador.errorDeEntradaSalida(ex, peticion());

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(r.getBody().message()).doesNotContain("/var/lib").doesNotContain("No space");
    }

    @Test
    void unErrorNoControladoSoloDiceQueFueInterno() {
        ResponseEntity<ErrorResponse> r = manejador.generic(
                new IllegalStateException("No se pudo firmar con la clave de SICOT: clave privada ilegible"), peticion());

        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
        assertThat(r.getBody().message()).isEqualTo("Ocurrió un error interno del servidor.");
    }

    @Test
    void lasPeticionesMalFormadasDicenQueFaltaSinDetallesInternos() {
        assertThat(manejador.parteFaltante(new MissingServletRequestPartException("archivo"), peticion()))
                .satisfies(r -> {
                    assertThat(r.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(r.getBody().message()).contains("archivo");
                });
        assertThat(manejador.datoDeLaPeticionFaltante(
                new ServletRequestBindingException("Missing request header 'X-Interno'"), peticion()))
                .satisfies(r -> {
                    assertThat(r.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(r.getBody().message()).doesNotContain("X-Interno");
                });
        assertThat(manejador.methodNotSupported(new HttpRequestMethodNotSupportedException("DELETE"), peticion()))
                .satisfies(r -> {
                    assertThat(r.getStatusCode()).isEqualTo(HttpStatus.METHOD_NOT_ALLOWED);
                    assertThat(r.getBody().message()).endsWith("DELETE");
                });
    }
}
