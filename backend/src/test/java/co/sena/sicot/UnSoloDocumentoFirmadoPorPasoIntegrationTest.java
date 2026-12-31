package co.sena.sicot;

import co.sena.sicot.dto.auth.AuthResponse;
import co.sena.sicot.entity.Documento;
import co.sena.sicot.entity.enums.EstadoDocumento;
import co.sena.sicot.entity.enums.TipoDocumento;
import co.sena.sicot.repository.ContratoRepository;
import co.sena.sicot.repository.DocumentoRepository;
import co.sena.sicot.repository.SubetapaRepository;
import co.sena.sicot.service.HuellaDeDocumento;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Un paso del proceso tiene un solo documento formal firmado.
 *
 * <p>La revisión adversarial del 24-09-2026 mostró dos caminos a un duplicado:
 * un reintento tras un corte de conexión creaba un segundo borrador (que la
 * bandeja mostraba para siempre como «documento sin firmar»), y firmar después
 * ese borrador dejaba dos actas firmadas del mismo paso. Sin notas, la
 * generación no llama al modelo, así que esta prueba no necesita Ollama.
 */
class UnSoloDocumentoFirmadoPorPasoIntegrationTest extends PruebaDeIntegracion {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private DocumentoRepository documentoRepository;

    @Autowired
    private ContratoRepository contratoRepository;

    @Autowired
    private SubetapaRepository subetapaRepository;

    private String supervisor;
    private long contratoId;
    private long subetapaId;

    @BeforeEach
    void preparar() throws Exception {
        String gestion = login("gestion@soy.sena.edu.co", "Gestion123*");
        supervisor = login("supervisor@soy.sena.edu.co", "Supervisor123*");
        String admin = login("administrador@soy.sena.edu.co", "Admin123*");
        long idSupervisor = objectMapper.readTree(loginBody("supervisor@soy.sena.edu.co", "Supervisor123*"))
                .get("usuarioId").asLong();

        String creado = mockMvc.perform(post("/api/contratos")
                        .header("Authorization", "Bearer " + gestion)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"numeroContrato":"CO1.PCCNTR.UN-SOLO-DOC","objeto":"Contrato de la prueba de duplicados",
                                 "valor":1000000,"fechaInicio":"2026-01-01","fechaFin":"2026-12-31",
                                 "supervisorId":%d}""".formatted(idSupervisor)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        contratoId = objectMapper.readTree(creado).get("id").asLong();

        JsonNode etapas = objectMapper.readTree(mockMvc.perform(get("/api/contratos/{id}/etapas", contratoId)
                        .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        subetapaId = etapas.get(2).get("subEtapas").get(3).get("id").asLong(); // 3.4, el Informe de Supervisión

        String miFirma = mockMvc.perform(get("/api/firmas/mia").header("Authorization", "Bearer " + supervisor))
                .andReturn().getResponse().getContentAsString();
        if (!objectMapper.readTree(miFirma).get("tieneFirmaActiva").asBoolean()) {
            mockMvc.perform(post("/api/firmas")
                            .header("Authorization", "Bearer " + admin)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"usuarioId\":" + idSupervisor + "}"))
                    .andExpect(status().isCreated());
        }
    }

    @Test
    void unReintentoDevuelveElMismoBorradorYUnaVezFirmadoNoSeGeneraOtro() throws Exception {
        long primero = generar().get("id").asLong();
        JsonNode reintento = generar();
        assertThat(reintento.get("id").asLong()).isEqualTo(primero);

        mockMvc.perform(post("/api/contratos/{c}/documentos/{id}/firmar", contratoId, primero)
                        .header("Authorization", "Bearer " + supervisor)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"huellaRevisada\":\"" + reintento.get("huellaDelBorrador").asString()
                                + "\",\"contrasena\":\"Supervisor123*\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/contratos/{c}/documentos/generar", contratoId)
                        .header("Authorization", "Bearer " + supervisor)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"tipo\":\"INFORME_SUPERVISION\",\"subetapaId\":" + subetapaId + "}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("Ya hay un «Informe de Supervisión» firmado")));
    }

    @Test
    void unBorradorDuplicadoHeredadoNoSePuedeFirmarSiYaHayUnoFirmado() throws Exception {
        JsonNode generado = generar();
        long primero = generado.get("id").asLong();
        mockMvc.perform(post("/api/contratos/{c}/documentos/{id}/firmar", contratoId, primero)
                        .header("Authorization", "Bearer " + supervisor)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"huellaRevisada\":\"" + generado.get("huellaDelBorrador").asString()
                                + "\",\"contrasena\":\"Supervisor123*\"}"))
                .andExpect(status().isOk());

        // Un borrador duplicado como los que dejaba la versión anterior.
        Documento duplicado = new Documento();
        duplicado.setContrato(contratoRepository.findById(contratoId).orElseThrow());
        duplicado.setSubetapa(subetapaRepository.findById(subetapaId).orElseThrow());
        duplicado.setNombre(documentoRepository.findById(primero).orElseThrow().getNombre());
        duplicado.setTipo(TipoDocumento.PDF);
        duplicado.setContentType("application/pdf");
        duplicado.setContenido("%PDF-1.4 duplicado".getBytes(StandardCharsets.UTF_8));
        duplicado.setTamanioBytes(18L);
        duplicado.setEstado(EstadoDocumento.PENDIENTE);
        duplicado.setGeneradoPorIa(true);
        long idDuplicado = documentoRepository.save(duplicado).getId();

        mockMvc.perform(post("/api/contratos/{c}/documentos/{id}/firmar", contratoId, idDuplicado)
                        .header("Authorization", "Bearer " + supervisor)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"huellaRevisada\":\"" + HuellaDeDocumento.calcular(duplicado.getContenido())
                                + "\",\"contrasena\":\"Supervisor123*\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("Ya hay un")));
    }

    /**
     * El Informe de Supervisión es periódico: con el 01 firmado se hace el 02,
     * y el 01 no se repite (31-12-2026). El firmado sin número, de antes de la
     * V33, cuenta como el 01.
     */
    @Test
    void conElInformeUnoFirmadoSeHaceElDosYNoOtroUno() throws Exception {
        firmar(generar());

        generarCon("{\"informeNumero\":\"1\"}").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("Ya hay un «Informe de Supervisión Nro. 01» firmado")));

        JsonNode dos = objectMapper.readTree(generarCon("{\"informeNumero\":\"2\",\"periodoHasta\":\"30/06/2026\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nombre")
                        .value("Informe de Supervisión Nro. 02 — CO1.PCCNTR.UN-SOLO-DOC"))
                .andExpect(jsonPath("$.numeroInforme").value("02"))
                .andExpect(jsonPath("$.periodoHasta").value("2026-06-30"))
                .andReturn().getResponse().getContentAsString());
        JsonNode otraVez = objectMapper.readTree(generarCon("{\"informeNumero\":\"02\"}").andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        assertThat(otraVez.get("id").asLong()).isEqualTo(dos.get("id").asLong());
        firmar(otraVez);

        mockMvc.perform(get("/api/contratos/{c}/documentos", contratoId)
                        .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[?(@.numeroInforme == '02')].fechaFirma").isNotEmpty());
    }

    /** Un borrador sin número y el mismo ya numerado son un solo informe, no dos. */
    @Test
    void unBorradorSinNumeroSeVuelveElDelNumeroQueSeEscribe() throws Exception {
        long id = generar().get("id").asLong();
        generarCon("{\"informeNumero\":\"3\"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value((int) id)).andExpect(jsonPath("$.numeroInforme").value("03"));
        // Y con otro número ya no es ese: cada periodo tiene el suyo.
        generarCon("{\"informeNumero\":\"4\"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(org.hamcrest.Matchers.not((int) id)));
    }

    /** Lo del contrato vuelve en cualquier equipo; las cédulas y las cuentas no se guardan. */
    @Test
    void loQueSeEscribioDelContratoVuelveParaElSiguienteDocumento() throws Exception {
        generarCon("{\"formaDePago\":\"Pagos parciales\",\"cedulaSupervisor\":\"1020304050\",\"numeroFactura\":\"FE1\"}")
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/contratos/{c}/documentos/datos-recordados", contratoId)
                        .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.datos.formaDePago").value("Pagos parciales"))
                .andExpect(jsonPath("$.datos.length()").value(1))
                .andExpect(jsonPath("$.tablas").isEmpty());
    }

    @Test
    void elBorradorEnWordSeDescargaYNoDejaNadaEnElExpediente() throws Exception {
        byte[] docx = mockMvc.perform(post("/api/contratos/{c}/documentos/borrador-word", contratoId)
                        .header("Authorization", "Bearer " + supervisor)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"tipo\":\"INFORME_SUPERVISION\",\"notas\":\"Se recibió todo.\"}"))
                .andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header()
                        .string("Content-Disposition", containsString(".docx")))
                .andReturn().getResponse().getContentAsByteArray();
        assertThat(docx).startsWith('P', 'K');
        assertThat(documentoRepository.listarPorContrato(contratoId)).isEmpty();
    }

    private void firmar(JsonNode generado) throws Exception {
        mockMvc.perform(post("/api/contratos/{c}/documentos/{id}/firmar", contratoId, generado.get("id").asLong())
                        .header("Authorization", "Bearer " + supervisor)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"huellaRevisada\":\"" + generado.get("huellaDelBorrador").asString()
                                + "\",\"contrasena\":\"Supervisor123*\"}"))
                .andExpect(status().isOk());
    }

    private org.springframework.test.web.servlet.ResultActions generarCon(String datos) throws Exception {
        return mockMvc.perform(post("/api/contratos/{c}/documentos/generar", contratoId)
                .header("Authorization", "Bearer " + supervisor)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"tipo\":\"INFORME_SUPERVISION\",\"subetapaId\":" + subetapaId + ",\"datos\":" + datos + "}"));
    }

    private JsonNode generar() throws Exception {
        String r = mockMvc.perform(post("/api/contratos/{c}/documentos/generar", contratoId)
                        .header("Authorization", "Bearer " + supervisor)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"tipo\":\"INFORME_SUPERVISION\",\"subetapaId\":" + subetapaId + "}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(r);
    }

    private String login(String email, String password) throws Exception {
        return objectMapper.readValue(loginBody(email, password), AuthResponse.class).token();
    }

    private String loginBody(String email, String password) throws Exception {
        return mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
    }
}
