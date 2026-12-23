package co.sena.sicot.controller;

import co.sena.sicot.dto.ia.ChatResponse;
import co.sena.sicot.exception.BusinessException;
import co.sena.sicot.exception.DemasiadasSolicitudesException;
import co.sena.sicot.exception.ResourceNotFoundException;
import co.sena.sicot.ia.IaNoDisponibleException;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.AccessDeniedException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Cómo termina la respuesta en vivo del Copiloto cuando el trabajo falla
 * (MDL-149). Cada fallo tiene que acabar en UN evento de error con su código,
 * para que el panel diga lo que corresponde, y el error interno no puede llevar
 * el texto de la excepción.
 */
class RespuestaEnVivoDelCopilotoTest {

    private final ObjectMapper json = new ObjectMapper();

    private List<JsonNode> eventos(Supplier<ChatResponse> trabajo) {
        ByteArrayOutputStream salida = new ByteArrayOutputStream();
        new RespuestaEnVivoDelCopiloto(salida, json).atender(trabajo);
        return Arrays.stream(salida.toString(StandardCharsets.UTF_8).split("\n"))
                .filter(l -> !l.isBlank())
                .map(json::readTree)
                .toList();
    }

    private JsonNode ultimoDe(Supplier<ChatResponse> trabajo) {
        List<JsonNode> lista = eventos(trabajo);
        assertThat(lista.getFirst().get("tipo").asString()).isEqualTo("inicio");
        return lista.getLast();
    }

    @Test
    void unaRespuestaTerminaEnFinConLaRespuesta() {
        JsonNode fin = ultimoDe(() -> ChatResponse.delSistema("Listo el resumen."));

        assertThat(fin.get("tipo").asString()).isEqualTo("fin");
        assertThat(fin.get("respuesta").get("respuesta").asString()).isEqualTo("Listo el resumen.");
    }

    @Test
    void demasiadasConsultasDanUn429ConLaEspera() {
        JsonNode e = ultimoDe(() -> {
            throw new DemasiadasSolicitudesException("Espere un momento.", 30);
        });

        assertThat(e.get("tipo").asString()).isEqualTo("error");
        assertThat(e.get("status").asInt()).isEqualTo(429);
        assertThat(e.get("reintentarEnSegundos").asLong()).isEqualTo(30);
    }

    @Test
    void cadaFalloConocidoTerminaEnSuCodigo() {
        assertThat(ultimoDe(() -> {
            throw new IaNoDisponibleException("El modelo de IA no está disponible.");
        }).get("status").asInt()).isEqualTo(503);
        assertThat(ultimoDe(() -> {
            throw new ResourceNotFoundException("El recurso solicitado no existe o no tiene acceso a él.");
        }).get("status").asInt()).isEqualTo(404);
        assertThat(ultimoDe(() -> {
            throw new BusinessException("El contrato está cerrado.");
        }).get("status").asInt()).isEqualTo(400);
        JsonNode prohibido = ultimoDe(() -> {
            throw new AccessDeniedException("Access Denied: contrato 7 de otro supervisor");
        });
        assertThat(prohibido.get("status").asInt()).isEqualTo(403);
        assertThat(prohibido.get("mensaje").asString()).doesNotContain("contrato 7");
    }

    @Test
    void unErrorInternoNoEnseñaElTextoDeLaExcepcion() {
        JsonNode e = ultimoDe(() -> {
            throw new IllegalStateException("NullPointer en CopilotoChatService línea 512");
        });

        assertThat(e.get("status").asInt()).isEqualTo(500);
        assertThat(e.get("mensaje").asString()).isEqualTo("Ocurrió un error interno del servidor.");
    }

    @Test
    void siElClienteSeFueNoSeLanzaNadaYElTrabajoTermina() {
        OutputStream cerrada = new OutputStream() {
            @Override
            public void write(int b) throws IOException {
                throw new IOException("Broken pipe");
            }
        };
        boolean[] corrio = {false};

        new RespuestaEnVivoDelCopiloto(cerrada, json).atender(() -> {
            corrio[0] = true;
            return ChatResponse.delSistema("Para el reintento.");
        });

        assertThat(corrio[0]).isTrue();
    }

    @Test
    void losTrozosDelModeloSalenComoEventosDeTexto() {
        ByteArrayOutputStream salida = new ByteArrayOutputStream();
        RespuestaEnVivoDelCopiloto respuesta = new RespuestaEnVivoDelCopiloto(salida, json);
        respuesta.atender(() -> {
            respuesta.texto("Hola, ");
            respuesta.texto("supervisor.");
            return ChatResponse.delSistema("Hola, supervisor.");
        });

        // Se leen como JSON y no como texto: el evento sale de un Map.of, cuyo
        // orden de claves cambia de una ejecución a otra.
        List<JsonNode> lista = Arrays.stream(salida.toString(StandardCharsets.UTF_8).split("\n"))
                .filter(l -> !l.isBlank())
                .map(json::readTree)
                .toList();
        assertThat(lista).filteredOn(e -> e.get("tipo").asString().equals("texto"))
                .extracting(e -> e.get("t").asString())
                .containsExactly("Hola, ", "supervisor.");
        assertThat(lista.getLast().get("tipo").asString()).isEqualTo("fin");
    }
}
