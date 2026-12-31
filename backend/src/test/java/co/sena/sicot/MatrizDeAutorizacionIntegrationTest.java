package co.sena.sicot;

import co.sena.sicot.dto.auth.AuthResponse;
import co.sena.sicot.entity.Alerta;
import co.sena.sicot.entity.Documento;
import co.sena.sicot.entity.enums.EstadoDocumento;
import co.sena.sicot.entity.enums.PrioridadAlerta;
import co.sena.sicot.entity.enums.TipoAlerta;
import co.sena.sicot.entity.enums.TipoDocumento;
import co.sena.sicot.ia.OllamaClient;
import co.sena.sicot.repository.AlertaRepository;
import co.sena.sicot.repository.ContratoRepository;
import co.sena.sicot.repository.DocumentoRepository;
import co.sena.sicot.repository.UsuarioRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import java.nio.charset.StandardCharsets;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Matriz de autorización de la API: <b>cada endpoint con cada rol</b>.
 *
 * <p>Las pruebas de autorización que ya había miran casos sueltos (un supervisor
 * que crea un contrato, el actuator, el aislamiento entre supervisores). Esta
 * recorre la API completa y comprueba, para cada ruta, quién pasa y quién no:
 * sin sesión, SUPERVISOR, GESTION y ADMINISTRADOR.
 *
 * <h2>Qué se comprueba</h2>
 * <ul>
 *   <li><b>Sin sesión:</b> 401 en todo, salvo el inicio de sesión.</li>
 *   <li><b>Rol sin permiso:</b> 403, y sin el detalle de campos de la validación
 *       (el cuerpo que se manda es deliberadamente inválido: si llegara a la
 *       validación, la API le contaría a quien no debe qué campos espera).</li>
 *   <li><b>Rol con permiso:</b> ni 401 ni 403. Puede ser 200, 400 o 404 —aquí
 *       se prueba la puerta, no lo que hay detrás—, pero nunca un rechazo por
 *       permisos. Así una regla nueva demasiado estricta también se detecta.</li>
 * </ul>
 *
 * <p>El supervisor es el titular del contrato del escenario, así que «con
 * permiso» para él quiere decir «sobre su propio contrato». El acceso a un
 * contrato ajeno ya lo cubre {@link AislamientoEntreSupervisoresIntegrationTest}.
 *
 * <h2>Rutas nuevas</h2>
 * {@link #ningunEndpointQuedaFueraDeLaMatriz()} compara la tabla con las rutas
 * que Spring tiene registradas. Una ruta nueva sin su fila aquí hace fallar la
 * prueba: quien la añade tiene que decidir quién puede usarla.
 */
class MatrizDeAutorizacionIntegrationTest extends PruebaDeIntegracion {

    enum Rol { SUPERVISOR, GESTION, ADMINISTRADOR }

    private static final Set<Rol> TODOS = EnumSet.allOf(Rol.class);
    private static final Set<Rol> ADMIN = EnumSet.of(Rol.ADMINISTRADOR);
    private static final Set<Rol> GESTION_Y_ADMIN = EnumSet.of(Rol.GESTION, Rol.ADMINISTRADOR);
    private static final Set<Rol> SUPERVISOR_Y_ADMIN = EnumSet.of(Rol.SUPERVISOR, Rol.ADMINISTRADOR);
    private static final Set<Rol> SOLO_SUPERVISOR = EnumSet.of(Rol.SUPERVISOR);

    /** Cómo va el cuerpo de la petición. */
    enum Cuerpo { NINGUNO, JSON, MULTIPART }

    /**
     * Una fila de la matriz. {@code patron} es la ruta tal como la registra
     * Spring (la que se compara con la API real); {@code url} es la misma ruta
     * con los marcadores del escenario: {C} contrato, {E} etapa, {S} subetapa,
     * {D} documento, {AL} alerta, {U} usuario, {F} firma, {FMT} formato,
     * {LC} lista de chequeo.
     */
    record Ruta(HttpMethod metodo, String patron, String url, Cuerpo cuerpo, Set<Rol> permitidos) {
        String clave() {
            return metodo.name() + " " + patron;
        }
    }

    private static Ruta r(String metodo, String patron, String url, Cuerpo cuerpo, Set<Rol> permitidos) {
        return new Ruta(HttpMethod.valueOf(metodo), patron, url, cuerpo, permitidos);
    }

    private static Ruta r(String metodo, String patron, String url, Set<Rol> permitidos) {
        Cuerpo cuerpo = metodo.equals("GET") || metodo.equals("DELETE") ? Cuerpo.NINGUNO : Cuerpo.JSON;
        return r(metodo, patron, url, cuerpo, permitidos);
    }

    /**
     * La política de acceso de la API, en una tabla. El orden importa poco,
     * salvo al final: borrar el formato y cerrar la sesión van de últimas
     * porque dejan el escenario o el token inservibles para lo que sigue.
     */
    private static final List<Ruta> MATRIZ = List.of(
            // Contratos
            r("GET", "/api/contratos", "/api/contratos", TODOS),
            r("GET", "/api/contratos/{id}", "/api/contratos/{C}", TODOS),
            r("POST", "/api/contratos", "/api/contratos", GESTION_Y_ADMIN),
            r("PUT", "/api/contratos/{id}", "/api/contratos/{C}", GESTION_Y_ADMIN),
            r("PATCH", "/api/contratos/{id}/supervisor", "/api/contratos/{C}/supervisor", GESTION_Y_ADMIN),
            r("POST", "/api/contratos/{id}/supervisor/invitacion", "/api/contratos/{C}/supervisor/invitacion",
                    GESTION_Y_ADMIN),
            r("PATCH", "/api/contratos/{id}/estado", "/api/contratos/{C}/estado", GESTION_Y_ADMIN),
            r("GET", "/api/contratos/{id}/cronograma", "/api/contratos/{C}/cronograma", TODOS),
            r("GET", "/api/contratos/{id}/secop", "/api/contratos/{C}/secop", TODOS),
            r("GET", "/api/contratos/{id}/solicitud-pedido", "/api/contratos/{C}/solicitud-pedido", TODOS),
            r("PUT", "/api/contratos/{id}/solicitud-pedido", "/api/contratos/{C}/solicitud-pedido", TODOS),
            r("GET", "/api/contratos/{id}/solicitud-pedido/archivo", "/api/contratos/{C}/solicitud-pedido/archivo",
                    TODOS),
            // Arranque del contrato
            r("GET", "/api/contratos/{id}/entregas-acordadas", "/api/contratos/{C}/entregas-acordadas", TODOS),
            r("PUT", "/api/contratos/{id}/entregas-acordadas", "/api/contratos/{C}/entregas-acordadas", TODOS),
            r("GET", "/api/contratos/{id}/contactos-sst-ambiental", "/api/contratos/{C}/contactos-sst-ambiental",
                    TODOS),
            r("PUT", "/api/contratos/{id}/contactos-sst-ambiental", "/api/contratos/{C}/contactos-sst-ambiental",
                    TODOS),
            r("POST", "/api/contratos/{id}/contactos-sst-ambiental/lectura",
                    "/api/contratos/{C}/contactos-sst-ambiental/lectura", Cuerpo.MULTIPART, TODOS),
            r("POST", "/api/contratos/{id}/contacto-contratista/desde-secop",
                    "/api/contratos/{C}/contacto-contratista/desde-secop", TODOS),
            // Etapas y subetapas
            r("GET", "/api/contratos/{contratoId}/etapas", "/api/contratos/{C}/etapas", TODOS),
            r("GET", "/api/contratos/{contratoId}/etapas/{etapaId}", "/api/contratos/{C}/etapas/{E}", TODOS),
            r("GET", "/api/etapas/{etapaId}/subetapas", "/api/etapas/{E}/subetapas", TODOS),
            r("PATCH", "/api/subetapas/{id}/estado", "/api/subetapas/{S}/estado", TODOS),
            // Documentos
            r("GET", "/api/contratos/{contratoId}/documentos", "/api/contratos/{C}/documentos", TODOS),
            r("POST", "/api/contratos/{contratoId}/documentos", "/api/contratos/{C}/documentos",
                    Cuerpo.MULTIPART, TODOS),
            r("GET", "/api/contratos/{contratoId}/documentos/{id}/archivo",
                    "/api/contratos/{C}/documentos/{D}/archivo", TODOS),
            r("GET", "/api/contratos/{contratoId}/documentos/{id}/verificacion",
                    "/api/contratos/{C}/documentos/{D}/verificacion", TODOS),
            r("POST", "/api/contratos/{contratoId}/documentos/generar", "/api/contratos/{C}/documentos/generar",
                    SUPERVISOR_Y_ADMIN),
            r("POST", "/api/contratos/{contratoId}/documentos/borrador-word",
                    "/api/contratos/{C}/documentos/borrador-word", SUPERVISOR_Y_ADMIN),
            r("GET", "/api/contratos/{contratoId}/documentos/datos-recordados",
                    "/api/contratos/{C}/documentos/datos-recordados", TODOS),
            r("POST", "/api/contratos/{contratoId}/documentos/{id}/firmar",
                    "/api/contratos/{C}/documentos/{D}/firmar", SOLO_SUPERVISOR),
            r("PATCH", "/api/contratos/{contratoId}/documentos/{id}/subetapa",
                    "/api/contratos/{C}/documentos/{D}/subetapa", SOLO_SUPERVISOR),
            // Copiloto
            r("POST", "/api/contratos/{contratoId}/copiloto/chat", "/api/contratos/{C}/copiloto/chat",
                    SUPERVISOR_Y_ADMIN),
            r("POST", "/api/contratos/{contratoId}/copiloto/chat/en-vivo", "/api/contratos/{C}/copiloto/chat/en-vivo",
                    SUPERVISOR_Y_ADMIN),
            r("POST", "/api/contratos/{contratoId}/copiloto/precalentar", "/api/contratos/{C}/copiloto/precalentar",
                    SUPERVISOR_Y_ADMIN),
            // Alertas, registros y novedades
            r("GET", "/api/contratos/{contratoId}/alertas", "/api/contratos/{C}/alertas", TODOS),
            r("GET", "/api/alertas", "/api/alertas", GESTION_Y_ADMIN),
            r("PATCH", "/api/alertas/{id}/leida", "/api/alertas/{AL}/leida", TODOS),
            r("GET", "/api/contratos/{contratoId}/registros", "/api/contratos/{C}/registros", TODOS),
            r("GET", "/api/contratos/{contratoId}/novedades", "/api/contratos/{C}/novedades", TODOS),
            r("GET", "/api/registros", "/api/registros", ADMIN),
            // Seguimiento y automatizaciones
            r("GET", "/api/seguimiento/supervisores", "/api/seguimiento/supervisores", ADMIN),
            r("GET", "/api/seguimiento/supervisores/informe", "/api/seguimiento/supervisores/informe", ADMIN),
            r("GET", "/api/automatizaciones/estado", "/api/automatizaciones/estado", ADMIN),
            r("GET", "/api/automatizaciones/tareas", "/api/automatizaciones/tareas", ADMIN),
            r("POST", "/api/automatizaciones/evaluar", "/api/automatizaciones/evaluar", ADMIN),
            // Usuarios y firmas
            r("GET", "/api/usuarios", "/api/usuarios", GESTION_Y_ADMIN),
            r("GET", "/api/usuarios/{id}", "/api/usuarios/{U}", ADMIN),
            r("POST", "/api/usuarios", "/api/usuarios", ADMIN),
            r("PUT", "/api/usuarios/{id}", "/api/usuarios/{U}", ADMIN),
            r("PATCH", "/api/usuarios/{id}/estado", "/api/usuarios/{U}/estado", ADMIN),
            r("POST", "/api/usuarios/{id}/enviar-credenciales", "/api/usuarios/{U}/enviar-credenciales", ADMIN),
            r("GET", "/api/firmas", "/api/firmas", ADMIN),
            r("GET", "/api/firmas/mia", "/api/firmas/mia", TODOS),
            r("POST", "/api/firmas", "/api/firmas", ADMIN),
            r("PATCH", "/api/firmas/{id}/estado", "/api/firmas/{F}/estado", ADMIN),
            // Catálogos, IA y salud
            r("GET", "/api/listas-chequeo", "/api/listas-chequeo", TODOS),
            r("GET", "/api/listas-chequeo/{codigo}", "/api/listas-chequeo/{LC}", TODOS),
            r("GET", "/api/ia/plantillas", "/api/ia/plantillas", TODOS),
            r("POST", "/api/ia/extraer-contrato", "/api/ia/extraer-contrato", Cuerpo.MULTIPART, GESTION_Y_ADMIN),
            // Sin «numero»: responde 400 antes de salir a datos.gov.co.
            r("GET", "/api/ia/datos-secop", "/api/ia/datos-secop", GESTION_Y_ADMIN),
            r("GET", "/api/salud", "/api/salud", TODOS),
            r("GET", "/api/formatos", "/api/formatos", TODOS),
            r("GET", "/api/formatos/{id}/archivo", "/api/formatos/{FMT}/archivo", TODOS),
            r("POST", "/api/formatos", "/api/formatos", Cuerpo.MULTIPART, ADMIN),
            // Cuenta propia (cualquier sesión). Van al final: cambiar la
            // contraseña con un cuerpo vacío no hace nada, pero cerrar la
            // sesión invalida el token que usan las demás filas.
            r("DELETE", "/api/formatos/{id}", "/api/formatos/{FMT}", ADMIN),
            r("PUT", "/api/cuenta/contrasena", "/api/cuenta/contrasena", TODOS),
            r("POST", "/api/cuenta/cerrar-sesion", "/api/cuenta/cerrar-sesion", TODOS)
    );

    /** Rutas a las que se entra sin sesión. No van en la matriz por rol. */
    private static final Set<String> PUBLICAS = Set.of("POST /api/auth/login");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    @Qualifier("requestMappingHandlerMapping")
    private RequestMappingHandlerMapping mapeos;

    @Autowired
    private ContratoRepository contratoRepository;

    @Autowired
    private DocumentoRepository documentoRepository;

    @Autowired
    private AlertaRepository alertaRepository;

    @Autowired
    private UsuarioRepository usuarioRepository;

    /** Ni el Copiloto ni la generación deben salir a un Ollama de verdad. */
    @MockitoBean
    private OllamaClient ollamaClient;

    private final Map<String, String> ids = new LinkedHashMap<>();

    @Test
    void ningunEndpointQuedaFueraDeLaMatriz() {
        Set<String> registradas = new TreeSet<>();
        mapeos.getHandlerMethods().forEach((info, metodo) -> {
            if (!metodo.getBeanType().getPackageName().startsWith("co.sena.sicot")) {
                return;
            }
            for (String patron : info.getPatternValues()) {
                for (var verbo : info.getMethodsCondition().getMethods()) {
                    registradas.add(verbo.name() + " " + patron);
                }
            }
        });
        Set<String> enLaMatriz = new TreeSet<>(PUBLICAS);
        MATRIZ.forEach(ruta -> enLaMatriz.add(ruta.clave()));

        assertThat(enLaMatriz)
                .as("Cada endpoint de la API necesita su fila en la matriz de autorización")
                .containsExactlyInAnyOrderElementsOf(registradas);
    }

    @TestFactory
    Stream<DynamicTest> sinSesionNadieEntra() throws Exception {
        montarEscenario();
        return MATRIZ.stream().map(ruta -> DynamicTest.dynamicTest(ruta.clave(), () -> {
            MockHttpServletResponse respuesta = llamar(ruta, null);
            assertThat(respuesta.getStatus()).as("%s sin sesión", ruta.clave()).isEqualTo(401);
        }));
    }

    @TestFactory
    Stream<DynamicTest> supervisor() throws Exception {
        return recorrerCon(Rol.SUPERVISOR, "supervisor@soy.sena.edu.co", "Supervisor123*");
    }

    @TestFactory
    Stream<DynamicTest> gestion() throws Exception {
        return recorrerCon(Rol.GESTION, "gestion@soy.sena.edu.co", "Gestion123*");
    }

    @TestFactory
    Stream<DynamicTest> administrador() throws Exception {
        return recorrerCon(Rol.ADMINISTRADOR, "administrador@soy.sena.edu.co", "Admin123*");
    }

    private Stream<DynamicTest> recorrerCon(Rol rol, String email, String password) throws Exception {
        montarEscenario();
        String token = login(email, password);
        return MATRIZ.stream().map(ruta -> DynamicTest.dynamicTest(ruta.clave(), () -> {
            MockHttpServletResponse respuesta = llamar(ruta, token);
            int estado = respuesta.getStatus();
            String cuerpo = respuesta.getContentAsString(StandardCharsets.UTF_8);
            if (ruta.permitidos().contains(rol)) {
                assertThat(estado)
                        .as("%s con %s debería pasar la puerta, respondió %d: %s", ruta.clave(), rol, estado, cuerpo)
                        .isNotIn(401, 403);
            } else {
                assertThat(estado)
                        .as("%s con %s debería ser 403, respondió %d: %s", ruta.clave(), rol, estado, cuerpo)
                        .isEqualTo(403);
                JsonNode campos = cuerpo.isBlank() ? null : objectMapper.readTree(cuerpo).get("fieldErrors");
                assertThat(campos == null || campos.isNull())
                        .as("%s con %s no debe contar qué campos espera: %s", ruta.clave(), rol, cuerpo)
                        .isTrue();
            }
        }));
    }

    private MockHttpServletResponse llamar(Ruta ruta, String token) throws Exception {
        String url = ruta.url();
        for (var id : ids.entrySet()) {
            url = url.replace("{" + id.getKey() + "}", id.getValue());
        }
        AbstractMockHttpServletRequestBuilder<?> peticion = switch (ruta.cuerpo()) {
            case MULTIPART -> multipart(ruta.metodo(), url);
            case JSON -> MockMvcRequestBuilders.request(ruta.metodo(), url)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{}");
            case NINGUNO -> MockMvcRequestBuilders.request(ruta.metodo(), url);
        };
        if (token != null) {
            peticion.header("Authorization", "Bearer " + token);
        }
        return mockMvc.perform(peticion).andReturn().getResponse();
    }

    // ── Escenario ──────────────────────────────────────────────────────────

    /**
     * Un contrato ACTIVO del supervisor semilla, con un documento y una alerta,
     * más una segunda cuenta de supervisor para las rutas de usuarios (así las
     * filas de usuarios no tocan las cuentas con las que se inicia sesión), una
     * firma asignada y un formato documental cargado.
     */
    private void montarEscenario() throws Exception {
        ids.clear();
        String admin = login("administrador@soy.sena.edu.co", "Admin123*");
        String gestion = login("gestion@soy.sena.edu.co", "Gestion123*");

        long supervisorId = usuarioRepository.findByEmail("supervisor@soy.sena.edu.co").orElseThrow().getId();
        long otroUsuarioId = crearUsuario(admin);

        long contratoId = crearContrato(gestion);
        mockMvc.perform(patch("/api/contratos/{id}/supervisor", contratoId)
                        .header("Authorization", "Bearer " + gestion)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"supervisorId\":" + supervisorId + "}"))
                .andExpect(status().isOk());
        mockMvc.perform(patch("/api/contratos/{id}/estado", contratoId)
                        .header("Authorization", "Bearer " + gestion)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"estado\":\"ACTIVO\"}"))
                .andExpect(status().isOk());

        JsonNode etapas = objectMapper.readTree(mockMvc.perform(get("/api/contratos/{id}/etapas", contratoId)
                        .header("Authorization", "Bearer " + gestion))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
        JsonNode enCurso = etapas.get(1);

        ids.put("C", String.valueOf(contratoId));
        ids.put("E", enCurso.get("id").asString());
        ids.put("S", enCurso.get("subEtapas").get(1).get("id").asString());
        ids.put("D", String.valueOf(documento(contratoId)));
        ids.put("AL", String.valueOf(alerta(contratoId)));
        ids.put("U", String.valueOf(otroUsuarioId));
        ids.put("F", String.valueOf(firma(admin, otroUsuarioId)));
        ids.put("FMT", String.valueOf(formato(admin)));
        ids.put("LC", "GCCON-F-026");
    }

    private long crearUsuario(String admin) throws Exception {
        String respuesta = mockMvc.perform(post("/api/usuarios")
                        .header("Authorization", "Bearer " + admin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"nombre":"Otro Supervisor Matriz","email":"otro.matriz@soy.sena.edu.co",
                                 "password":"Matriz de autorizacion 2026","telefono":"3000000000","rol":"SUPERVISOR"}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        darPorPropiasLasContrasenasAsignadas();
        return objectMapper.readTree(respuesta).get("id").asLong();
    }

    private long crearContrato(String gestion) throws Exception {
        String respuesta = mockMvc.perform(post("/api/contratos")
                        .header("Authorization", "Bearer " + gestion)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"numeroContrato":"CO1.PCCNTR.MATRIZ-1","objeto":"Contrato de la matriz de autorización",
                                 "valor":1000000,"fechaInicio":"2026-01-01","fechaFin":"2026-12-31"}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(respuesta).get("id").asLong();
    }

    private long documento(long contratoId) {
        Documento documento = new Documento();
        documento.setContrato(contratoRepository.findById(contratoId).orElseThrow());
        documento.setNombre("Documento de la matriz");
        documento.setTipo(TipoDocumento.PDF);
        documento.setContentType("application/pdf");
        documento.setContenido("%PDF-1.4 matriz".getBytes(StandardCharsets.UTF_8));
        documento.setTamanioBytes(15L);
        documento.setEstado(EstadoDocumento.PENDIENTE);
        return documentoRepository.save(documento).getId();
    }

    private long alerta(long contratoId) {
        Alerta alerta = new Alerta();
        alerta.setContrato(contratoRepository.findById(contratoId).orElseThrow());
        alerta.setTipo(TipoAlerta.RECORDATORIO);
        alerta.setPrioridad(PrioridadAlerta.MEDIA);
        alerta.setMensaje("Alerta de la matriz");
        alerta.setLeida(false);
        return alertaRepository.save(alerta).getId();
    }

    private long firma(String admin, long usuarioId) throws Exception {
        String respuesta = mockMvc.perform(post("/api/firmas")
                        .header("Authorization", "Bearer " + admin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"usuarioId\":" + usuarioId + "}"))
                .andReturn().getResponse().getContentAsString();
        JsonNode nodo = objectMapper.readTree(respuesta);
        return nodo.has("id") ? nodo.get("id").asLong() : 999_999L;
    }

    private long formato(String admin) throws Exception {
        String respuesta = mockMvc.perform(multipart("/api/formatos")
                        .file(new org.springframework.mock.web.MockMultipartFile("archivo", "GCCON-F-999.pdf",
                                "application/pdf", ArchivoDePrueba.pdfDeUnaPagina("formato de la matriz")))
                        .param("codigo", "GCCON-F-999")
                        .param("nombre", "Formato de la matriz")
                        .header("Authorization", "Bearer " + admin))
                .andReturn().getResponse().getContentAsString();
        JsonNode nodo = objectMapper.readTree(respuesta);
        return nodo.has("id") ? nodo.get("id").asLong() : 999_999L;
    }

    private String login(String email, String password) throws Exception {
        String cuerpo = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readValue(cuerpo, AuthResponse.class).token();
    }
}
