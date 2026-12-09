package co.sena.sicot;

import co.sena.sicot.dto.auth.AuthResponse;
import co.sena.sicot.ia.OllamaClient;
import jakarta.servlet.http.HttpServletResponse;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.context.request.async.CallableProcessingInterceptor;
import org.springframework.web.servlet.config.annotation.AsyncSupportConfigurer;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.BDDMockito.given;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Que la respuesta en vivo del Copiloto salga del hilo de la petición ya
 * comprometida y con todas sus cabeceras, antes de que el cuerpo pase al otro
 * hilo.
 *
 * <h2>El fallo que vigila</h2>
 * Si la respuesta todavía no ha salido cuando el cuerpo empieza a escribirse,
 * dos hilos tocan a la vez la lista de cabeceras de Tomcat: este, que al volver
 * por los filtros escribe las de seguridad, y el del cuerpo, que con su primer
 * {@code flush()} arma la respuesta con esa lista. El 27-11-2026 coincidieron en
 * el CI: Tomcat cayó en un {@code NullPointerException} dentro de
 * {@code MimeHeaders} y cerró la conexión sin mandar nada («HTTP/1.1 header
 * parser received no bytes» en {@link CopilotoEnVivoPorLaRedIntegrationTest}).
 *
 * <h2>Por qué así y no repitiendo la prueba por la red</h2>
 * La coincidencia dura microsegundos. Repitiendo la prueba por la red en un PC
 * de desarrollo, 400 vueltas sin carga no la dieron ni una vez, y 1.500 con los
 * ocho núcleos ocupados la dieron 8 (un corte sin respuesta y siete respuestas
 * que terminaban en error). Una prueba que dependa de provocarla pasaría casi
 * siempre con el fallo. Lo que sí se puede mirar sin
 * azar es el estado de la respuesta justo antes de pasarle el cuerpo al otro
 * hilo: {@link CallableProcessingInterceptor#beforeConcurrentHandling} corre en
 * el hilo de la petición, antes de que el trabajo se entregue al ejecutor. Si
 * ahí la respuesta ya salió, el otro hilo no tiene cabeceras que disputar.
 */
@Import(CopilotoEnVivoCabecerasAntesDelOtroHiloIntegrationTest.MirarAntesDelOtroHilo.class)
class CopilotoEnVivoCabecerasAntesDelOtroHiloIntegrationTest extends PruebaDeIntegracion {

    /** Lo que se vio en el hilo de la petición, justo antes de entregar el cuerpo. */
    record Instante(boolean comprometida, String contentType, String cacheControl,
                    String nosniff, String requestId) {
    }

    static final AtomicReference<Instante> ANTES_DEL_OTRO_HILO = new AtomicReference<>();

    @TestConfiguration
    static class MirarAntesDelOtroHilo {
        @Bean
        WebMvcConfigurer mirarLaRespuestaAntesDeEntregarElCuerpo() {
            return new WebMvcConfigurer() {
                @Override
                public void configureAsyncSupport(AsyncSupportConfigurer configurer) {
                    configurer.registerCallableInterceptors(new CallableProcessingInterceptor() {
                        @Override
                        public <T> void beforeConcurrentHandling(NativeWebRequest request, Callable<T> task) {
                            HttpServletResponse r = request.getNativeResponse(HttpServletResponse.class);
                            ANTES_DEL_OTRO_HILO.set(new Instante(r.isCommitted(), r.getContentType(),
                                    r.getHeader("Cache-Control"), r.getHeader("X-Content-Type-Options"),
                                    r.getHeader("X-Request-Id")));
                        }
                    });
                }
            };
        }
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockitoBean
    private OllamaClient ollamaClient;

    @Test
    void laRespuestaSaleComprometidaYConSusCabecerasAntesDeQueElCuerpoPaseAlOtroHilo() throws Exception {
        given(ollamaClient.generarEnVivo(anyString(), any())).willAnswer(inv -> {
            Consumer<String> alEscribir = inv.getArgument(1);
            alEscribir.accept("La póliza se verifica en SECOP II.");
            return "La póliza se verifica en SECOP II.";
        });
        long contratoId = contratoDelSupervisor();
        ANTES_DEL_OTRO_HILO.set(null);

        MvcResult abierta = mockMvc.perform(post("/api/contratos/{id}/copiloto/chat/en-vivo", contratoId)
                        .header("Authorization", "Bearer " + login("supervisor@soy.sena.edu.co", "Supervisor123*"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                Map.of("pregunta", "¿qué riesgos ve en la póliza de este contrato?"))))
                .andExpect(request().asyncStarted())
                .andReturn();
        mockMvc.perform(asyncDispatch(abierta)).andExpect(status().isOk());

        Instante visto = ANTES_DEL_OTRO_HILO.get();
        assertThat(visto).as("el interceptor tiene que haber visto la respuesta en vivo").isNotNull();
        assertThat(visto.comprometida())
                .as("la respuesta tiene que salir en el hilo de la petición, no en el del cuerpo")
                .isTrue();
        // Las de la respuesta en vivo, las de Spring Security y la de correlación,
        // todas escritas antes de soltar el cuerpo.
        assertThat(visto.contentType()).startsWith("application/x-ndjson");
        assertThat(visto.cacheControl()).isEqualTo("no-cache, no-transform");
        assertThat(visto.nosniff()).isEqualTo("nosniff");
        assertThat(visto.requestId()).isNotBlank();
        // Y la respuesta en sí no cambia: la cabecera que evita que un proxy la
        // retenga sigue en lo que recibe el cliente.
        assertThat(abierta.getResponse().getHeader("X-Accel-Buffering")).isEqualTo("no");
    }

    private long contratoDelSupervisor() throws Exception {
        String gestion = login("gestion@soy.sena.edu.co", "Gestion123*");
        long supervisorId = objectMapper.readTree(loginBody("supervisor@soy.sena.edu.co", "Supervisor123*"))
                .get("usuarioId").asLong();
        String creado = mockMvc.perform(post("/api/contratos")
                        .header("Authorization", "Bearer " + gestion)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"numeroContrato":"CO1.PCCNTR.EN-VIVO-CABECERAS","objeto":"Cabeceras de la respuesta en vivo",
                                 "valor":1000000,"fechaInicio":"2026-01-01","fechaFin":"2026-06-30",
                                 "supervisorId":%d}
                                """.formatted(supervisorId)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(creado).get("id").asLong();
    }

    private String login(String email, String password) throws Exception {
        return objectMapper.readValue(loginBody(email, password), AuthResponse.class).token();
    }

    private String loginBody(String email, String password) throws Exception {
        return mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"%s\",\"password\":\"%s\"}".formatted(email, password)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
    }
}
