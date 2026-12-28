package co.sena.sicot;

import co.sena.sicot.dto.auth.AuthResponse;
import tools.jackson.databind.ObjectMapper;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.concurrent.atomic.AtomicInteger;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.notNullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Cubre dos correcciones que comparten origen: el {@code Content-Type} dejó de
 * venir del cliente, y la firma pasó a registrar la huella del contenido.
 *
 * <p>Las dos nacieron del mismo defecto de fondo — el backend se creía lo que le
 * contaba el cliente sobre un archivo, y no comprobaba nada sobre los bytes que
 * de verdad guardaba — así que conviene que se rompan juntas si alguien las
 * revierte.
 */
class IntegridadYContentTypeIntegrationTest extends PruebaDeIntegracion {

    private static final byte[] PDF = ArchivoDePrueba.pdfDeUnaPagina("acta de inicio del contrato");

    /** Cada prueba usa su propio número de contrato: la base es compartida dentro de la clase. */
    private static final AtomicInteger SECUENCIA = new AtomicInteger(1);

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
    void prepararContratoConSupervisor() throws Exception {
        gestion = login("gestion@soy.sena.edu.co", "Gestion123*");
        supervisor = login("supervisor@soy.sena.edu.co", "Supervisor123*");
        contratoId = crearContratoAsignadoAlSupervisor();
    }

    /**
     * El fallo original: el {@code Content-Type} lo elegía quien subía el
     * archivo, se guardaba tal cual y se devolvía en la descarga. Con un valor
     * sin barra ("no-es-un-mime"), {@code MediaType.parseMediaType} lanzaba al
     * descargar y ese documento quedaba <b>permanentemente indescargable</b> con
     * un 500, sin ningún endpoint para borrarlo ni corregirlo.
     */
    @Test
    void unContentTypeInventadoPorElClienteNoRompeLaDescarga() throws Exception {
        MockMultipartFile archivo = new MockMultipartFile("archivo", "acta.pdf", "no-es-un-mime", PDF);

        long id = subir(archivo, "Acta con content-type falseado");

        mockMvc.perform(get("/api/contratos/{c}/documentos/{id}/archivo", contratoId, id)
                        .header("Authorization", "Bearer " + gestion))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith("application/pdf"))
                .andExpect(content().bytes(PDF));
    }

    /**
     * Mismo ataque, otra forma: un tipo válido como cabecera HTTP pero que
     * convertiría un PDF en algo que el navegador podría interpretar como página.
     */
    @Test
    void unContentTypeDeTextoHtmlNoSobreviveALaSubida() throws Exception {
        MockMultipartFile archivo = new MockMultipartFile("archivo", "informe.pdf", "text/html", PDF);

        long id = subir(archivo, "Informe con text/html");

        mockMvc.perform(get("/api/contratos/{c}/documentos/{id}/archivo", contratoId, id)
                        .header("Authorization", "Bearer " + gestion))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith("application/pdf"))
                // La descarga sigue forzando la bajada, nunca la interpretación.
                .andExpect(header().string("Content-Disposition", containsString("attachment")));
    }

    @Test
    void unDocumentoSinFirmarSeReportaComoSinFirma() throws Exception {
        long id = subir(pdf(), "Documento sin firmar");

        mockMvc.perform(get("/api/contratos/{c}/documentos/{id}/verificacion", contratoId, id)
                        .header("Authorization", "Bearer " + gestion))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("SIN_FIRMA"))
                .andExpect(jsonPath("$.hashRegistrado").doesNotExist());
    }

    /**
     * Reautenticación al firmar (revisión del 16-12-2026): la sesión abierta
     * demuestra quién entró hace hasta 8 horas, no quién está frente al
     * teclado ahora. Una contraseña equivocada no firma nada; la correcta
     * firma como siempre.
     */
    @Test
    void firmarExigeLaContrasenaCorrectaDeQuienFirma() throws Exception {
        long id = subir(pdf(), "Acta para probar la reautenticación");
        asegurarFirmaDelSupervisor();

        mockMvc.perform(post("/api/contratos/{c}/documentos/{id}/firmar", contratoId, id)
                        .header("Authorization", "Bearer " + supervisor)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"contrasena\":\"no-es-la-contraseña\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("La contraseña no es correcta")));
        mockMvc.perform(get("/api/contratos/{c}/documentos/{id}/verificacion", contratoId, id)
                        .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("SIN_FIRMA"));

        mockMvc.perform(post("/api/contratos/{c}/documentos/{id}/firmar", contratoId, id)
                        .header("Authorization", "Bearer " + supervisor)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"contrasena\":\"Supervisor123*\"}"))
                .andExpect(status().isOk());
    }

    @Test
    void firmarRegistraLaHuellaYLaVerificacionLaConfirma() throws Exception {
        long id = subir(pdf(), "Acta para firmar");
        asegurarFirmaDelSupervisor();

        mockMvc.perform(post("/api/contratos/{c}/documentos/{id}/firmar", contratoId, id)
                        .header("Authorization", "Bearer " + supervisor)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"contrasena\":\"Supervisor123*\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.firmaId", notNullValue()))
                .andExpect(jsonPath("$.firmaHashSha256", notNullValue()))
                .andExpect(jsonPath("$.firmadoPorNombre").value("Alex Fernando Zapata"));

        mockMvc.perform(get("/api/contratos/{c}/documentos/{id}/verificacion", contratoId, id)
                        .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("INTEGRO"))
                // Sin clave de firma configurada (el perfil de prueba no trae
                // ninguna) se firma como antes: sin firma criptográfica ni
                // sello, y la verificación lo dice en vez de inventarlo.
                .andExpect(jsonPath("$.firmaCriptografica").value("SIN_FIRMA"))
                .andExpect(jsonPath("$.selloDeTiempo").value("SIN_SELLO"))
                .andExpect(jsonPath("$.mensaje").value("El documento coincide exactamente con lo que se firmó."));

        mockMvc.perform(get("/api/contratos/{c}/documentos/{id}/archivo", contratoId, id)
                        .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isOk())
                .andExpect(header().string("X-SICOT-Integridad", "INTEGRO"))
                .andExpect(header().string("X-SICOT-Firma", "SIN_FIRMA"))
                .andExpect(header().string("X-SICOT-Sello", "SIN_SELLO"));
    }

    /**
     * Un documento firmado no se vuelve a firmar: la segunda firma pisaría la
     * huella, la fecha y el firmante de la primera, y la verificación dejaría
     * de corresponder a lo que se firmó de verdad. El servidor lo rechaza con
     * su motivo, y lo firmado queda exactamente como estaba.
     */
    @Test
    void unDocumentoFirmadoNoSeVuelveAFirmar() throws Exception {
        long id = subir(pdf(), "Acta que se firma una sola vez");
        asegurarFirmaDelSupervisor();
        String primera = mockMvc.perform(post("/api/contratos/{c}/documentos/{id}/firmar", contratoId, id)
                        .header("Authorization", "Bearer " + supervisor)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"contrasena\":\"Supervisor123*\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String huella = objectMapper.readTree(primera).get("firmaHashSha256").asString();
        String fecha = objectMapper.readTree(primera).get("fechaFirma").asString();

        mockMvc.perform(post("/api/contratos/{c}/documentos/{id}/firmar", contratoId, id)
                        .header("Authorization", "Bearer " + supervisor)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"contrasena\":\"Supervisor123*\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Este documento ya fue firmado."));

        mockMvc.perform(get("/api/contratos/{c}/documentos/{id}/verificacion", contratoId, id)
                        .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("INTEGRO"));
        mockMvc.perform(get("/api/contratos/{c}/documentos", contratoId)
                        .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == " + id + ")].firmaHashSha256").value(huella))
                .andExpect(jsonPath("$[?(@.id == " + id + ")].firmadoPorNombre").value("Alex Fernando Zapata"))
                .andExpect(jsonPath("$[?(@.id == " + id + ")].fechaFirma").value(fecha));
    }

    /**
     * La razón de existir de toda la columna: si alguien cambia los bytes
     * después de la firma, el sistema tiene que <b>decirlo</b>. Antes de esta
     * corrección el documento seguía apareciendo firmado y válido, sin rastro.
     *
     * <p>Fija además una precedencia: los bytes sustituidos de abajo tampoco
     * se abren como PDF, y desde el 26-10-2026 la descarga rechaza los
     * archivos que ningún lector abre. Un documento ALTERADO queda fuera de
     * esa regla —se entrega, con la cabecera diciéndolo—, porque «cambió
     * después de firmarse» es más grave y más preciso que «está dañado», y
     * porque negar la descarga escondería la evidencia.
     */
    @Test
    void alterarElContenidoDespuesDeFirmarSeDetecta() throws Exception {
        long id = subir(pdf(), "Acta que será alterada");
        asegurarFirmaDelSupervisor();
        mockMvc.perform(post("/api/contratos/{c}/documentos/{id}/firmar", contratoId, id)
                        .header("Authorization", "Bearer " + supervisor)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"contrasena\":\"Supervisor123*\"}"))
                .andExpect(status().isOk());

        // Exactamente el escenario que preocupa: alguien con acceso a la base
        // cambia el contenido sin pasar por la aplicación.
        actualizar("UPDATE Documento d SET d.contenido = :valor WHERE d.id = :id",
                "%PDF-1.4 CONTENIDO SUSTITUIDO".getBytes(StandardCharsets.UTF_8), id);

        mockMvc.perform(get("/api/contratos/{c}/documentos/{id}/verificacion", contratoId, id)
                        .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("ALTERADO"))
                .andExpect(jsonPath("$.mensaje", containsString("cambió")));

        mockMvc.perform(get("/api/contratos/{c}/documentos/{id}/archivo", contratoId, id)
                        .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isOk())
                .andExpect(header().string("X-SICOT-Integridad", "ALTERADO"));
    }

    /**
     * El escenario que de verdad motiva el HMAC (V30__hmac_de_la_firma.sql):
     * alguien con acceso de escritura a la base cambia el contenido Y
     * recalcula el SHA-256 correcto para que encaje con él. Eso es exactamente
     * lo que firma_hash_sha256, sin llave, no puede distinguir de una firma
     * legítima: la prueba de arriba no mueve ese hash, esta sí. El HMAC, con
     * una llave que esa persona no tiene, sigue sin coincidir.
     */
    @Test
    void unaAlteracionQueTambienRecalculaElHashSigueDetectandoseConElHmac() throws Exception {
        long id = subir(pdf(), "Acta que será alterada por alguien con acceso a la base");
        asegurarFirmaDelSupervisor();
        mockMvc.perform(post("/api/contratos/{c}/documentos/{id}/firmar", contratoId, id)
                        .header("Authorization", "Bearer " + supervisor)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"contrasena\":\"Supervisor123*\"}"))
                .andExpect(status().isOk());

        byte[] alterado = "%PDF-1.4 CONTENIDO SUSTITUIDO POR ALGUIEN CON ACCESO A LA BASE"
                .getBytes(StandardCharsets.UTF_8);
        String hashRecalculado = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(alterado));
        actualizar("UPDATE Documento d SET d.contenido = :valor WHERE d.id = :id", alterado, id);
        actualizar("UPDATE Documento d SET d.firmaHashSha256 = :valor WHERE d.id = :id", hashRecalculado, id);

        mockMvc.perform(get("/api/contratos/{c}/documentos/{id}/verificacion", contratoId, id)
                        .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("ALTERADO"));
    }

    /**
     * Los documentos firmados antes de que existiera la huella no se pueden
     * verificar, y el sistema debe decir eso — {@code NO_VERIFICABLE} — en vez
     * de asumir que están bien.
     */
    @Test
    void unaFirmaSinHuellaSeReportaComoNoVerificable() throws Exception {
        long id = subir(pdf(), "Acta firmada antes de la huella");
        asegurarFirmaDelSupervisor();
        mockMvc.perform(post("/api/contratos/{c}/documentos/{id}/firmar", contratoId, id)
                        .header("Authorization", "Bearer " + supervisor)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"contrasena\":\"Supervisor123*\"}"))
                .andExpect(status().isOk());

        // También el HMAC: firmado antes de que existiera CUALQUIERA de las dos
        // huellas, no solo la primera.
        actualizar("UPDATE Documento d SET d.firmaHashSha256 = :valor WHERE d.id = :id", null, id);
        actualizar("UPDATE Documento d SET d.firmaHmacSha256 = :valor WHERE d.id = :id", null, id);

        mockMvc.perform(get("/api/contratos/{c}/documentos/{id}/verificacion", contratoId, id)
                        .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("NO_VERIFICABLE"));
    }

    /**
     * El listado usa una proyección JPQL con LEFT JOIN. Si alguien la
     * convirtiera en unión implícita, los documentos sin subetapa —que son la
     * mayoría— desaparecerían de la pantalla sin ningún error.
     */
    @Test
    void elListadoIncluyeDocumentosSinSubetapaYSinFirmante() throws Exception {
        subir(pdf(), "Documento suelto sin subetapa");

        mockMvc.perform(get("/api/contratos/{c}/documentos", contratoId)
                        .header("Authorization", "Bearer " + gestion))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].nombre").value("Documento suelto sin subetapa"))
                .andExpect(jsonPath("$[0].subetapaId").doesNotExist())
                .andExpect(jsonPath("$[0].firmadoPorNombre").doesNotExist())
                .andExpect(jsonPath("$[0].subidoPorNombre").value("Unidad de Gestión Contractual"));
    }

    // ── Utilidades ──────────────────────────────────────────────────────────

    private void actualizar(String jpql, Object valor, long id) {
        transactionTemplate.executeWithoutResult(status ->
                entityManager.createQuery(jpql)
                        .setParameter("valor", valor)
                        .setParameter("id", id)
                        .executeUpdate());
    }

    /**
     * Salida a producción (01-12-2026): las rutas de un documento no miraban el
     * {@code contratoId} de la URL. Con el id de un documento del contrato A
     * pedido bajo el contrato B (los dos del mismo supervisor) se descargaba,
     * se verificaba y se firmaba igual. Ahora es un 404, y nada se firma.
     */
    @Test
    void unDocumentoPedidoBajoOtroContratoEs404() throws Exception {
        long id = subir(pdf(), "Acta del contrato A");
        long otroContrato = crearContratoAsignadoAlSupervisor();
        asegurarFirmaDelSupervisor();

        mockMvc.perform(get("/api/contratos/{c}/documentos/{id}/archivo", otroContrato, id)
                        .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/contratos/{c}/documentos/{id}/verificacion", otroContrato, id)
                        .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/contratos/{c}/documentos/{id}/firmar", otroContrato, id)
                        .header("Authorization", "Bearer " + supervisor)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"contrasena\":\"Supervisor123*\"}"))
                .andExpect(status().isNotFound());

        // Bajo su propio contrato sigue respondiendo, y sigue sin firmar.
        mockMvc.perform(get("/api/contratos/{c}/documentos/{id}/verificacion", contratoId, id)
                        .header("Authorization", "Bearer " + supervisor))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("SIN_FIRMA"));
    }

    private MockMultipartFile pdf() {
        return new MockMultipartFile("archivo", "doc.pdf", "application/pdf", PDF);
    }

    private long subir(MockMultipartFile archivo, String nombre) throws Exception {
        String creado = mockMvc.perform(multipart("/api/contratos/{c}/documentos", contratoId)
                        .file(archivo)
                        .param("nombre", nombre)
                        .header("Authorization", "Bearer " + gestion))
                // 201 Created: la subida crea un recurso nuevo.
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(creado).get("id").asLong();
    }

    private long crearContratoAsignadoAlSupervisor() throws Exception {
        String numero = "CO1.PCCNTR.INTEG" + SECUENCIA.getAndIncrement();
        String creado = mockMvc.perform(post("/api/contratos")
                        .header("Authorization", "Bearer " + gestion)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"numeroContrato":"%s","objeto":"Contrato para pruebas de integridad",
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

    /** El supervisor necesita una firma activa para poder firmar; la asigna el administrador. */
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
                        .content("{\"usuarioId\":"
                                + idDe("supervisor@soy.sena.edu.co", "Supervisor123*") + "}"))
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
