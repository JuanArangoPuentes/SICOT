package co.sena.sicot;

import co.sena.sicot.dto.auth.AuthResponse;
import co.sena.sicot.ia.PdfTextExtractor;
import co.sena.sicot.repository.DocumentoRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;

import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * El expediente completo de un contrato: los cinco documentos formales del
 * supervisor, uno detrás de otro, sobre el mismo contrato y en el orden del
 * GCCON-P-010.
 *
 * <h2>Qué añade esto a lo que ya estaba probado</h2>
 * {@link DocumentoFormalDeExtremoAExtremoIntegrationTest} prueba muy bien un
 * documento a la vez —el certificado y el informe final, con su firma, su
 * descarga y su integridad— y cada una de sus pruebas arranca con un contrato
 * recién creado. Eso deja sin comprobar justo lo que el supervisor hace de
 * verdad: llevar <b>un</b> contrato de principio a fin acumulando sus cinco
 * documentos en el mismo expediente.
 *
 * <p>La diferencia no es cosmética. Lo que solo aparece cuando los cinco
 * conviven es si se estorban entre sí: si el borrador de uno se reutiliza por
 * error para otro, si al firmar el tercero se mueve algo del primero, si dos
 * caen en el mismo sub-paso, si el expediente termina con cinco documentos o
 * con cuatro y un duplicado. Un contrato por prueba no puede enseñar nada de
 * eso.
 *
 * <h2>Los cinco, y por qué el primero va por otro camino</h2>
 * <ol>
 *   <li><b>Acta de Inicio (GCCON-F-018)</b> — <i>cargada</i>, no generada.
 *       SICOT no la arma: la elabora la Unidad de Contratación y la manda por
 *       correo. El supervisor la firma fuera, la devuelve y carga en SICOT el
 *       PDF firmado. La API rechaza a propósito generarla, y eso también se
 *       comprueba aquí: es el único de los cinco cuyo camino correcto es la
 *       carga.</li>
 *   <li><b>Informe de Supervisión (GCCON-F-031)</b> — sub-paso 3.4.</li>
 *   <li><b>Acta de Recibo a Satisfacción (GIL-F-010)</b> — sub-paso 4.3.</li>
 *   <li><b>Certificación de cumplimiento</b> — sub-paso 5.3. Es el único sin
 *       código oficial confirmado: en el Centro la llaman «ESUCON», y el
 *       catálogo lo dice con esas palabras en vez de inventarse uno.</li>
 *   <li><b>Informe Final de Supervisión (GCCON-F-030)</b> — sub-paso 6.3.</li>
 * </ol>
 *
 * <p>Los cuatro que SICOT sí arma se piden con los datos que el contrato no
 * tiene, se firman con la huella del borrador que el supervisor revisó, se
 * bajan y se comprueba que lo descargado es exactamente lo que se firmó.
 *
 * <p>Desde el 28-12-2026 el recorrido comprueba también lo que pedía
 * MDL-225 y no estaba aquí: que solo el supervisor asignado puede firmar
 * (Gestión y el administrador no), que reintentar la generación de un paso ya
 * firmado no deja un sexto documento, y que cada documento queda una sola vez
 * en la bitácora del contrato.
 *
 * <p>Sin notas que redactar no se llama al modelo, así que esta prueba no
 * necesita Ollama: lo que comprueba es el recorrido del expediente, no la
 * redacción.
 */
class LosCincoDocumentosDeUnMismoContratoIntegrationTest extends PruebaDeIntegracion {

    /** El acta de inicio no se genera: su sitio en el expediente se gana cargándola. */
    private static final String ACTA_DE_INICIO = "Acta de inicio firmada.pdf";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private DocumentoRepository documentoRepository;

    private String supervisor;
    private String gestion;
    private String admin;
    private long contratoId;
    private String numeroContrato;

    @BeforeEach
    void preparar() throws Exception {
        gestion = login("gestion@soy.sena.edu.co", "Gestion123*");
        supervisor = login("supervisor@soy.sena.edu.co", "Supervisor123*");
        admin = login("administrador@soy.sena.edu.co", "Admin123*");
        long idSupervisor = objectMapper.readTree(loginBody("supervisor@soy.sena.edu.co", "Supervisor123*"))
                .get("usuarioId").asLong();

        numeroContrato = "CO1.PCCNTR.8151685-CINCO";
        String creado = mockMvc.perform(post("/api/contratos")
                        .header("Authorization", "Bearer " + gestion)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"numeroContrato":"%s","objeto":"CONTRATAR EL SUMINISTRO DE MATERIALES",
                                 "valor":99067527,"fechaInicio":"2025-08-01","fechaFin":"2025-12-15",
                                 "contratista":"EQUISUMINISTROS Y CONSTRUCCIONES SAS","contratistaNit":"900352345",
                                 "supervisorId":%d}""".formatted(numeroContrato, idSupervisor)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        contratoId = objectMapper.readTree(creado).get("id").asLong();

        // La firma del supervisor es lo que permite cerrar cada sub-paso: sin
        // ella los cuatro documentos se generarían y ninguno podría firmarse.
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
    void losCincoDocumentosDelSupervisorConvivenEnElExpedienteDeUnMismoContrato() throws Exception {
        // 1. El acta de inicio: SICOT se niega a armarla, y con razón.
        mockMvc.perform(post("/api/contratos/{c}/documentos/generar", contratoId)
                        .header("Authorization", "Bearer " + supervisor)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"tipo\":\"ACTA_INICIO\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message",
                        org.hamcrest.Matchers.containsString("SICOT ya no arma el Acta de Inicio")));

        long actaId = cargarElActaDeInicioFirmada();

        // 2 a 5. Los cuatro que SICOT sí arma, cada uno en su sub-paso.
        Map<String, Long> generados = new LinkedHashMap<>();
        generados.put("INFORME_SUPERVISION", generarFirmarYComprobar("INFORME_SUPERVISION", subpaso("3.4"),
                """
                        "informeNumero":"1","periodoDesde":"01/09/2025","periodoHasta":"30/09/2025",
                        "aseguradora":"SEGUROS MUNDIAL","numeroPoliza":"CVA-100010967",
                        "numeroFactura":"FE 547","valorFacturado":"$39.400.634,00\"""",
                "SEGUROS MUNDIAL"));
        generados.put("ACTA_RECIBO", generarFirmarYComprobar("ACTA_RECIBO", subpaso("4.3"),
                """
                        "actaNumero":"1","codigoCentroCosto":"36-02-00-0005-920510",
                        "tipoAdquisicion":"CONTRATO","tipoEntrega":"SUMINISTRO",
                        "cantidadDevolutivos":"0","cantidadConsumo":"26","cargoSupervisor":"INSTRUCTOR\"""",
                "36-02-00-0005-920510"));
        generados.put("CERTIFICACION_CUMPLIMIENTO", generarFirmarYComprobar("CERTIFICACION_CUMPLIMIENTO",
                subpaso("5.3"),
                """
                        "numeroFactura":"FE 547","fechaFactura":"03/11/2025",
                        "valorFactura":"$39.400.634,00","banco":"Bancolombia\"""",
                "FE 547"));
        generados.put("INFORME_FINAL", generarFirmarYComprobar("INFORME_FINAL", subpaso("6.3"),
                """
                        "numeroCdp":"11125","fechaCdp":"07/02/2025","valorFinal":"$99.067.527,00\"""",
                "11125"));

        // Cinco documentos distintos: ninguno se reutilizó como borrador de otro.
        List<Long> todos = new ArrayList<>(generados.values());
        todos.add(actaId);
        assertThat(todos).as("el expediente debe tener cinco documentos, uno por formato")
                .doesNotHaveDuplicates()
                .hasSize(5);

        // Y los cinco siguen en el expediente del contrato, no solo el último.
        JsonNode expediente = objectMapper.readTree(mockMvc.perform(
                        get("/api/contratos/{c}/documentos", contratoId)
                                .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        List<Long> enElExpediente = new ArrayList<>();
        expediente.forEach(d -> enElExpediente.add(d.get("id").asLong()));
        assertThat(enElExpediente).as("los cinco documentos tienen que seguir estando")
                .containsAll(todos);

        // Firmar el último no alteró lo firmado antes: los cuatro generados
        // siguen íntegros al final del recorrido, no solo justo después de su
        // propia firma.
        for (Map.Entry<String, Long> documento : generados.entrySet()) {
            mockMvc.perform(get("/api/contratos/{c}/documentos/{id}/verificacion", contratoId, documento.getValue())
                            .header("Authorization", "Bearer " + supervisor))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.estado").value("INTEGRO"));
        }

        // Reintentar cualquiera de los cuatro en su sub-paso ya no crea otro:
        // el paso tiene su documento firmado y la API lo dice.
        for (Map.Entry<String, String> paso : Map.of("INFORME_SUPERVISION", "3.4", "ACTA_RECIBO", "4.3",
                "CERTIFICACION_CUMPLIMIENTO", "5.3", "INFORME_FINAL", "6.3").entrySet()) {
            mockMvc.perform(post("/api/contratos/{c}/documentos/generar", contratoId)
                            .header("Authorization", "Bearer " + supervisor)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"tipo\":\"%s\",\"subetapaId\":%d}"
                                    .formatted(paso.getKey(), subpaso(paso.getValue()))))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.message", org.hamcrest.Matchers.containsString("firmado")));
        }
        JsonNode despuesDeReintentar = objectMapper.readTree(mockMvc.perform(
                        get("/api/contratos/{c}/documentos", contratoId)
                                .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        assertThat(despuesDeReintentar.size()).as("un reintento no puede dejar un sexto documento").isEqualTo(5);

        // Y cada documento quedó registrado en la bitácora del contrato, una
        // sola vez: generado y firmado los cuatro que SICOT arma, cargada el acta.
        JsonNode registros = objectMapper.readTree(mockMvc.perform(
                        get("/api/contratos/{c}/registros", contratoId)
                                .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        Map<String, Integer> porAccion = new LinkedHashMap<>();
        registros.forEach(r -> porAccion.merge(r.get("accion").asString(), 1, Integer::sum));
        assertThat(porAccion).as("la bitácora del contrato tras los cinco documentos")
                .containsEntry("DOCUMENTO_GENERADO", 4)
                .containsEntry("DOCUMENTO_FIRMADO", 4)
                .containsEntry("DOCUMENTO_CARGADO", 1);
    }

    /**
     * Los cuatro formatos que SICOT arma llevan el código oficial que les
     * corresponde, y el que no tiene código confirmado lo dice en vez de
     * inventárselo.
     *
     * <p>Va aparte del recorrido porque comprueba otra cosa: no que el
     * expediente se llene, sino que cada documento se presente como el formato
     * que dice ser. Es la parte que GCCON-M-002 sostiene — un informe de
     * supervisión sin «GCCON-F-031» al pie no es el formato, es un parecido.
     */
    @Test
    void cadaFormatoSePresentaConElCodigoOficialQueLeCorresponde() throws Exception {
        JsonNode plantillas = objectMapper.readTree(mockMvc.perform(get("/api/ia/plantillas")
                        .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());

        Map<String, String> codigoPorTipo = new LinkedHashMap<>();
        plantillas.forEach(p -> codigoPorTipo.put(p.get("tipo").asString(), p.get("codigo").asString()));

        assertThat(codigoPorTipo)
                .as("el catálogo de lo que SICOT arma: cuatro formatos, sin el acta de inicio")
                .containsEntry("INFORME_SUPERVISION", "GCCON-F-031")
                .containsEntry("ACTA_RECIBO", "GIL-F-010")
                .containsEntry("INFORME_FINAL", "GCCON-F-030")
                // No es un descuido: la Certificación de cumplimiento no tiene
                // código oficial confirmado, y el catálogo prefiere decirlo a
                // ponerle «ESUCON» —como la llaman en el Centro— haciéndolo
                // pasar por un código del sistema de calidad.
                .containsEntry("CERTIFICACION_CUMPLIMIENTO", "PENDIENTE_DE_DEFINIR")
                .doesNotContainKey("ACTA_INICIO");

        // El código no se queda en el catálogo: viaja impreso en el PDF, que es
        // donde lo busca quien recibe el documento.
        long informe = generarFirmarYComprobar("INFORME_SUPERVISION", subpaso("3.4"),
                "\"informeNumero\":\"1\"", null);
        String texto = new PdfTextExtractor().extraerTexto(
                documentoRepository.findById(informe).orElseThrow().getContenido());
        assertThat(texto).as("el PDF del informe tiene que llevar su código y su versión")
                .contains("GCCON-F-031");
    }

    /**
     * Carga el acta de inicio ya firmada, que es como llega: un PDF que el
     * supervisor firmó fuera de SICOT.
     */
    private long cargarElActaDeInicioFirmada() throws Exception {
        String cargada = mockMvc.perform(multipart("/api/contratos/{c}/documentos", contratoId)
                        .file(new MockMultipartFile("archivo", ACTA_DE_INICIO, "application/pdf",
                                ArchivoDePrueba.pdfDeUnaPagina(
                                        "ACTA DE INICIO GCCON-F-018 — " + numeroContrato)))
                        .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        long id = objectMapper.readTree(cargada).get("id").asLong();

        // Que se haya guardado no basta: tiene que poder bajarse y abrirse. Los
        // documentos de demostración cargados antes del 20-10-2026 pasaban lo
        // primero y fallaban lo segundo.
        MockHttpServletResponse descarga = mockMvc.perform(
                        get("/api/contratos/{c}/documentos/{id}/archivo", contratoId, id)
                                .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isOk())
                .andReturn().getResponse();
        assertThat(new PdfTextExtractor().extraerTexto(descarga.getContentAsByteArray()))
                .contains("GCCON-F-018");
        return id;
    }

    /**
     * Genera un documento en su sub-paso, lo firma con la huella del borrador
     * revisado, lo baja y comprueba que lo descargado es exactamente lo que se
     * firmó. Devuelve su id para poder volver a mirarlo al final.
     *
     * @param textoEsperado algo que tiene que aparecer impreso en el PDF, o
     *                      {@code null} si esta llamada no lo comprueba.
     */
    private long generarFirmarYComprobar(String tipo, long subetapaId, String datos, String textoEsperado)
            throws Exception {
        String generado = mockMvc.perform(post("/api/contratos/{c}/documentos/generar", contratoId)
                        .header("Authorization", "Bearer " + supervisor)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"tipo\":\"%s\",\"subetapaId\":%d,\"datos\":{%s}}"
                                .formatted(tipo, subetapaId, datos)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").exists())
                .andReturn().getResponse().getContentAsString();
        JsonNode respuesta = objectMapper.readTree(generado);
        long id = respuesta.get("id").asLong();

        // Solo lo firma el supervisor asignado: ni Gestión, que creó el
        // contrato, ni el administrador, que le dio la firma.
        for (String ajeno : List.of(gestion, admin)) {
            int estado = mockMvc.perform(post("/api/contratos/{c}/documentos/{id}/firmar", contratoId, id)
                            .header("Authorization", "Bearer " + ajeno)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"huellaRevisada\":\"%s\",\"contrasena\":\"Gestion123*\"}"
                                    .formatted(respuesta.get("huellaDelBorrador").asString())))
                    .andReturn().getResponse().getStatus();
            assertThat(estado).as("%s lo pudo firmar alguien que no es su supervisor", tipo).isIn(403, 404);
        }
        assertThat(documentoRepository.findById(id).orElseThrow().getFirmaId())
                .as("%s quedó firmado por un intento ajeno", tipo).isNull();

        mockMvc.perform(post("/api/contratos/{c}/documentos/{id}/firmar", contratoId, id)
                        .header("Authorization", "Bearer " + supervisor)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"huellaRevisada\":\"%s\",\"contrasena\":\"Supervisor123*\"}"
                                .formatted(respuesta.get("huellaDelBorrador").asString())))
                .andExpect(status().isOk());

        MockHttpServletResponse descarga = mockMvc.perform(
                        get("/api/contratos/{c}/documentos/{id}/archivo", contratoId, id)
                                .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isOk())
                .andReturn().getResponse();
        byte[] pdf = descarga.getContentAsByteArray();

        assertThat(descarga.getHeader("X-SICOT-Integridad"))
                .as("%s bajó sin poder confirmarse que es el que se firmó", tipo)
                .isEqualTo("INTEGRO");
        String huella = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(pdf));
        assertThat(documentoRepository.findById(id).orElseThrow().getFirmaHashSha256())
                .as("lo que se descarga de %s no es byte por byte lo que se firmó", tipo)
                .isEqualTo(huella);

        String texto = new PdfTextExtractor().extraerTexto(pdf);
        assertThat(texto).as("%s salió sin la firma visible", tipo)
                .contains("Firmado electrónicamente en SICOT");
        if (textoEsperado != null) {
            assertThat(texto).as("%s no imprimió el dato que le dio el supervisor", tipo)
                    .contains(textoEsperado);
        }
        return id;
    }

    /**
     * El sub-paso por su código del GCCON-P-010 («3.4»), no por su posición en
     * la lista: si mañana se añade un sub-paso antes, la prueba debe seguir
     * mirando el mismo paso y no el de al lado.
     */
    private long subpaso(String codigo) throws Exception {
        JsonNode etapas = objectMapper.readTree(mockMvc.perform(
                        get("/api/contratos/{id}/etapas", contratoId)
                                .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        for (JsonNode etapa : etapas) {
            for (JsonNode sub : etapa.get("subEtapas")) {
                if (codigo.equals(sub.get("codigo").asString())) {
                    return sub.get("id").asLong();
                }
            }
        }
        throw new AssertionError("el contrato no trae el sub-paso " + codigo
                + ": el GCCON-P-010 sembrado cambió y esta prueba se quedó mirando a otro sitio");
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
