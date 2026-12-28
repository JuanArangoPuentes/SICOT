package co.sena.sicot.ia;

import co.sena.sicot.entity.Usuario;
import co.sena.sicot.entity.enums.Rol;
import co.sena.sicot.exception.DemasiadasSolicitudesException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Única puerta de salida del backend hacia Ollama, y por tanto el sitio donde se
 * decide qué ve un usuario cuando la IA falla.
 *
 * <p>Las pruebas levantan un Ollama falso —un servidor HTTP del propio JDK en un
 * puerto libre— en vez de sustituir el cliente por un doble. La razón es que lo
 * que hay que fijar aquí es justo lo que un doble se saltaría: qué se manda por
 * el cable, qué ocurre cuando el otro extremo responde mal, y qué mensaje llega
 * al usuario final. Ninguna de estas pruebas necesita un Ollama instalado.
 */
class OllamaClientTest {

    private static final String MODELO = "qwen2.5:7b";
    private static final String KEEP_ALIVE = "30m";

    private HttpServer servidor;
    private final List<String> peticionesRecibidas = new CopyOnWriteArrayList<>();
    private final ObjectMapper json = new ObjectMapper();

    private volatile int codigoRespuesta = 200;
    private volatile String cuerpoRespuesta = "{\"response\":\"texto redactado por el modelo\"}";
    private volatile String cuerpoPs = "{\"models\":[]}";

    @BeforeEach
    void levantarUnOllamaFalso() throws IOException {
        servidor = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        servidor.createContext("/api/generate", this::responder);
        servidor.createContext("/api/ps", intercambio -> {
            byte[] cuerpo = cuerpoPs.getBytes(StandardCharsets.UTF_8);
            intercambio.getResponseHeaders().add("Content-Type", "application/json");
            intercambio.sendResponseHeaders(200, cuerpo.length);
            try (OutputStream salida = intercambio.getResponseBody()) {
                salida.write(cuerpo);
            }
        });
        servidor.start();
    }

    @AfterEach
    void apagarlo() {
        servidor.stop(0);
        SecurityContextHolder.clearContext();
    }

    private void responder(HttpExchange intercambio) throws IOException {
        peticionesRecibidas.add(new String(intercambio.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
        byte[] cuerpo = cuerpoRespuesta.getBytes(StandardCharsets.UTF_8);
        intercambio.getResponseHeaders().add("Content-Type", "application/json");
        intercambio.sendResponseHeaders(codigoRespuesta, cuerpo.length);
        try (OutputStream salida = intercambio.getResponseBody()) {
            salida.write(cuerpo);
        }
    }

    private String urlDelFalso() {
        return "http://127.0.0.1:" + servidor.getAddress().getPort();
    }

    private OllamaClient cliente() {
        return new OllamaClient(urlDelFalso(), MODELO, 5, KEEP_ALIVE, new LimitadorDeUsoIa(2, 100));
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Camino normal y contrato de la petición
    // ─────────────────────────────────────────────────────────────────────────

    @Test
    void devuelveElTextoQueGeneraElModelo() {
        assertThat(cliente().generar("redacta un acta", false))
                .isEqualTo("texto redactado por el modelo");
    }

    @Test
    void leExigeJsonAlModeloSoloCuandoQuienLlamaLoPide() throws Exception {
        OllamaClient cliente = cliente();

        cliente.generar("extrae los campos", true);
        cliente.generar("redacta el acta", false);

        JsonNode conJson = json.readTree(peticionesRecibidas.get(0));
        JsonNode sinJson = json.readTree(peticionesRecibidas.get(1));

        assertThat(conJson.get("format").asString()).isEqualTo("json");
        assertThat(sinJson.get("format").isNull()).isTrue();
    }

    @Test
    void mandaElModeloConfiguradoYNuncaPideRespuestaEnStreaming() throws Exception {
        cliente().generar("hola", false);

        JsonNode peticion = json.readTree(peticionesRecibidas.get(0));
        assertThat(peticion.get("model").asString()).isEqualTo(MODELO);
        assertThat(peticion.get("stream").asBoolean()).isFalse();
        assertThat(peticion.get("prompt").asString()).isEqualTo("hola");
    }

    @Test
    @DisplayName("el keep_alive viaja con guion bajo — en camelCase Ollama lo ignora en silencio")
    void mandaElKeepAliveConElNombreQueOllamaEntiende() throws Exception {
        // Esta prueba vigila un fallo que no deja rastro: un "keepAlive" en
        // camelCase se serializa sin error, Ollama lo descarta sin quejarse y el
        // modelo se descarga igual a los 5 minutos, tirando el precalentado. No
        // habría forma de notarlo salvo cronometrando preguntas a mano.
        cliente().generar("hola", false);

        JsonNode peticion = json.readTree(peticionesRecibidas.get(0));
        assertThat(peticion.has("keepAlive")).isFalse();
        assertThat(peticion.get("keep_alive").asString()).isEqualTo(KEEP_ALIVE);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Opciones de generación (auditoría del 02-10-2026: no se mandaba ninguna)
    // ─────────────────────────────────────────────────────────────────────────

    @Test
    void sinOpcionesPropiasSeMandanLasPorDefectoYNoElContexto() throws Exception {
        new OllamaClient(urlDelFalso(), MODELO, 5, KEEP_ALIVE, new LimitadorDeUsoIa(2, 100), 0.2, 1024, 0)
                .generar("hola", false);

        JsonNode opciones = json.readTree(peticionesRecibidas.get(0)).get("options");
        assertThat(opciones.get("temperature").asDouble()).isEqualTo(0.2);
        assertThat(opciones.get("num_predict").asInt()).isEqualTo(1024);
        // Un num_ctx distinto entre llamadas recarga el modelo y tira la caché
        // del precalentado: sin configurarlo, no se manda.
        assertThat(opciones.has("num_ctx")).isFalse();
    }

    @Test
    void elContextoConfiguradoVaIgualEnTodasLasLlamadas() throws Exception {
        OllamaClient cliente = new OllamaClient(urlDelFalso(), MODELO, 5, KEEP_ALIVE, new LimitadorDeUsoIa(2, 100),
                0.2, 1024, 4096);

        cliente.generar("hola", false);
        cliente.generar("redacta", false, new OllamaClient.Opciones(0.0, 300));

        assertThat(json.readTree(peticionesRecibidas.get(0)).get("options").get("num_ctx").asInt()).isEqualTo(4096);
        assertThat(json.readTree(peticionesRecibidas.get(1)).get("options").get("num_ctx").asInt()).isEqualTo(4096);
    }

    @Test
    void laExtraccionEnJsonVaATemperaturaCero() throws Exception {
        cliente().generar("extrae los campos", true);

        assertThat(json.readTree(peticionesRecibidas.get(0)).get("options").get("temperature").asDouble())
                .isEqualTo(0.0);
    }

    @Test
    void lasOpcionesDeUnaLlamadaViajanEnElCuerpo() throws Exception {
        cliente().generar("redacta las observaciones", false, new OllamaClient.Opciones(0.0, 250));

        JsonNode opciones = json.readTree(peticionesRecibidas.get(0)).get("options");
        assertThat(opciones.get("temperature").asDouble()).isEqualTo(0.0);
        assertThat(opciones.get("num_predict").asInt()).isEqualTo(250);
    }

    @Test
    void laRedaccionSinCompetirVaALaTemperaturaPorDefectoConSuPropioTope() throws Exception {
        new OllamaClient(urlDelFalso(), MODELO, 5, KEEP_ALIVE, new LimitadorDeUsoIa(2, 100), 0.2, 1024, 0)
                .generarSinCompetir("redacta las observaciones", 240, java.time.Duration.ofSeconds(1));

        JsonNode peticion = json.readTree(peticionesRecibidas.get(0));
        assertThat(peticion.get("format").isNull()).isTrue();
        assertThat(peticion.get("options").get("temperature").asDouble()).isEqualTo(0.2);
        assertThat(peticion.get("options").get("num_predict").asInt()).isEqualTo(240);
    }

    @Test
    void unaRespuestaCortadaPorElTopeDeTokensEsUnFalloConSuCausa() {
        cuerpoRespuesta = "{\"response\":\"Se recibieron 40 sillas. Se recibieron 40 sillas. Se recib\","
                + "\"done_reason\":\"length\"}";

        assertThatThrownBy(() -> cliente().generar("redacta", false, new OllamaClient.Opciones(0.0, 20)))
                .isInstanceOf(IaNoDisponibleException.class)
                .satisfies(e -> assertThat(((IaNoDisponibleException) e).getCausa())
                        .isEqualTo(IaNoDisponibleException.Causa.RESPUESTA_CORTADA));
    }

    @Test
    void unaRespuestaTerminadaNormalmenteSeDevuelve() {
        cuerpoRespuesta = "{\"response\":\"Se recibieron 40 sillas.\",\"done_reason\":\"stop\"}";

        assertThat(cliente().generar("redacta", false)).isEqualTo("Se recibieron 40 sillas.");
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Fallo honesto: nunca se fabrica una respuesta para disimular
    // ─────────────────────────────────────────────────────────────────────────

    @Test
    void elTiempoAgotadoSeDistingueDeUnOllamaCaido() throws IOException {
        servidor.removeContext("/api/generate");
        servidor.createContext("/api/generate", intercambio -> {
            try {
                Thread.sleep(3000);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            responder(intercambio);
        });

        assertThatThrownBy(() -> new OllamaClient(urlDelFalso(), MODELO, 1, KEEP_ALIVE, new LimitadorDeUsoIa(2, 100))
                .generar("hola", false))
                .isInstanceOf(IaNoDisponibleException.class)
                .satisfies(e -> assertThat(((IaNoDisponibleException) e).getCausa())
                        .isEqualTo(IaNoDisponibleException.Causa.TIEMPO_AGOTADO));
    }

    /**
     * Salida a producción (01-12-2026): la redacción de un documento lleva un
     * tope total para no pasar del corte de 100 s del túnel. El tiempo de
     * lectura general aquí es de 5 s; el tope, de 1 s: manda el tope, y el
     * corte no se cuenta como una caída de la IA.
     */
    @Test
    void laRedaccionConTopeSeCortaAlTopeYNoSeCuentaComoCaida() throws IOException {
        servidor.removeContext("/api/generate");
        servidor.createContext("/api/generate", intercambio -> {
            try {
                Thread.sleep(3000);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            responder(intercambio);
        });
        List<String> fallos = new CopyOnWriteArrayList<>();
        co.sena.sicot.salud.AvisoDeSalud salud = new co.sena.sicot.salud.AvisoDeSalud() {
            @Override
            public void exito(co.sena.sicot.salud.Servicio servicio) {
                // No interesa aquí.
            }

            @Override
            public void fallo(co.sena.sicot.salud.Servicio servicio, String detalle) {
                fallos.add(detalle);
            }
        };
        OllamaClient cliente = new OllamaClient(urlDelFalso(), MODELO, 5, KEEP_ALIVE, new LimitadorDeUsoIa(2, 100),
                0.2, 1024, 0, salud);

        long inicio = System.nanoTime();
        assertThatThrownBy(() -> cliente.generarSinCompetir("redacta", 240, java.time.Duration.ofSeconds(90),
                java.time.Duration.ofSeconds(1)))
                .isInstanceOf(IaNoDisponibleException.class)
                .satisfies(e -> assertThat(((IaNoDisponibleException) e).getCausa())
                        .isEqualTo(IaNoDisponibleException.Causa.TIEMPO_AGOTADO));
        assertThat(java.time.Duration.ofNanos(System.nanoTime() - inicio)).isLessThan(java.time.Duration.ofSeconds(3));
        assertThat(fallos).isEmpty();
    }

    @Test
    void laEsperaPorOtraInferenciaNoPasaDelTope() {
        LimitadorDeUsoIa limitador = new LimitadorDeUsoIa(1, 100);
        OllamaClient cliente = new OllamaClient(urlDelFalso(), MODELO, 5, KEEP_ALIVE, limitador);
        java.util.concurrent.CountDownLatch ocupado = new java.util.concurrent.CountDownLatch(1);
        java.util.concurrent.CountDownLatch soltar = new java.util.concurrent.CountDownLatch(1);
        Thread otra = Thread.ofVirtual().start(() -> limitador.ejecutar("otra", () -> {
            ocupado.countDown();
            try {
                soltar.await();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            return null;
        }));
        try {
            ocupado.await();
            long inicio = System.nanoTime();
            // 90 s de espera pedidos, pero el tope es 1 s: se rinde al tope, con
            // la causa verdadera (ocupada), y sin haber llamado al modelo.
            assertThatThrownBy(() -> cliente.generarSinCompetir("redacta", 240, java.time.Duration.ofSeconds(90),
                    java.time.Duration.ofSeconds(1)))
                    .isInstanceOf(IaOcupadaException.class);
            assertThat(java.time.Duration.ofNanos(System.nanoTime() - inicio))
                    .isLessThan(java.time.Duration.ofSeconds(5));
            assertThat(peticionesRecibidas).isEmpty();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } finally {
            soltar.countDown();
            try {
                otra.join();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }
    }

    @Test
    void unOllamaQueRespondeConErrorNoEsTiempoAgotado() {
        codigoRespuesta = 404;
        cuerpoRespuesta = "{\"error\":\"model 'qwen2.5:7b' not found\"}";

        assertThatThrownBy(() -> cliente().generar("hola", false))
                .isInstanceOf(IaNoDisponibleException.class)
                .satisfies(e -> assertThat(((IaNoDisponibleException) e).getCausa())
                        .isEqualTo(IaNoDisponibleException.Causa.NO_DISPONIBLE));
    }

    @Test
    void unaRespuestaVaciaDeOllamaEsUnFalloYNoUnaCadenaVacia() {
        cuerpoRespuesta = "{}";

        assertThatThrownBy(() -> cliente().generar("hola", false))
                .isInstanceOf(IaNoDisponibleException.class)
                .hasMessageContaining("vacío");
    }

    @Test
    void unErrorDelServidorDeIaLlegaAlUsuarioComoIaNoDisponible() {
        codigoRespuesta = 500;
        cuerpoRespuesta = "{\"error\":\"model runner crashed\"}";

        assertThatThrownBy(() -> cliente().generar("hola", false))
                .isInstanceOf(IaNoDisponibleException.class)
                .hasMessageContaining("no está disponible");
    }

    @Test
    void siOllamaNoEstaEscuchandoElFalloSigueSiendoDeNegocioYNoUnaExcepcionCruda() throws IOException {
        int puertoQueQuedaLibre = servidor.getAddress().getPort();
        servidor.stop(0);

        OllamaClient sinServidor = new OllamaClient(
                "http://127.0.0.1:" + puertoQueQuedaLibre, MODELO, 2, KEEP_ALIVE, new LimitadorDeUsoIa(2, 100));

        assertThatThrownBy(() -> sinServidor.generar("hola", false))
                .isInstanceOf(IaNoDisponibleException.class);

        // Se vuelve a levantar para que el @AfterEach tenga algo que parar.
        servidor = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        servidor.start();
    }

    /**
     * El comentario de {@code OllamaClient.llamar} dice que la URL interna y el
     * modelo van SOLO al log del servidor, porque el mensaje de esta excepción
     * lo propaga {@code GlobalExceptionHandler} tal cual hasta el navegador del
     * usuario. Es topología interna: no le corresponde verla a un funcionario, y
     * a un atacante le ahorra trabajo de reconocimiento.
     */
    @Test
    void elMensajeQueVeElUsuarioNoRevelaLaUrlInternaNiElModelo() {
        codigoRespuesta = 503;

        assertThatThrownBy(() -> cliente().generar("hola", false))
                .isInstanceOf(IaNoDisponibleException.class)
                .satisfies(e -> assertThat(e.getMessage())
                        .doesNotContain("127.0.0.1")
                        .doesNotContain(String.valueOf(servidor.getAddress().getPort()))
                        .doesNotContain(MODELO)
                        .doesNotContain("/api/generate"));
    }

    // ─────────────────────────────────────────────────────────────────────────
    // El límite de uso se aplica AQUÍ, que es el único punto de paso
    // ─────────────────────────────────────────────────────────────────────────

    @Test
    void elLimiteDeFrecuenciaCortaAntesDeGastarUnaLlamadaAOllama() {
        autenticarComo(7L);
        OllamaClient cliente = new OllamaClient(urlDelFalso(), MODELO, 5, KEEP_ALIVE, new LimitadorDeUsoIa(2, 1));

        cliente.generar("primera", false);

        assertThatThrownBy(() -> cliente.generar("segunda", false))
                .isInstanceOf(DemasiadasSolicitudesException.class);

        // Lo que importa: la petición rechazada nunca llegó al modelo. Si el
        // límite se aplicara después de llamar, no protegería de nada.
        assertThat(peticionesRecibidas).hasSize(1);
    }

    @Test
    void cadaLlamadaReponeSuCupoDeConcurrencia() {
        OllamaClient cliente = new OllamaClient(urlDelFalso(), MODELO, 1, KEEP_ALIVE, new LimitadorDeUsoIa(1, 100));

        List<String> respuestas = new ArrayList<>();
        for (int i = 0; i < 5; i++) {
            respuestas.add(cliente.generar("pregunta " + i, false));
        }

        // Con un solo permiso, si alguna llamada no lo liberara, la siguiente se
        // quedaría sin cupo y el sistema rechazaría toda petición de IA hasta el
        // reinicio, sin ningún motivo visible.
        assertThat(respuestas).hasSize(5)
                .allMatch(r -> r.equals("texto redactado por el modelo"));
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 20-10-2026: mantener el modelo cargado mientras el panel está abierto
    // ─────────────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("renovar la carga manda una petición sin prompt, con el keep_alive y las opciones de siempre")
    void mantenerCargadoNoPideInferencia() throws Exception {
        cuerpoRespuesta = "{\"done\":true,\"done_reason\":\"load\"}";

        cliente().mantenerCargado();

        JsonNode peticion = json.readTree(peticionesRecibidas.get(0));
        assertThat(peticion.get("model").asString()).isEqualTo(MODELO);
        // Sin prompt Ollama solo carga el modelo y renueva su expiración: no
        // lee nada ni toca la caché del prefijo.
        assertThat(peticion.get("prompt").isNull()).isTrue();
        assertThat(peticion.get("keep_alive").asString()).isEqualTo(KEEP_ALIVE);
        assertThat(peticion.get("options").has("num_predict")).isTrue();
    }

    @Test
    @DisplayName("si Ollama falla al renovar la carga, no sale ningún error")
    void mantenerCargadoNoRompeNada() {
        codigoRespuesta = 503;
        cliente().mantenerCargado();
        assertThat(peticionesRecibidas).hasSize(1);
    }

    @Test
    @DisplayName("sabe si el último prompt sigue en caché: modelo cargado y mismo comienzo")
    void sabeSiElUltimoPromptSigueEnCache() {
        OllamaClient cliente = cliente();
        cuerpoPs = "{\"models\":[{\"name\":\"" + MODELO + "\",\"model\":\"" + MODELO + "\"}]}";

        assertThat(cliente.tieneEnCache("INSTRUCCIONES")).as("nada mandado aún").isFalse();

        cliente.generar("INSTRUCCIONES + datos del contrato + pregunta", false);

        assertThat(cliente.tieneEnCache("INSTRUCCIONES + datos del contrato")).isTrue();
        assertThat(cliente.tieneEnCache("OTRAS INSTRUCCIONES")).isFalse();
    }

    @Test
    @DisplayName("si Ollama descargó el modelo, la caché se perdió con él aunque lo vuelva a cargar otro")
    void unModeloDescargadoNoTieneCache() {
        OllamaClient cliente = cliente();
        cliente.generar("INSTRUCCIONES + pregunta", false);

        cuerpoPs = "{\"models\":[]}";
        assertThat(cliente.tieneEnCache("INSTRUCCIONES")).isFalse();

        // Recargado (por ejemplo con mantenerCargado): el modelo está, la caché no.
        cuerpoPs = "{\"models\":[{\"name\":\"" + MODELO + "\",\"model\":\"" + MODELO + "\"}]}";
        assertThat(cliente.tieneEnCache("INSTRUCCIONES")).isFalse();
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Respuesta en vivo (stream: true)
    // ─────────────────────────────────────────────────────────────────────────

    @Test
    void enVivoLosTrozosLleganUnoAUnoYSeDevuelveElTextoEntero() {
        cuerpoRespuesta = """
                {"response":"La póliza ","done":false}
                {"response":"se verifica.","done":false}
                {"response":"","done":true,"done_reason":"stop"}
                """;
        List<String> trozos = new ArrayList<>();

        assertThat(cliente().generarEnVivo("pregunta", trozos::add)).isEqualTo("La póliza se verifica.");
        assertThat(trozos).containsExactly("La póliza ", "se verifica.");
    }

    /**
     * Cuando el modelo se cae después de haber empezado a escribir, Ollama ya
     * respondió 200 y lo avisa con una línea que solo trae {@code error}, sin
     * {@code done}. Esa línea tiene que leerse como lo que es —la IA se detuvo,
     * inténtelo de nuevo— y no como «el servicio no está disponible, avise a
     * sistemas». Con Jackson 3 (ADR-014) un {@code boolean} ausente dejó de leerse
     * como {@code false} y la línea reventaba antes de mirar el error.
     */
    @Test
    void enVivoUnErrorAMitadDeLaRespuestaSeDiceComoTal() {
        cuerpoRespuesta = """
                {"response":"La póliza ","done":false}
                {"error":"model runner has unexpectedly stopped"}
                """;
        List<String> trozos = new ArrayList<>();

        assertThatThrownBy(() -> cliente().generarEnVivo("pregunta", trozos::add))
                .isInstanceOf(IaNoDisponibleException.class)
                .hasMessageContaining("se detuvo a mitad de la respuesta");
        assertThat(trozos).containsExactly("La póliza ");
    }

    // ─────────────────────────────────────────────────────────────────────────
    // La extracción con tope y los fallos en vivo (MDL-149)
    // ─────────────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("la extracción con tope devuelve el texto y en JSON va a temperatura cero")
    void laExtraccionConTopeDevuelveElTexto() throws Exception {
        cuerpoRespuesta = "{\"response\":\"{\\\"valor\\\":10}\",\"done_reason\":\"stop\"}";

        assertThat(cliente().generarConTope("extrae", true, Duration.ofSeconds(10))).isEqualTo("{\"valor\":10}");
        JsonNode cuerpo = json.readTree(peticionesRecibidas.getFirst());
        assertThat(cuerpo.path("format").asString()).isEqualTo("json");
        assertThat(cuerpo.path("options").path("temperature").asDouble()).isZero();
    }

    @Test
    @DisplayName("con menos de un segundo de tope no se empieza: es tiempo agotado, sin llamar a Ollama")
    void conMenosDeUnSegundoNoSeEmpieza() {
        assertThatThrownBy(() -> cliente().generarConTope("extrae", false, Duration.ofMillis(500)))
                .isInstanceOf(IaNoDisponibleException.class)
                .satisfies(e -> assertThat(((IaNoDisponibleException) e).getCausa())
                        .isEqualTo(IaNoDisponibleException.Causa.TIEMPO_AGOTADO));
        assertThat(peticionesRecibidas).isEmpty();
    }

    @Test
    @DisplayName("si Ollama responde con error dentro del tope, es caída y no tiempo agotado")
    void unErrorDentroDelTopeNoEsTiempoAgotado() {
        codigoRespuesta = 500;
        cuerpoRespuesta = "{\"error\":\"model not found\"}";

        assertThatThrownBy(() -> cliente().generarConTope("extrae", false, Duration.ofSeconds(10)))
                .isInstanceOf(IaNoDisponibleException.class)
                .satisfies(e -> assertThat(((IaNoDisponibleException) e).getCausa())
                        .isNotEqualTo(IaNoDisponibleException.Causa.TIEMPO_AGOTADO));
    }

    @Test
    @DisplayName("la extracción que no termina dentro del tope se corta como tiempo agotado")
    void laExtraccionQueNoTerminaSeCortaAlTope() throws IOException {
        servidor.removeContext("/api/generate");
        servidor.createContext("/api/generate", intercambio -> {
            try {
                Thread.sleep(3000);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            responder(intercambio);
        });

        assertThatThrownBy(() -> cliente().generarConTope("extrae", false, Duration.ofMillis(1500)))
                .isInstanceOf(IaNoDisponibleException.class)
                .satisfies(e -> assertThat(((IaNoDisponibleException) e).getCausa())
                        .isEqualTo(IaNoDisponibleException.Causa.TIEMPO_AGOTADO));
    }

    @Test
    @DisplayName("en vivo, un error HTTP de Ollama llega como servicio no disponible")
    void enVivoUnErrorHttpEsServicioNoDisponible() {
        codigoRespuesta = 503;

        assertThatThrownBy(() -> cliente().generarEnVivo("pregunta", t -> { }))
                .isInstanceOf(IaNoDisponibleException.class)
                .hasMessageStartingWith("El servicio de IA no está disponible en este momento.");
    }

    @Test
    @DisplayName("en vivo, las líneas en blanco se saltan y el tope de tokens corta con su causa")
    void enVivoElTopeDeTokensCortaConSuCausa() {
        cuerpoRespuesta = """
                {"response":"Se recibieron 40 ","done":false}

                {"response":"sillas y","done":true,"done_reason":"length"}
                """;
        List<String> trozos = new ArrayList<>();

        assertThatThrownBy(() -> cliente().generarEnVivo("pregunta", trozos::add))
                .isInstanceOf(IaNoDisponibleException.class)
                .satisfies(e -> assertThat(((IaNoDisponibleException) e).getCausa())
                        .isEqualTo(IaNoDisponibleException.Causa.RESPUESTA_CORTADA));
        assertThat(trozos).containsExactly("Se recibieron 40 ", "sillas y");
    }

    @Test
    @DisplayName("en vivo, una respuesta sin texto es un fallo y no una cadena vacía")
    void enVivoSinTextoEsUnFallo() {
        cuerpoRespuesta = "{\"response\":\"\",\"done\":true,\"done_reason\":\"stop\"}";

        assertThatThrownBy(() -> cliente().generarEnVivo("pregunta", t -> { }))
                .isInstanceOf(IaNoDisponibleException.class)
                .hasMessage("Ollama respondió vacío.");
    }

    @Test
    @DisplayName("en vivo, una línea que no es JSON es un fallo de la IA y no una excepción cruda")
    void enVivoUnaLineaIlegibleEsFalloDeLaIa() {
        cuerpoRespuesta = "esto no es json\n";

        assertThatThrownBy(() -> cliente().generarEnVivo("pregunta", t -> { }))
                .isInstanceOf(IaNoDisponibleException.class);
    }

    @Test
    @DisplayName("si no se puede preguntar qué modelos hay cargados, se da la caché por perdida")
    void sinRespuestaDeApiPsNoHayCache() {
        OllamaClient cliente = cliente();
        cliente.generar("INSTRUCCIONES + pregunta", false);

        cuerpoPs = "esto no es json";
        assertThat(cliente.tieneEnCache("INSTRUCCIONES")).isFalse();

        // Un modelo listado sin nombre no es el nuestro.
        cuerpoPs = "{\"models\":[{\"name\":null,\"model\":null}]}";
        assertThat(cliente.tieneEnCache("INSTRUCCIONES")).isFalse();
    }

    @Test
    @DisplayName("un modelo configurado sin etiqueta se reconoce como «:latest» en /api/ps")
    void unModeloSinEtiquetaEsElLatest() {
        OllamaClient cliente = new OllamaClient(urlDelFalso(), "llama3", 5, KEEP_ALIVE, new LimitadorDeUsoIa(2, 100));
        cliente.generar("INSTRUCCIONES + pregunta", false);
        cuerpoPs = "{\"models\":[{\"name\":\"llama3:latest\",\"model\":\"llama3:latest\"}]}";

        assertThat(cliente.tieneEnCache("INSTRUCCIONES")).isTrue();
    }

    private void autenticarComo(long id) {
        Usuario usuario = new Usuario();
        usuario.setId(id);
        usuario.setNombre("Supervisor " + id);
        usuario.setEmail("supervisor" + id + "@soy.sena.edu.co");
        usuario.setRol(Rol.SUPERVISOR);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(usuario, null, List.of()));
    }
}
