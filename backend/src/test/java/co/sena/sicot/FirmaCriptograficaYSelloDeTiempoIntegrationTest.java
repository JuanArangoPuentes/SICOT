package co.sena.sicot;

import co.sena.sicot.dto.auth.AuthResponse;
import co.sena.sicot.service.ClavesDePrueba;
import co.sena.sicot.service.ClienteTsa;
import co.sena.sicot.service.FirmaCriptograficaService;
import co.sena.sicot.service.SelloDeTiempoService;
import co.sena.sicot.service.TsaSimulada;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.time.Duration;
import java.util.Base64;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.notNullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * La firma criptográfica de SICOT y el sello de tiempo de extremo a extremo —
 * ver {@code V31__firma_criptografica_y_sello_de_tiempo.sql}.
 *
 * <p>La clave de firma se genera al cargar la clase y la autoridad de sellado
 * es {@link TsaSimulada}: ninguna clave privada vive en el repositorio y
 * ninguna prueba sale a la red.
 */
class FirmaCriptograficaYSelloDeTiempoIntegrationTest extends PruebaDeIntegracion {

    private static final KeyPair CLAVE_DE_SICOT = ClavesDePrueba.ec();
    private static final TsaSimulada TSA = new TsaSimulada();
    private static final byte[] PDF = ArchivoDePrueba.pdfDeUnaPagina("acta de inicio del contrato");
    private static final AtomicInteger SECUENCIA = new AtomicInteger(1);

    @DynamicPropertySource
    static void configurarFirma(DynamicPropertyRegistry registro) {
        registro.add("sicot.firma.clave-privada", () -> ClavesDePrueba.pkcs8Pem(CLAVE_DE_SICOT));
        registro.add("sicot.firma.tsa.url", () -> "https://tsa.prueba.invalid/tsr");
        registro.add("sicot.firma.tsa.tiempo-de-espera", () -> "PT2S");
    }

    @TestConfiguration
    static class AutoridadSimulada {
        @Bean
        @Primary
        ClienteTsa autoridadDeSelladoSimulada() {
            return TSA;
        }
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private TransactionTemplate transactionTemplate;

    @Autowired
    private EntityManager entityManager;

    private long contratoId;
    private String gestion;
    private String supervisor;

    @BeforeEach
    void preparar() throws Exception {
        TSA.modo(TsaSimulada.Modo.RESPONDE);
        gestion = login("gestion@soy.sena.edu.co", "Gestion123*");
        supervisor = login("supervisor@soy.sena.edu.co", "Supervisor123*");
        contratoId = crearContratoAsignadoAlSupervisor();
        asegurarFirmaDelSupervisor();
    }

    @Test
    void firmarDejaLaFirmaDeSicotYElSelloYAmbosVerifican() throws Exception {
        long id = subirYFirmar("Acta con firma criptográfica");

        JsonNode verificacion = verificacion(id);
        assertThat(verificacion.get("estado").asString()).isEqualTo("INTEGRO");
        assertThat(verificacion.get("firmaCriptografica").asString()).isEqualTo("VALIDA");
        assertThat(verificacion.get("firmaAlgoritmo").asString()).isEqualTo("SHA256withECDSA");
        assertThat(verificacion.get("selloDeTiempo").asString()).isEqualTo("VALIDO");
        assertThat(verificacion.get("selloAutoridad").asString()).isEqualTo("https://tsa.prueba.invalid/tsr");
        assertThat(verificacion.get("selloFecha").isNull()).isFalse();
        assertThat(verificacion.get("mensaje").asString())
                .contains("firma criptográfica de SICOT")
                .contains("Sello de tiempo de https://tsa.prueba.invalid/tsr")
                .contains("hora de Colombia")
                // Sin FIRMA_TSA_CERTIFICADO_ARCHIVO, VALIDO no prueba quién selló.
                .contains("no tiene fijado el certificado de esa autoridad");

        // Lo que se le entrega a un tercero basta para comprobarlo sin SICOT.
        byte[] clavePublica = Base64.getDecoder().decode(verificacion.get("clavePublica").asString());
        assertThat(clavePublica).isEqualTo(CLAVE_DE_SICOT.getPublic().getEncoded());
        Signature tercero = Signature.getInstance("SHA256withECDSA");
        tercero.initVerify(KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(clavePublica)));
        tercero.update(PDF);
        assertThat(tercero.verify(Base64.getDecoder().decode(verificacion.get("firma").asString()))).isTrue();

        mockMvc.perform(get("/api/contratos/{c}/documentos/{id}/archivo", contratoId, id)
                        .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isOk())
                .andExpect(header().string("X-SICOT-Integridad", "INTEGRO"))
                .andExpect(header().string("X-SICOT-Firma", "VALIDA"))
                .andExpect(header().string("X-SICOT-Sello", "VALIDO"));
    }

    /** Lo que pidió Juan: si la autoridad no responde, la firma se guarda igual y queda sin sello. */
    @Test
    void siLaAutoridadNoRespondeElDocumentoQuedaFirmadoSinSello() throws Exception {
        TSA.modo(TsaSimulada.Modo.CAIDA);

        long id = subirYFirmar("Acta firmada con la autoridad caída");

        JsonNode verificacion = verificacion(id);
        assertThat(verificacion.get("estado").asString()).isEqualTo("INTEGRO");
        assertThat(verificacion.get("firmaCriptografica").asString()).isEqualTo("VALIDA");
        assertThat(verificacion.get("selloDeTiempo").asString()).isEqualTo("SIN_SELLO");
        assertThat(verificacion.get("mensaje").asString()).contains("No tiene sello de tiempo");
        mockMvc.perform(get("/api/contratos/{c}/documentos/{id}/archivo", contratoId, id)
                        .header("Authorization", "Bearer " + supervisor))
                .andExpect(header().string("X-SICOT-Sello", "SIN_SELLO"));
    }

    /**
     * La firma criptográfica detecta la alteración por su cuenta, aunque
     * falten la huella y el HMAC (como si alguien los hubiera borrado).
     */
    @Test
    void unContenidoAlteradoInvalidaLaFirmaCriptograficaAunqueFaltenLasHuellas() throws Exception {
        long id = subirYFirmar("Acta que será alterada");

        actualizar("UPDATE Documento d SET d.contenido = :valor WHERE d.id = :id",
                "%PDF-1.4 CONTENIDO SUSTITUIDO".getBytes(StandardCharsets.UTF_8), id);
        actualizar("UPDATE Documento d SET d.firmaHashSha256 = :valor WHERE d.id = :id", null, id);
        actualizar("UPDATE Documento d SET d.firmaHmacSha256 = :valor WHERE d.id = :id", null, id);

        JsonNode verificacion = verificacion(id);
        assertThat(verificacion.get("estado").asString()).isEqualTo("ALTERADO");
        assertThat(verificacion.get("firmaCriptografica").asString()).isEqualTo("INVALIDA");
        assertThat(verificacion.get("mensaje").asString()).contains("no corresponde al contenido actual");
        mockMvc.perform(get("/api/contratos/{c}/documentos/{id}/archivo", contratoId, id)
                        .header("Authorization", "Bearer " + supervisor))
                .andExpect(header().string("X-SICOT-Integridad", "ALTERADO"))
                .andExpect(header().string("X-SICOT-Firma", "INVALIDA"));
    }

    /**
     * Quien tiene acceso de escritura a la base cambia el contenido y lo vuelve
     * a firmar con una clave suya, guardando su clave pública en la fila. La
     * firma corresponde a los bytes, pero la clave no es de SICOT, y se dice.
     */
    @Test
    void unaFirmaRehechaConOtraClaveSeReportaComoClaveNoReconocida() throws Exception {
        long id = subirYFirmar("Acta re-firmada por un intruso");
        byte[] alterado = "%PDF-1.4 CONTENIDO DEL INTRUSO".getBytes(StandardCharsets.UTF_8);
        FirmaCriptograficaService.Firma delIntruso = new FirmaCriptograficaService(
                ClavesDePrueba.pkcs8Pem(ClavesDePrueba.ec()), "", "").firmar(alterado).orElseThrow();

        actualizar("UPDATE Documento d SET d.contenido = :valor WHERE d.id = :id", alterado, id);
        actualizar("UPDATE Documento d SET d.firmaCripto = :valor WHERE d.id = :id", delIntruso.firmaBase64(), id);
        actualizar("UPDATE Documento d SET d.firmaCriptoClavePublica = :valor WHERE d.id = :id",
                delIntruso.clavePublicaBase64(), id);
        actualizar("UPDATE Documento d SET d.firmaCriptoHuellaClave = :valor WHERE d.id = :id",
                delIntruso.huellaClave(), id);

        JsonNode verificacion = verificacion(id);
        assertThat(verificacion.get("firmaCriptografica").asString()).isEqualTo("CLAVE_NO_RECONOCIDA");
        // El HMAC, con la llave que el intruso no tiene, sigue sin coincidir.
        assertThat(verificacion.get("estado").asString()).isEqualTo("ALTERADO");
        assertThat(verificacion.get("mensaje").asString()).contains("no reconoce como de SICOT");
        // Y el sello, que era de la firma original, ya no corresponde a la nueva.
        assertThat(verificacion.get("selloDeTiempo").asString()).isEqualTo("INVALIDO");
    }

    @Test
    void unSelloCambiadoPorElDeOtraFirmaNoVale() throws Exception {
        long id = subirYFirmar("Acta con el sello cambiado");
        String otroSello = new SelloDeTiempoService(TSA, "https://tsa.prueba.invalid/tsr", Duration.ofSeconds(2), "")
                .sellar("otra firma".getBytes(StandardCharsets.UTF_8)).orElseThrow().tokenBase64();

        actualizar("UPDATE Documento d SET d.firmaSelloTiempo = :valor WHERE d.id = :id", otroSello, id);

        JsonNode verificacion = verificacion(id);
        assertThat(verificacion.get("estado").asString()).isEqualTo("INTEGRO");
        assertThat(verificacion.get("selloDeTiempo").asString()).isEqualTo("INVALIDO");
        assertThat(verificacion.get("mensaje").asString()).contains("sello de tiempo no es válido");
    }

    @Test
    void unDocumentoSinFirmarNoTieneFirmaNiSello() throws Exception {
        long id = subir("Documento sin firmar");

        mockMvc.perform(get("/api/contratos/{c}/documentos/{id}/verificacion", contratoId, id)
                        .header("Authorization", "Bearer " + gestion))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("SIN_FIRMA"))
                .andExpect(jsonPath("$.firmaCriptografica").value("SIN_FIRMA"))
                .andExpect(jsonPath("$.selloDeTiempo").value("SIN_SELLO"))
                .andExpect(jsonPath("$.mensaje").value("Este documento todavía no está firmado."));
    }

    // ── Utilidades ──────────────────────────────────────────────────────────

    private long subirYFirmar(String nombre) throws Exception {
        long id = subir(nombre);
        mockMvc.perform(post("/api/contratos/{c}/documentos/{id}/firmar", contratoId, id)
                        .header("Authorization", "Bearer " + supervisor)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"contrasena\":\"Supervisor123*\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.firmaId", notNullValue()));
        return id;
    }

    private JsonNode verificacion(long id) throws Exception {
        return objectMapper.readTree(mockMvc.perform(get("/api/contratos/{c}/documentos/{id}/verificacion",
                        contratoId, id)
                        .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
    }

    private void actualizar(String jpql, Object valor, long id) {
        transactionTemplate.executeWithoutResult(estado ->
                entityManager.createQuery(jpql)
                        .setParameter("valor", valor)
                        .setParameter("id", id)
                        .executeUpdate());
    }

    private long subir(String nombre) throws Exception {
        String creado = mockMvc.perform(multipart("/api/contratos/{c}/documentos", contratoId)
                        .file(new MockMultipartFile("archivo", "doc.pdf", "application/pdf", PDF))
                        .param("nombre", nombre)
                        .header("Authorization", "Bearer " + gestion))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(creado).get("id").asLong();
    }

    private long crearContratoAsignadoAlSupervisor() throws Exception {
        String numero = "CO1.PCCNTR.FIRMA" + SECUENCIA.getAndIncrement();
        String creado = mockMvc.perform(post("/api/contratos")
                        .header("Authorization", "Bearer " + gestion)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"numeroContrato":"%s","objeto":"Contrato para pruebas de firma criptográfica",
                                 "valor":1000000}
                                """.formatted(numero)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        long id = objectMapper.readTree(creado).get("id").asLong();
        mockMvc.perform(patch("/api/contratos/{id}/supervisor", id)
                        .header("Authorization", "Bearer " + gestion)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"supervisorId\":" + idDe("supervisor@soy.sena.edu.co", "Supervisor123*") + "}"))
                .andExpect(status().isOk());
        return id;
    }

    private void asegurarFirmaDelSupervisor() throws Exception {
        String miFirma = mockMvc.perform(get("/api/firmas/mia")
                        .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        if (objectMapper.readTree(miFirma).get("tieneFirmaActiva").asBoolean()) {
            return;
        }
        String admin = login("administrador@soy.sena.edu.co", "Admin123*");
        mockMvc.perform(post("/api/firmas")
                        .header("Authorization", "Bearer " + admin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"usuarioId\":" + idDe("supervisor@soy.sena.edu.co", "Supervisor123*") + "}"))
                .andExpect(status().isCreated());
    }

    private long idDe(String email, String password) throws Exception {
        return objectMapper.readTree(loginBody(email, password)).get("usuarioId").asLong();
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
