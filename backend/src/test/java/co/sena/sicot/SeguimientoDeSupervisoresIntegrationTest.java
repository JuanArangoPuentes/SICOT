package co.sena.sicot;

import co.sena.sicot.dto.auth.AuthResponse;
import co.sena.sicot.entity.Alerta;
import co.sena.sicot.entity.Documento;
import co.sena.sicot.entity.EntregaAcordada;
import co.sena.sicot.entity.enums.EstadoDocumento;
import co.sena.sicot.entity.enums.PrioridadAlerta;
import co.sena.sicot.entity.enums.TipoAlerta;
import co.sena.sicot.entity.enums.TipoDocumento;
import co.sena.sicot.repository.AlertaRepository;
import co.sena.sicot.repository.ContratoRepository;
import co.sena.sicot.repository.DocumentoRepository;
import co.sena.sicot.repository.EntregaAcordadaRepository;
import co.sena.sicot.repository.SubetapaRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * El seguimiento de supervisores del Administrador: que diga dónde va cada uno
 * y que solo lo pueda ver el Administrador.
 *
 * <p>Escenario: un supervisor con firma y un contrato activo que ya avanzó dos
 * subetapas y tiene un documento firmado y una alerta sin leer; un segundo
 * supervisor sin firma ni contratos; y un contrato activo sin supervisor.
 */
class SeguimientoDeSupervisoresIntegrationTest extends PruebaDeIntegracion {

    private static final String PASSWORD = "Seguimiento123";
    private static final String EMAIL_CON = "sup.con.seguimiento@soy.sena.edu.co";
    private static final String EMAIL_SIN = "sup.sin.seguimiento@soy.sena.edu.co";

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private ContratoRepository contratoRepository;

    @Autowired
    private DocumentoRepository documentoRepository;

    @Autowired
    private AlertaRepository alertaRepository;

    @Autowired
    private SubetapaRepository subetapaRepository;

    @Autowired
    private EntregaAcordadaRepository entregaRepository;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private Clock reloj;

    private String tokenAdmin;
    private String tokenGestion;
    private long idConFirma;
    private long idSinFirma;
    private long contratoId;
    private long contratoSinSupervisorId;

    @BeforeEach
    void montarEscenario() throws Exception {
        tokenAdmin = login("administrador@soy.sena.edu.co", "Admin123*");
        tokenGestion = login("gestion@soy.sena.edu.co", "Gestion123*");
        idConFirma = crearSupervisor("Ana Con Firma", EMAIL_CON);
        idSinFirma = crearSupervisor("Beto Sin Firma", EMAIL_SIN);
        mockMvc.perform(post("/api/firmas")
                        .header("Authorization", "Bearer " + tokenAdmin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"usuarioId\":" + idConFirma + "}"))
                .andExpect(status().isCreated());

        contratoId = crearContrato("CO1.PCCNTR.SEGUIM-1");
        asignarSupervisor(contratoId, idConFirma);
        activar(contratoId);
        contratoSinSupervisorId = crearContrato("CO1.PCCNTR.SEGUIM-2");
        activar(contratoSinSupervisorId);

        // Avance real por la API, como lo haría el supervisor. La etapa 1
        // (designación) ya llegó completa al asignarle el contrato; el
        // supervisor carga el acta firmada y la evidencia del envío, cierra
        // 2.1 y deja 2.2 en curso.
        String tokenSupervisor = login(EMAIL_CON, PASSWORD);
        JsonNode subs = objectMapper.readTree(mockMvc.perform(get("/api/contratos/{id}/etapas", contratoId)
                        .header("Authorization", "Bearer " + tokenSupervisor))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString()).get(1).get("subEtapas");

        Documento doc = new Documento();
        doc.setContrato(contratoRepository.findById(contratoId).orElseThrow());
        doc.setSubetapa(subetapaRepository.findById(subs.get(0).get("id").asLong()).orElseThrow());
        doc.setNombre("Acta de Inicio firmada — CO1.PCCNTR.SEGUIM-1");
        doc.setTipo(TipoDocumento.PDF);
        doc.setContentType("application/pdf");
        doc.setContenido("%PDF-1.4 seguimiento".getBytes(StandardCharsets.UTF_8));
        doc.setTamanioBytes(20L);
        doc.setEstado(EstadoDocumento.APROBADO);
        doc.setFirmaId("FIRMA-SEGUIM");
        documentoRepository.save(doc);

        Documento evidencia = new Documento();
        evidencia.setContrato(doc.getContrato());
        evidencia.setSubetapa(doc.getSubetapa());
        evidencia.setNombre("Evidencia del envío del acta");
        evidencia.setTipo(TipoDocumento.IMAGEN);
        evidencia.setContentType("image/png");
        evidencia.setContenido(new byte[]{(byte) 0x89, 'P', 'N', 'G'});
        evidencia.setTamanioBytes(4L);
        documentoRepository.save(evidencia);

        cambiarSubetapa(tokenSupervisor, subs.get(0).get("id").asLong(), "COMPLETADA");
        cambiarSubetapa(tokenSupervisor, subs.get(1).get("id").asLong(), "EN_CURSO");

        Alerta alerta = new Alerta();
        alerta.setContrato(contratoRepository.findById(contratoId).orElseThrow());
        alerta.setTipo(TipoAlerta.RECORDATORIO);
        alerta.setPrioridad(PrioridadAlerta.MEDIA);
        alerta.setMensaje("Alerta del escenario de seguimiento");
        alertaRepository.save(alerta);
    }

    @Test
    void elAdministradorVeDondeVaCadaSupervisor() throws Exception {
        JsonNode r = seguimiento(tokenAdmin);

        JsonNode ana = supervisor(r, idConFirma);
        assertThat(ana.get("firmaVigente").asBoolean()).isTrue();
        assertThat(ana.get("contratos")).hasSize(1);
        JsonNode c = ana.get("contratos").get(0);
        assertThat(c.get("numeroContrato").asString()).isEqualTo("CO1.PCCNTR.SEGUIM-1");
        assertThat(c.get("estado").asString()).isEqualTo("ACTIVO");
        // 3 de la designación + el acta.
        assertThat(c.get("subetapasCompletadas").asLong()).isEqualTo(4);
        assertThat(c.get("subetapasTotales").asLong()).isEqualTo(21);
        assertThat(c.get("etapaActual").asInt()).isEqualTo(2);
        assertThat(c.get("subetapaEnCurso").get("codigo").asString()).isEqualTo("2.2");
        assertThat(c.get("etapas")).hasSize(6);
        assertThat(c.get("cronograma").get("semaforo").asString()).isNotBlank();
        assertThat(c.get("alertasSinLeer").asLong()).isEqualTo(1);
        // El acta firmada que cargó el supervisor queda en el paso del acta. No
        // la generó SICOT: según el proceso real, la elabora Contratación.
        assertThat(c.get("documentos")).hasSize(2);
        JsonNode doc = null;
        for (JsonNode d : c.get("documentos")) {
            if (d.get("nombre").asString().startsWith("Acta de Inicio firmada")) doc = d;
        }
        assertThat(doc).isNotNull();
        assertThat(doc.get("subetapaCodigo").asString()).isEqualTo("2.1");
        assertThat(doc.get("firmado").asBoolean()).isTrue();
        assertThat(doc.get("generadoPorIa").asBoolean()).isFalse();
        // El avance de la subetapa dejó registro, y es lo último que pasó.
        assertThat(c.get("ultimaActividad").isNull()).isFalse();

        JsonNode beto = supervisor(r, idSinFirma);
        assertThat(beto.get("firmaVigente").asBoolean()).isFalse();
        assertThat(beto.get("contratos")).isEmpty();
    }

    /**
     * Una alerta o un correo que emite SICOT no es movimiento del contrato: el
     * propio aviso de atraso dejaba como activo uno que nadie tocaba hacía
     * semanas.
     */
    @Test
    void laUltimaActividadEsDeUnaPersonaYDiceCuantosDiasLlevaQuieto() throws Exception {
        // Todo lo que hicieron las personas pasó hace diez días; el aviso, hoy.
        jdbc.update("UPDATE registros SET fecha = ? WHERE contrato_id = ?",
                Timestamp.from(Instant.now(reloj).minus(10, ChronoUnit.DAYS)), contratoId);
        jdbc.update("""
                INSERT INTO registros (contrato_id, accion, descripcion, origen, fecha)
                VALUES (?, 'ALERTA_EMITIDA', 'emitida por la automatización', 'SISTEMA', ?)
                """, contratoId, Timestamp.from(Instant.now(reloj)));

        JsonNode c = supervisor(seguimiento(tokenAdmin), idConFirma).get("contratos").get(0);
        assertThat(c.get("ultimaActividad").get("accion").asString()).isNotEqualTo("ALERTA_EMITIDA");
        assertThat(c.get("diasSinMovimiento").asLong()).isEqualTo(10);

        jdbc.update("DELETE FROM registros WHERE contrato_id = ? AND origen <> 'SISTEMA'", contratoId);
        c = supervisor(seguimiento(tokenAdmin), idConFirma).get("contratos").get(0);
        assertThat(c.get("ultimaActividad").isNull()).isTrue();
        assertThat(c.get("diasSinMovimiento").isNull()).isTrue();
    }

    @Test
    void muestraLaProximaEntregaAcordadaQueNoHaPasado() throws Exception {
        JsonNode sinAcuerdo = supervisor(seguimiento(tokenAdmin), idConFirma).get("contratos").get(0);
        assertThat(sinAcuerdo.get("entregasAcordadas").asInt()).isZero();
        assertThat(sinAcuerdo.get("proximaEntrega").isNull()).isTrue();

        LocalDate hoy = LocalDate.now(reloj);
        entrega(1, hoy.minusDays(5));
        entrega(2, hoy.plusDays(3));
        entrega(3, hoy.plusDays(30));
        JsonNode c = supervisor(seguimiento(tokenAdmin), idConFirma).get("contratos").get(0);
        assertThat(c.get("entregasAcordadas").asInt()).isEqualTo(3);
        assertThat(c.get("proximaEntrega").get("numero").asInt()).isEqualTo(2);
        assertThat(c.get("proximaEntrega").get("fecha").asString()).isEqualTo(hoy.plusDays(3).toString());
    }

    private void entrega(int numero, LocalDate fecha) {
        entregaRepository.save(new EntregaAcordada(contratoRepository.findById(contratoId).orElseThrow(),
                numero, fecha, "Entrega " + numero));
    }

    /**
     * El resumen es lo primero que lee la Subdirección: las cifras tienen que
     * sumar los contratos activos, y el suspendido no se cuenta como atrasado.
     */
    @Test
    void elResumenCuentaLosContratosYElOrdenPoneAdelanteLoQueVaMal() throws Exception {
        LocalDate hoy = LocalDate.now(reloj);
        // El de Ana queda vencido con sub-pasos abiertos; el otro, recién empezado.
        fechas(contratoId, hoy.minusDays(90), hoy.minusDays(5));
        fechas(contratoSinSupervisorId, hoy, hoy.plusDays(300));

        JsonNode r = seguimiento(tokenAdmin);
        JsonNode resumen = r.get("resumen");
        assertThat(resumen.get("corte").asString()).isEqualTo(hoy.toString());
        assertThat(resumen.get("atrasados").asLong()).isPositive();
        assertThat(resumen.get("activos").asLong()).isEqualTo(resumen.get("atrasados").asLong()
                + resumen.get("enRiesgo").asLong() + resumen.get("aTiempo").asLong()
                + resumen.get("sinDatos").asLong());
        assertThat(resumen.get("frase").asString())
                .startsWith("Al " + DateTimeFormatter.ofPattern("dd/MM/yyyy").format(hoy) + ": ")
                .contains("atrasado");
        assertThat(posicion(r, contratoId)).isLessThan(posicion(r, contratoSinSupervisorId));

        jdbc.update("UPDATE contratos SET estado = 'SUSPENDIDO' WHERE id = ?", contratoId);
        JsonNode despues = seguimiento(tokenAdmin);
        assertThat(despues.get("resumen").get("atrasados").asLong())
                .isEqualTo(resumen.get("atrasados").asLong() - 1);
        assertThat(despues.get("resumen").get("suspendidos").asLong()).isPositive();
        assertThat(posicion(despues, contratoId)).isGreaterThan(posicion(despues, contratoSinSupervisorId));
        JsonNode suspendido = supervisor(despues, idConFirma).get("contratos").get(0);
        assertThat(suspendido.get("cronograma").get("semaforo").asString()).isEqualTo("SIN_DATOS");
        assertThat(suspendido.get("cronograma").get("mensaje").asString()).contains("suspendido");
    }

    @Test
    void diceQueFaltaEnCadaContrato() throws Exception {
        JsonNode r = seguimiento(tokenAdmin);
        assertThat(supervisor(r, idConFirma).get("contratos").get(0).get("queFalta").toString())
                .contains("2.2 ").doesNotContain("firma electrónica");
        for (JsonNode c : r.get("contratosSinSupervisor")) {
            assertThat(c.get("queFalta").toString()).contains("Asignarle un supervisor");
        }
    }

    @Test
    void elInformeEnPdfSoloLoDescargaElAdministrador() throws Exception {
        var respuesta = mockMvc.perform(get("/api/seguimiento/supervisores/informe")
                        .header("Authorization", "Bearer " + tokenAdmin))
                .andExpect(status().isOk())
                .andReturn().getResponse();
        assertThat(respuesta.getContentType()).isEqualTo("application/pdf");
        assertThat(respuesta.getHeader("Content-Disposition"))
                .contains("avance-de-los-supervisores-" + LocalDate.now(reloj) + ".pdf");
        try (var pdf = Loader.loadPDF(respuesta.getContentAsByteArray())) {
            assertThat(new PDFTextStripper().getText(pdf))
                    .contains("Avance de los supervisores", "Reporte interno de SICOT", "CO1.PCCNTR.SEGUIM-1");
        }
        mockMvc.perform(get("/api/seguimiento/supervisores/informe")
                        .header("Authorization", "Bearer " + tokenGestion))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/seguimiento/supervisores/informe")
                        .header("Authorization", "Bearer " + login(EMAIL_CON, PASSWORD)))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/seguimiento/supervisores/informe"))
                .andExpect(status().isUnauthorized());
    }

    private void fechas(long id, LocalDate inicio, LocalDate fin) {
        jdbc.update("UPDATE contratos SET fecha_inicio = ?, fecha_fin = ? WHERE id = ?", inicio, fin, id);
    }

    private static int posicion(JsonNode r, long id) {
        int i = 0;
        for (JsonNode n : r.get("ordenDeAtencion")) {
            if (n.asLong() == id) {
                return i;
            }
            i++;
        }
        throw new AssertionError("El contrato " + id + " no está en el orden de atención");
    }

    @Test
    void unContratoAbiertoSinSupervisorNoSeEsconde() throws Exception {
        JsonNode sin = seguimiento(tokenAdmin).get("contratosSinSupervisor");
        assertThat(sin).anySatisfy(c -> assertThat(c.get("id").asLong()).isEqualTo(contratoSinSupervisorId));
    }

    @Test
    void soloElAdministradorPuedeVerlo() throws Exception {
        mockMvc.perform(get("/api/seguimiento/supervisores")
                        .header("Authorization", "Bearer " + login(EMAIL_CON, PASSWORD)))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/seguimiento/supervisores")
                        .header("Authorization", "Bearer " + tokenGestion))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/seguimiento/supervisores"))
                .andExpect(status().isUnauthorized());
    }

    private JsonNode seguimiento(String token) throws Exception {
        return objectMapper.readTree(mockMvc.perform(get("/api/seguimiento/supervisores")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
    }

    private JsonNode supervisor(JsonNode r, long id) {
        for (JsonNode s : r.get("supervisores")) {
            if (s.get("id").asLong() == id) {
                return s;
            }
        }
        throw new AssertionError("El supervisor " + id + " no aparece en el seguimiento");
    }

    private void cambiarSubetapa(String token, long id, String estado) throws Exception {
        mockMvc.perform(patch("/api/subetapas/{id}/estado", id)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"estado\":\"" + estado + "\"}"))
                .andExpect(status().isOk());
    }

    private long crearSupervisor(String nombre, String email) throws Exception {
        String respuesta = mockMvc.perform(post("/api/usuarios")
                        .header("Authorization", "Bearer " + tokenAdmin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"nombre":"%s","email":"%s","password":"%s","telefono":"3000000000","rol":"SUPERVISOR"}
                                """.formatted(nombre, email, PASSWORD)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        darPorPropiasLasContrasenasAsignadas();
        return objectMapper.readTree(respuesta).get("id").asLong();
    }

    private long crearContrato(String numero) throws Exception {
        String respuesta = mockMvc.perform(post("/api/contratos")
                        .header("Authorization", "Bearer " + tokenGestion)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"numeroContrato":"%s","objeto":"Contrato del escenario de seguimiento","valor":1000000,
                                 "fechaInicio":"2026-01-01","fechaFin":"2026-12-31"}
                                """.formatted(numero)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(respuesta).get("id").asLong();
    }

    private void asignarSupervisor(long id, long supervisorId) throws Exception {
        mockMvc.perform(patch("/api/contratos/{id}/supervisor", id)
                        .header("Authorization", "Bearer " + tokenGestion)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"supervisorId\":" + supervisorId + "}"))
                .andExpect(status().isOk());
    }

    private void activar(long id) throws Exception {
        mockMvc.perform(patch("/api/contratos/{id}/estado", id)
                        .header("Authorization", "Bearer " + tokenGestion)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"estado\":\"ACTIVO\"}"))
                .andExpect(status().isOk());
    }

    private String login(String email, String password) throws Exception {
        String cuerpo = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readValue(cuerpo, AuthResponse.class).token();
    }

    /**
     * Revisión del 24-09-2026: si a la cuenta asignada se le cambia el rol, su
     * contrato abierto no aparecía en ninguna lista del seguimiento.
     *
     * <p>Desde la auditoría del 02-10-2026 la API ya no deja quitarle el rol a
     * quien tiene contratos en curso (UsuarioService), así que ese estado solo
     * puede venir de datos anteriores; se reproduce escribiendo el rol por
     * JDBC. El seguimiento tiene que seguir mostrándolo.
     */
    @Test
    void unContratoCuyoSupervisorDejoDeSerloAparaceSinSupervisor() throws Exception {
        mockMvc.perform(put("/api/usuarios/{id}", idConFirma)
                        .header("Authorization", "Bearer " + tokenAdmin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"nombre":"Ana Con Firma","email":"%s","telefono":"3000000000","rol":"GESTION"}
                                """.formatted(EMAIL_CON)))
                .andExpect(status().isBadRequest());
        jdbc.update("UPDATE usuarios SET rol = 'GESTION' WHERE id = ?", idConFirma);

        JsonNode sin = seguimiento(tokenAdmin).get("contratosSinSupervisor");
        assertThat(sin).anySatisfy(c -> assertThat(c.get("id").asLong()).isEqualTo(contratoId));
    }

    /**
     * La subetapa en curso es la primera sin cerrar de la etapa actual, aunque
     * nadie la haya puesto EN_CURSO: el panel del supervisor cierra las
     * subetapas de PENDIENTE a COMPLETADA.
     */
    @Test
    void laSubetapaEnCursoEsLaPrimeraSinCerrarAunqueEsteEnPendiente() throws Exception {
        String tokenSupervisor = login(EMAIL_CON, PASSWORD);
        JsonNode subs = objectMapper.readTree(mockMvc.perform(get("/api/contratos/{id}/etapas", contratoId)
                        .header("Authorization", "Bearer " + tokenSupervisor))
                .andReturn().getResponse().getContentAsString()).get(1).get("subEtapas");
        // 2.2 estaba EN_CURSO; se cierra, y 2.3 queda PENDIENTE sin que nadie la inicie.
        cambiarSubetapa(tokenSupervisor, subs.get(1).get("id").asLong(), "COMPLETADA");

        JsonNode c = supervisor(seguimiento(tokenAdmin), idConFirma).get("contratos").get(0);
        assertThat(c.get("subetapaEnCurso").get("codigo").asString()).isEqualTo("2.3");
        assertThat(c.get("subetapaEnCurso").get("estado").asString()).isEqualTo("PENDIENTE");
    }
}
