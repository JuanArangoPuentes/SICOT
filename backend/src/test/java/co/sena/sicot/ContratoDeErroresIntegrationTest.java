package co.sena.sicot;

import co.sena.sicot.dto.auth.AuthResponse;
import co.sena.sicot.exception.GlobalExceptionHandler;
import co.sena.sicot.ia.IaNoDisponibleException;
import co.sena.sicot.ia.OllamaClient;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.context.request.ServletWebRequest;
import org.springframework.web.multipart.MultipartException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.BDDMockito.given;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Verifica que el backend responda con el código HTTP correcto en vez de
 * convertir todo en 500.
 *
 * Antes existía un único {@code @ExceptionHandler(Exception.class)} que
 * capturaba también las excepciones del propio framework, así que una ruta
 * inexistente, un Content-Type equivocado o una caída de Ollama devolvían todos
 * el mismo "Ocurrió un error interno del servidor" — y además escribían un
 * stack trace completo en el log por cada petición.
 */
class ContratoDeErroresIntegrationTest extends PruebaDeIntegracion {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    /**
     * Se sustituye el cliente real de Ollama para poder provocar la caída del
     * servicio de IA de forma determinista. Sin esto la prueba dependería de si
     * hay o no un Ollama corriendo en la máquina, que es justo lo que no se
     * quiere en una suite automatizada.
     */
    @MockitoBean
    private OllamaClient ollamaClient;

    @Test
    void rutaInexistenteDevuelve404NoError500() throws Exception {
        mockMvc.perform(get("/api/ruta-que-no-existe")
                        .header("Authorization", "Bearer " + login("administrador@soy.sena.edu.co", "Admin123*")))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.message", not(containsString("interno"))));
    }

    @Test
    void contentTypeNoSoportadoDevuelve415() throws Exception {
        mockMvc.perform(post("/api/contratos")
                        .header("Authorization", "Bearer " + login("gestion@soy.sena.edu.co", "Gestion123*"))
                        .contentType(MediaType.TEXT_PLAIN)
                        .content("esto no es json"))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(jsonPath("$.status").value(415));
    }

    /**
     * El caso que motivó toda esta corrección: {@code OllamaClient} falla de
     * forma explícita y con un mensaje accionable cuando Ollama no responde,
     * en vez de inventar un resultado. Ese mensaje debe llegar al usuario.
     *
     * <p>Se prueba con el chat del copiloto y una pregunta libre, que sí
     * depende del modelo. Hasta el 24-09-2026 se probaba con la extracción,
     * pero la extracción ya no falla cuando falla el modelo: devuelve lo que
     * leyó del documento (ver la prueba siguiente).
     */
    @Test
    void ollamaCaidoDevuelve503ConMensajeHonesto() throws Exception {
        // Mismo mensaje que produce OllamaClient en el fallo real: explica qué
        // pasó y qué hacer, sin exponer URL interna ni nombre del modelo.
        given(ollamaClient.generar(anyString(), anyBoolean()))
                .willThrow(new IaNoDisponibleException(
                        "El servicio de IA no está disponible en este momento. "
                                + "Intente de nuevo en unos minutos; si el problema persiste, avise al área de sistemas."));
        String creado = mockMvc.perform(post("/api/contratos")
                        .header("Authorization", "Bearer " + login("gestion@soy.sena.edu.co", "Gestion123*"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"numeroContrato":"CO1.PCCNTR.ERRORES-IA","objeto":"Contrato de la prueba de errores",
                                 "valor":1000000,"fechaInicio":"2026-01-01","fechaFin":"2026-12-31"}"""))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        long contratoId = objectMapper.readTree(creado).get("id").asLong();

        mockMvc.perform(post("/api/contratos/{id}/copiloto/chat", contratoId)
                        .header("Authorization", "Bearer " + login("administrador@soy.sena.edu.co", "Admin123*"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"pregunta\":\"¿Qué dice el manual de supervisión sobre la liquidación?\"}"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.status").value(503))
                // El mensaje real del backend debe propagarse, no el generico.
                .andExpect(jsonPath("$.message", containsString("servicio de IA no está disponible")))
                // ...pero sin filtrar topologia interna al cliente.
                .andExpect(jsonPath("$.message", not(containsString("localhost"))))
                .andExpect(jsonPath("$.message", not(containsString("11434"))));
    }

    /**
     * La extracción usa el modelo solo para completar: si el modelo no
     * responde, Gestión recibe lo que se leyó del documento en vez de un 503
     * que tira también los datos ya leídos (prueba integral del 24-09-2026).
     */
    @Test
    void ollamaCaidoNoTumbaLaExtraccionDeLoQueElDocumentoTraeEscrito() throws Exception {
        given(ollamaClient.generarConTope(anyString(), anyBoolean(), any()))
                .willThrow(new IaNoDisponibleException("La IA tardó más de 240 segundos."));

        MockMultipartFile pdf = new MockMultipartFile(
                "archivos", "acta.pdf", MediaType.APPLICATION_PDF_VALUE, pdfConTextoExtraible());

        mockMvc.perform(multipart("/api/ia/extraer-contrato").file(pdf)
                        .header("Authorization", "Bearer " + login("gestion@soy.sena.edu.co", "Gestion123*")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.idContrato").value("CO1.PCCNTR.PRUEBA"));
    }

    /**
     * Subir un formato sin el campo «codigo» es un error de quien envía: tiene
     * que ser un 400 que diga qué falta, no un 500 «error interno» con traza.
     */
    @Test
    void unParametroObligatorioQueNoVinoEs400YDiceCual() throws Exception {
        MockMultipartFile archivo = new MockMultipartFile(
                "archivo", "formato.pdf", MediaType.APPLICATION_PDF_VALUE, pdfConTextoExtraible());

        mockMvc.perform(multipart("/api/formatos").file(archivo).param("nombre", "Formato sin código")
                        .header("Authorization", "Bearer " + login("administrador@soy.sena.edu.co", "Admin123*")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("codigo")));
    }

    /**
     * Una fecha que no existe en el calendario no llega a la validación: Jackson
     * no la puede leer. Antes salía «Solicitud inválida…» sin decir qué dato
     * revisar; ahora va por campo, que es lo que el panel muestra (22-12-2026).
     */
    @Test
    void unaFechaQueNoExisteEs400YDiceCualDato() throws Exception {
        String cuerpo = """
                {"numeroContrato":"CTMA-2026-0999","objeto":"Suministro de prueba","valor":1000000,
                 "fechaInicio":"2026-02-01","fechaFin":"2026-02-31"}""";

        mockMvc.perform(post("/api/contratos").contentType(MediaType.APPLICATION_JSON).content(cuerpo)
                        .header("Authorization", "Bearer " + login("gestion@soy.sena.edu.co", "Gestion123*")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.fechaFin").value("El dato «fecha fin» no tiene un formato válido."));
    }

    /** Un JSON roto no tiene campo que señalar: sigue con el mensaje general. */
    @Test
    void unJsonRotoSigueConElMensajeGeneral() throws Exception {
        mockMvc.perform(post("/api/contratos").contentType(MediaType.APPLICATION_JSON).content("{\"objeto\": ")
                        .header("Authorization", "Bearer " + login("gestion@soy.sena.edu.co", "Gestion123*")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("Solicitud inválida")));
    }

    /** Pedir en Accept un formato que la ruta no produce es un 406, no un fallo del servidor. */
    @Test
    void unAcceptQueLaRutaNoProduceEs406() throws Exception {
        mockMvc.perform(get("/api/contratos")
                        .header("Authorization", "Bearer " + login("gestion@soy.sena.edu.co", "Gestion123*"))
                        .accept(MediaType.IMAGE_PNG))
                .andExpect(status().isNotAcceptable());
    }

    /**
     * Una carga multipart ilegible (sin boundary, cortada a mitad) la detecta el
     * contenedor al leer el cuerpo, y MockMvc no lo reproduce: se prueba el
     * manejador directamente.
     */
    @Test
    void unaCargaMultipartIlegibleEs400() {
        // AvisoDeSeguridad.NINGUNO: este manejador no anota nada de seguridad, y
        // lo que se prueba aquí es el 400. Es justo para esto que esa constante
        // existe (mismo patrón que AvisoDeSalud.NINGUNO).
        var respuesta = new GlobalExceptionHandler(co.sena.sicot.vigilancia.AvisoDeSeguridad.NINGUNO)
                .cargaMalFormada(
                new MultipartException("Failed to parse multipart servlet request"),
                new ServletWebRequest(
                        new MockHttpServletRequest("POST", "/api/contratos/1/documentos")));

        assertThat(respuesta.getStatusCode().value()).isEqualTo(400);
        assertThat(respuesta.getBody().message()).contains("incompleta o mal formada");
    }

    /**
     * Un archivo que pasa del tope del multipart es un 413 con la cifra, no un
     * 400 que dice «el tamaño máximo» sin decir cuánto. Tampoco MockMvc
     * reproduce este límite (lo aplica el contenedor al leer la petición).
     */
    @Test
    void unaSubidaQuePasaDelTopeEs413ConLaCifra() {
        var respuesta = new GlobalExceptionHandler(co.sena.sicot.vigilancia.AvisoDeSeguridad.NINGUNO).archivoDemasiadoGrande(
                new org.springframework.web.multipart.MaxUploadSizeExceededException(21L * 1024 * 1024),
                new ServletWebRequest(new MockHttpServletRequest("POST", "/api/contratos/1/documentos")));

        assertThat(respuesta.getStatusCode().value()).isEqualTo(413);
        assertThat(respuesta.getBody().message()).isEqualTo("El archivo supera los 20 MB permitidos.");
    }

    /**
     * El cliente que se va a mitad de una respuesta asíncrona (cerró el panel
     * del Copiloto, se cortaron los datos) no es un error interno: no se le
     * escribe cuerpo a una respuesta que ya no se puede usar.
     */
    @Test
    void unClienteQueSeDesconectaNoEsUnErrorInternoNiSeLeEscribeCuerpo() {
        var respuesta = new org.springframework.mock.web.MockHttpServletResponse();

        new GlobalExceptionHandler(co.sena.sicot.vigilancia.AvisoDeSeguridad.NINGUNO).respuestaAsincronaPerdida(
                new org.springframework.web.context.request.async.AsyncRequestNotUsableException("Broken pipe"),
                new ServletWebRequest(new MockHttpServletRequest("POST", "/api/contratos/1/copiloto/chat/en-vivo")),
                respuesta);

        assertThat(respuesta.getStatus()).isEqualTo(200);
        assertThat(respuesta.getContentAsByteArray()).isEmpty();
    }

    @Test
    void unaRespuestaAsincronaQueSeQuedaSinTiempoEs503SinCuerpo() {
        var respuesta = new org.springframework.mock.web.MockHttpServletResponse();

        new GlobalExceptionHandler(co.sena.sicot.vigilancia.AvisoDeSeguridad.NINGUNO).respuestaAsincronaPerdida(
                new org.springframework.web.context.request.async.AsyncRequestTimeoutException(),
                new ServletWebRequest(new MockHttpServletRequest("POST", "/api/contratos/1/copiloto/chat/en-vivo")),
                respuesta);

        assertThat(respuesta.getStatus()).isEqualTo(503);
        assertThat(respuesta.getContentAsByteArray()).isEmpty();
    }

    @Test
    void todaRespuestaDeErrorConservaLaMismaForma() throws Exception {
        mockMvc.perform(get("/api/ruta-que-no-existe")
                        .header("Authorization", "Bearer " + login("administrador@soy.sena.edu.co", "Admin123*")))
                .andExpect(jsonPath("$.status").exists())
                .andExpect(jsonPath("$.error").exists())
                .andExpect(jsonPath("$.message").exists())
                .andExpect(jsonPath("$.path").exists())
                .andExpect(jsonPath("$.timestamp").exists());
    }

    /**
     * PDF de una página <b>con texto extraíble</b>, generado con PDFBox.
     *
     * Tiene que llevar texto de verdad: {@code ExtraccionContratoService} se
     * detiene antes de llamar a Ollama si el PDF no tiene texto legible (caso
     * de un escaneo sin OCR). Con un PDF sin texto la prueba pasaría por el
     * camino equivocado y nunca ejercitaría el fallo de la IA.
     */
    private byte[] pdfConTextoExtraible() throws Exception {
        try (PDDocument documento = new PDDocument();
             java.io.ByteArrayOutputStream salida = new java.io.ByteArrayOutputStream()) {
            PDPage pagina = new PDPage();
            documento.addPage(pagina);
            try (PDPageContentStream contenido = new PDPageContentStream(documento, pagina)) {
                contenido.beginText();
                contenido.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 12);
                contenido.newLineAtOffset(72, 700);
                contenido.showText("ACTA DE INICIO - Contrato CO1.PCCNTR.PRUEBA");
                contenido.newLineAtOffset(0, -20);
                contenido.showText("Objeto: prueba automatizada del contrato de errores.");
                contenido.endText();
            }
            documento.save(salida);
            return salida.toByteArray();
        }
    }

    private String login(String email, String password) throws Exception {
        String body = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"%s\",\"password\":\"%s\"}".formatted(email, password)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readValue(body, AuthResponse.class).token();
    }
}
