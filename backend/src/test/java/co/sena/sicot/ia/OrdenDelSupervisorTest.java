package co.sena.sicot.ia;

import co.sena.sicot.dto.documento.DocumentoResponse;
import co.sena.sicot.dto.etapa.EtapaResponse;
import co.sena.sicot.dto.etapa.SubetapaResponse;
import co.sena.sicot.dto.ia.ChatResponse;
import co.sena.sicot.dto.ia.ChatResponse.TipoAccion;
import co.sena.sicot.entity.enums.EstadoDocumento;
import co.sena.sicot.entity.enums.EstadoEtapa;
import co.sena.sicot.entity.enums.EstadoSubetapa;
import co.sena.sicot.entity.enums.TipoDocumento;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Las órdenes del supervisor al Copiloto, con la matriz de la auditoría del
 * 2-10-2026: cada una se atiende sin modelo y devuelve la pantalla que hay que
 * abrir, nunca una acción que firme, marque o genere.
 */
class OrdenDelSupervisorTest {

    private final OrdenDelSupervisor orden = new OrdenDelSupervisor();
    private final AtomicInteger lecturasDeDocumentos = new AtomicInteger();

    private static SubetapaResponse sub(long id, String codigo, String nombre, EstadoSubetapa estado) {
        return new SubetapaResponse(id, codigo, nombre, null, estado, "Supervisor");
    }

    /**
     * Un contrato en el paso 3 con el proceso real: el Acta de Inicio cargada
     * firmada en el 2.1, la foto de 3.1 cargada y el 3.2 pendiente.
     */
    private static List<EtapaResponse> contratoEnElPaso3() {
        return List.of(
                new EtapaResponse(2L, 2, "INICIO — Acta de Inicio y arranque (GCCON-F-018)", EstadoEtapa.COMPLETADA,
                        100, List.of(
                        new SubetapaResponse(21L, "2.1", "Firma y devolución del Acta de Inicio (GCCON-F-018)", null,
                                EstadoSubetapa.COMPLETADA, "Supervisor", "ACTA_FIRMADA_Y_ENVIO"),
                        sub(23, "2.3", "Verificación de especificaciones en SECOP II", EstadoSubetapa.COMPLETADA))),
                new EtapaResponse(3L, 3, "INSPECCIÓN — Monitoreo y Ejecución", EstadoEtapa.EN_CURSO, 25, List.of(
                        sub(31, "3.1", "Verificación física de la entrega en bodega", EstadoSubetapa.COMPLETADA),
                        sub(32, "3.2", "Carga de evidencia fotográfica georreferenciada", EstadoSubetapa.PENDIENTE),
                        sub(33, "3.3", "Comparación cantidad/calidad vs. ficha técnica", EstadoSubetapa.PENDIENTE),
                        sub(34, "3.4", "Firma del Informe de Supervisión (GCCON-F-031)", EstadoSubetapa.PENDIENTE))),
                new EtapaResponse(4L, 4, "RECEPCIÓN — Acta de Recibo", EstadoEtapa.PENDIENTE, 0, List.of(
                        sub(43, "4.3", "Firma del Acta de Recibo (GIL-F-010)", EstadoSubetapa.PENDIENTE))),
                new EtapaResponse(5L, 5, "CERTIFICACIÓN — Cumplimiento y Trámite de Pago", EstadoEtapa.PENDIENTE, 0,
                        List.of(sub(53, "5.3", "Firma de la Certificación de cumplimiento", EstadoSubetapa.PENDIENTE))));
    }

    /**
     * El Acta de Inicio firmada que cargó el supervisor en el 2.1 (id 900) y un
     * borrador del Acta de Recibo sin firmar (id 901).
     */
    private List<DocumentoResponse> documentos() {
        lecturasDeDocumentos.incrementAndGet();
        return List.of(
                documento(900L, 21L, Instant.parse("2026-09-20T15:00:00Z"), "Acta de Inicio firmada"),
                documento(901L, 43L, null, "Documento 901"));
    }

    private static DocumentoResponse documento(long id, long subetapaId, Instant fechaFirma, String nombre) {
        return new DocumentoResponse(id, 1L, subetapaId, null, null, null, nombre, TipoDocumento.PDF,
                fechaFirma == null ? EstadoDocumento.PENDIENTE : EstadoDocumento.APROBADO, 1000L, true,
                fechaFirma == null ? null : "FIRMA-1", fechaFirma, null, null, "Alex Zapata", Instant.now(), null,
                null, null, null, null);
    }

    private Optional<ChatResponse> interpretar(String pregunta) {
        Supplier<List<DocumentoResponse>> docs = this::documentos;
        return orden.interpretar(pregunta, contratoEnElPaso3(), docs, () -> Optional.of("Va algo por detrás."));
    }

    // ─────────────────────────────────────────────────────────────────────────
    // La matriz
    // ─────────────────────────────────────────────────────────────────────────

    @ParameterizedTest(name = "«{0}» → {1} {2}")
    @CsvSource(delimiter = '|', textBlock = """
            genera el acta de recibo            | ABRIR_DOCUMENTO     | 4.3
            redacta el informe de supervisión   | ABRIR_DOCUMENTO     | 3.4
            firma el documento                  | ABRIR_DOCUMENTO     | 3.4
            fírmalo                             | ABRIR_DOCUMENTO     | 3.4
            marca como completado el 3.3        | IR_A_SUBPASO        | 3.3
            márcalo como hecho                  | ABRIR_EVIDENCIA     | 3.2
            cierra el paso 3                    | IR_A_PASO           |
            llévame al paso 3                   | IR_A_PASO           |
            abre el 3.3                         | IR_A_SUBPASO        | 3.3
            abre la carga de fotos              | ABRIR_EVIDENCIA     | 3.2
            sube la foto de la entrega          | ABRIR_EVIDENCIA     | 3.2
            llévame al siguiente paso           | ABRIR_EVIDENCIA     | 3.2
            descarga el acta de inicio          | DESCARGAR_DOCUMENTO | 2.1
            descarga los documentos             | MOSTRAR_DOCUMENTOS  |
            muéstrame las alertas               | MOSTRAR_ALERTAS     |
            cambia el tema a claro              | IR_A_CONFIGURACION  |
            por favor llévame al 4.3            | ABRIR_DOCUMENTO     | 4.3
            ¿me puedes abrir el paso 4?         | IR_A_PASO           |
            q me abras el paso 5                |                     |
            llévame al paso tres                | IR_A_PASO           |
            abre el paso cuatro                 | IR_A_PASO           |
            firma el 3.4                        | ABRIR_DOCUMENTO     | 3.4
            genera el documento del 4.3         | ABRIR_DOCUMENTO     | 4.3
            marca como completado el 3.4        | ABRIR_DOCUMENTO     | 3.4
            firma el 3.3                        | IR_A_SUBPASO        | 3.3
            """)
    @DisplayName("cada orden de la matriz abre la pantalla que corresponde")
    void cadaOrdenAbreLaPantallaQueCorresponde(String pregunta, TipoAccion tipo, String subpaso) {
        Optional<ChatResponse> r = interpretar(pregunta);
        if (tipo == null) {
            assertThat(r).as(pregunta).isEmpty();
            return;
        }
        assertThat(r).as(pregunta).isPresent();
        assertThat(r.get().fuente()).isEqualTo(ChatResponse.Fuente.SISTEMA);
        assertThat(r.get().accion().tipo()).as(pregunta).isEqualTo(tipo);
        assertThat(r.get().accion().subpaso()).as(pregunta).isEqualTo(subpaso);
        // Nada en el texto puede decir que ya se hizo.
        assertThat(r.get().respuesta()).doesNotContainIgnoringCase("listo,").doesNotContain("ya firmé")
                .doesNotContain("ya marqué").doesNotContain("ya generé");
    }

    @Test
    @DisplayName("«firma…» nunca firma: dice que la firma es del supervisor y lleva a «Revisar antes de firmar»")
    void firmarNuncaFirma() {
        ChatResponse r = interpretar("firma el informe de supervisión").orElseThrow();

        assertThat(r.respuesta())
                .startsWith("Yo no puedo firmar: la firma de «Informe de Supervisión» (GCCON-F-031) es suya")
                .contains("Se firma en el sub-paso 3.4 (paso 3: INSPECCIÓN — Monitoreo y Ejecución), que está "
                        + "pendiente.")
                .contains("Así se hace: " + FlujoDeFirma.COMPLETO)
                .endsWith("Con el botón de abajo abre ese sub-paso.");
        assertThat(r.accion().documentoTipo()).isEqualTo("INFORME_SUPERVISION");
        assertThat(r.accion().paso()).isEqualTo(3);
        assertThat(r.accion().documentoId()).isNull();
    }

    @Test
    @DisplayName("«genera…» no redacta nada en el chat")
    void generarNoRedactaEnElChat() {
        assertThat(interpretar("redacta el informe de supervisión").orElseThrow().respuesta())
                .startsWith("Yo no genero ni redacto documentos en el chat: SICOT arma «Informe de Supervisión» "
                        + "(GCCON-F-031) con los datos exactos del contrato y solo usted lo firma.");
    }

    @Test
    @DisplayName("«marca como completado el 3.3» dice que lo marca él y le deja el botón")
    void marcarLoHaceElSupervisor() {
        ChatResponse r = interpretar("marca como completado el 3.3").orElseThrow();

        assertThat(r.respuesta()).isEqualTo("Yo no marco sub-pasos: lo hace usted cuando lo haya verificado. "
                + "Sub-paso 3.3: Comparación cantidad/calidad vs. ficha técnica, pendiente. En SICOT: cuando lo "
                + "haya hecho, márquelo como completado. Con el botón de abajo abre ese sub-paso.");
        assertThat(r.accion().etiqueta()).isEqualTo("Abrir el sub-paso 3.3");
    }

    @Test
    @DisplayName("descargar solo se ofrece con un documento firmado que existe")
    void descargarSoloUnDocumentoFirmado() {
        // El acta no la arma SICOT: se descarga la que el supervisor cargó firmada.
        ChatResponse firmada = interpretar("descarga el acta de inicio").orElseThrow();
        assertThat(firmada.accion().tipo()).isEqualTo(TipoAccion.DESCARGAR_DOCUMENTO);
        assertThat(firmada.accion().documentoId()).isEqualTo(900L);
        assertThat(firmada.accion().etiqueta()).isEqualTo("Descargar el Acta de Inicio firmada");

        ChatResponse borrador = interpretar("descarga el acta de recibo").orElseThrow();
        assertThat(borrador.accion().tipo()).isEqualTo(TipoAccion.ABRIR_DOCUMENTO);
        assertThat(borrador.accion().documentoId()).isNull();
        assertThat(borrador.respuesta()).contains("todavía no está firmado: hay un borrador pendiente en el sub-paso 4.3");

        ChatResponse noExiste = interpretar("descarga el informe de supervisión").orElseThrow();
        assertThat(noExiste.accion().tipo()).isEqualTo(TipoAccion.ABRIR_DOCUMENTO);
        assertThat(noExiste.respuesta()).contains("todavía no existe en este contrato: se arma en el sub-paso 3.4");
    }

    @Test
    @DisplayName("los documentos solo se leen si la orden necesita saber si uno está firmado")
    void losDocumentosSoloSeLeenSiHaceFalta() {
        interpretar("firma el informe de supervisión");
        interpretar("llévame al paso 3");
        assertThat(lecturasDeDocumentos.get()).isZero();

        interpretar("descarga el acta de inicio");
        assertThat(lecturasDeDocumentos.get()).isEqualTo(1);
    }

    @Test
    @DisplayName("«el acta» o «el informe» a secas: pregunta cuál, sin adivinar ni ofrecer botón")
    void unNombreAmbiguoPideAclaracion() {
        ChatResponse r = interpretar("genera el acta").orElseThrow();

        assertThat(r.respuesta()).isEqualTo("¿Cuál de ellos? «Acta de Inicio» (GCCON-F-018), que llega de "
                + "Contratación y se carga firmada y «Acta de Recibo a Satisfacción de Bienes» (GIL-F-010) va en el "
                + "sub-paso 4.3. Dígame cuál y le dejo el botón para abrirlo.");
        assertThat(r.accion()).isNull();
    }

    @Test
    @DisplayName("el Oficio de Pago no es del supervisor: lo dice y lleva a la Certificación (5.3)")
    void elOficioDePagoNoEsDelSupervisor() {
        ChatResponse r = interpretar("genera el oficio de pago").orElseThrow();

        assertThat(r.respuesta()).startsWith("«Oficio de Pago» (GRF-F-089) lo firma el Ordenador del gasto");
        assertThat(r.accion().subpaso()).isEqualTo("5.3");
    }

    @Test
    @DisplayName("cargar otro archivo que no sea la foto: dice que en SICOT no hay dónde, sin botón")
    void cargarOtroArchivoNoExiste() {
        ChatResponse r = interpretar("sube la factura").orElseThrow();

        assertThat(r.respuesta()).startsWith("En SICOT se cargan el Acta de Inicio firmada con la evidencia de su "
                + "envío (en el sub-paso del acta, paso 2) y las fotos de la entrega (3.1 y 3.2).");
        assertThat(r.accion()).isNull();
    }

    @Test
    @DisplayName("cambiar un dato del contrato: lo diligencia Gestión")
    void cambiarUnDatoDelContrato() {
        ChatResponse r = interpretar("cambia el valor del contrato").orElseThrow();

        assertThat(r.respuesta()).contains("los diligencia Gestión");
        assertThat(r.accion()).isNull();
    }

    @Test
    @DisplayName("«¿qué puedes hacer?» dice lo que hace y lo que no, sin modelo")
    void quePuedesHacer() {
        ChatResponse r = interpretar("¿Qué puedes hacer?").orElseThrow();

        assertThat(r.respuesta()).isEqualTo(OrdenDelSupervisor.LO_QUE_HACE)
                .contains("no firmo, no genero documentos, no marco sub-pasos");
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Lo que no es una orden sigue su camino
    // ─────────────────────────────────────────────────────────────────────────

    @ParameterizedTest
    @ValueSource(strings = {
            "¿cómo se genera el acta de inicio?", "que pasa si no firma el acta de inicio", "¿firma el contratista el acta?",
            "¿quién firma el acta de inicio?", "firma el acta si ya está todo", "hola", "hazme un resumen del contrato",
            "cierra la sesión", "¿en qué paso voy?", "", "abre"})
    @DisplayName("lo que no es una orden reconocible no se atiende aquí")
    void loQueNoEsUnaOrdenSigueSuCamino(String pregunta) {
        assertThat(interpretar(pregunta)).as(pregunta).isEmpty();
    }

    @Test
    @DisplayName("sin etapas no se inventa a dónde llevarlo")
    void sinEtapasNoHayOrden() {
        assertThat(orden.interpretar("llévame al paso 3", List.of(), List::of, Optional::empty)).isEmpty();
        assertThat(orden.interpretar(null, null, List::of, Optional::empty)).isEmpty();
    }

    // ─────────────────────────────────────────────────────────────────────────
    // ADR-023: la orden dicha como pregunta («¿cómo subo las fotos?»)
    // ─────────────────────────────────────────────────────────────────────────

    @ParameterizedTest(name = "«{0}» → {1} {2}")
    @CsvSource(delimiter = '|', textBlock = """
            ¿Cómo subo las fotos de la entrega?          | ABRIR_EVIDENCIA     | 3.2
            ¿cómo tomo la foto?                          | ABRIR_EVIDENCIA     | 3.2
            ¿Cómo firmo el informe de supervisión?       | ABRIR_DOCUMENTO     | 3.4
            ¿cómo genero el acta de recibo?              | ABRIR_DOCUMENTO     | 4.3
            ¿Cómo puedo descargar el acta de inicio?     | DESCARGAR_DOCUMENTO | 2.1
            ¿dónde descargo el acta de inicio?           | DESCARGAR_DOCUMENTO | 2.1
            ¿cómo marco un sub-paso como completado?     | ABRIR_EVIDENCIA     | 3.2
            ¿dónde veo las alertas?                      | MOSTRAR_ALERTAS     |
            ¿cómo hago para abrir el paso 4?             | IR_A_PASO           |
            """)
    @DisplayName("«¿cómo subo…?», «¿dónde descargo…?»: la misma pantalla que la orden")
    void laOrdenDichaComoPreguntaAbreLaMismaPantalla(String pregunta, TipoAccion tipo, String subpaso) {
        ChatResponse r = interpretar(pregunta).orElseThrow();

        assertThat(r.fuente()).isEqualTo(ChatResponse.Fuente.SISTEMA);
        assertThat(r.accion().tipo()).as(pregunta).isEqualTo(tipo);
        assertThat(r.accion().subpaso()).as(pregunta).isEqualTo(subpaso);
    }

    @ParameterizedTest(name = "«{0}» no es una orden")
    @ValueSource(strings = {
            // Tercera persona: pregunta por otro, no por el botón.
            "¿Cómo firma el contratista el acta?",
            // La contesta la ficha del documento, con su ficha completa.
            "¿Cómo se firma el informe de supervisión?",
            // La contesta FichaDelInsumo, que además dice dónde se consigue.
            "¿Dónde subo la factura?",
            // Un caso: va al modelo.
            "¿cómo subo las fotos si el contratista no me dejó entrar a la bodega?",
            "¿cómo hago?"})
    @DisplayName("lo que no pregunta por el botón no se toma por una orden")
    void loQueNoPreguntaPorElBotonNoEsOrden(String pregunta) {
        assertThat(interpretar(pregunta)).as(pregunta).isEmpty();
    }

    @Test
    @DisplayName("«¿cómo cambio mi contraseña?» dice dónde está, sin cambiarla")
    void cambiarLaContrasenaDiceDondeEsta() {
        ChatResponse r = interpretar("¿Cómo cambio mi contraseña?").orElseThrow();

        assertThat(r.respuesta()).startsWith("Yo no puedo cambiar su contraseña")
                .contains("«Cambiar contraseña»")
                .contains("al menos 12 caracteres");
        assertThat(r.accion()).isNull();
    }

    @Test
    void comoHagoLaOrdenSacaElVerbo() {
        assertThat(OrdenDelSupervisor.comoHagoLaOrden("como subo las fotos")).contains("subir las fotos");
        assertThat(OrdenDelSupervisor.comoHagoLaOrden("como puedo descargar el acta")).contains("descargar el acta");
        assertThat(OrdenDelSupervisor.comoHagoLaOrden("como firma el contratista")).isEmpty();
        assertThat(OrdenDelSupervisor.comoHagoLaOrden("que es el acta")).isEmpty();
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Los casos de borde de cada verbo (MDL-149)
    // ─────────────────────────────────────────────────────────────────────────

    /** Un contrato de antes del 15-10-2026: sin el sub-paso donde se carga el acta firmada. */
    private static List<EtapaResponse> contratoAntiguoSinSubpasoDelActa() {
        return List.of(
                new EtapaResponse(2L, 2, "INICIO", EstadoEtapa.EN_CURSO, 0, List.of(
                        sub(22, "2.2", "Comunicación a SST y ambiental", EstadoSubetapa.PENDIENTE))),
                new EtapaResponse(3L, 3, "INSPECCIÓN", EstadoEtapa.PENDIENTE, 0, List.of(
                        sub(34, "3.4", "Firma del Informe de Supervisión (GCCON-F-031)", EstadoSubetapa.PENDIENTE))));
    }

    /** Todo completado, sin documentos firmados en la lista. */
    private static List<EtapaResponse> contratoCerrado() {
        return List.of(
                new EtapaResponse(3L, 3, "INSPECCIÓN", EstadoEtapa.COMPLETADA, 100, List.of(
                        sub(31, "3.1", "Verificación física de la entrega en bodega", EstadoSubetapa.COMPLETADA),
                        sub(32, "3.2", "Carga de evidencia fotográfica", EstadoSubetapa.COMPLETADA),
                        sub(34, "3.4", "Firma del Informe de Supervisión (GCCON-F-031)", EstadoSubetapa.COMPLETADA))),
                new EtapaResponse(4L, 4, "RECEPCIÓN", EstadoEtapa.COMPLETADA, 100, List.of(
                        sub(43, "4.3", "Firma del Acta de Recibo (GIL-F-010)", EstadoSubetapa.COMPLETADA))),
                new EtapaResponse(5L, 5, "CERTIFICACIÓN", EstadoEtapa.COMPLETADA, 100, List.of(
                        sub(53, "5.3", "Firma de la Certificación de cumplimiento", EstadoSubetapa.COMPLETADA))),
                new EtapaResponse(6L, 6, "CIERRE", EstadoEtapa.COMPLETADA, 100, List.of(
                        sub(63, "6.3", "Firma del Informe Final (GCCON-F-030)", EstadoSubetapa.COMPLETADA))));
    }

    private Optional<ChatResponse> interpretarEn(String pregunta, List<EtapaResponse> etapas,
                                                 List<DocumentoResponse> documentos) {
        return orden.interpretar(pregunta, etapas, () -> documentos, Optional::empty);
    }

    private String texto(Optional<ChatResponse> r) {
        assertThat(r).isPresent();
        return r.get().respuesta();
    }

    @Test
    @DisplayName("firmar en un sub-paso sin documento dice cómo se registra y abre ese sub-paso")
    void firmarEnUnSubpasoSinDocumento() {
        Optional<ChatResponse> r = interpretar("firma el 3.3");

        assertThat(texto(r)).startsWith("En el sub-paso 3.3 no se firma ningún documento.");
        assertThat(r.get().accion()).isNotNull();
    }

    @Test
    @DisplayName("configuración y documentos se abren con su botón, sin modelo")
    void configuracionYDocumentos() {
        assertThat(texto(interpretar("abre la configuración"))).isEqualTo("Con el botón de abajo abre Configuración.");
        assertThat(texto(interpretar("muéstrame los documentos"))).contains("pestaña Documentos");
        assertThat(texto(interpretar("descarga los documentos"))).contains("se descargan desde la pestaña Documentos");
        assertThat(texto(interpretar("muéstrame las alertas"))).endsWith("Cronograma: Va algo por detrás.");
    }

    @Test
    @DisplayName("descargar un documento: firmado, en borrador o que aún no existe")
    void descargarSegunElEstadoDelDocumento() {
        // El Acta de Recibo (4.3) tiene un borrador sin firmar (id 901).
        assertThat(texto(interpretar("descarga el acta de recibo")))
                .contains("todavía no está firmado: hay un borrador pendiente en el sub-paso 4.3");
        // La Certificación (5.3) no tiene nada todavía.
        assertThat(texto(interpretar("descarga la certificación de cumplimiento")))
                .contains("todavía no existe en este contrato: se arma en el sub-paso 5.3");
        // El acta firmada que cargó en el 2.1.
        Optional<ChatResponse> acta = interpretar("descarga el acta de inicio");
        assertThat(texto(acta)).contains("El acta firmada que cargó en el sub-paso 2.1 está en el expediente");
        assertThat(acta.get().accion()).isNotNull();
    }

    @Test
    @DisplayName("sin el acta cargada, descargarla dice que todavía no está y abre el sub-paso")
    void descargarElActaQueNoSeHaCargado() {
        Optional<ChatResponse> r = interpretarEn("descarga el acta de inicio", contratoEnElPaso3(), List.of());

        assertThat(texto(r)).startsWith("Todavía no ha cargado el acta firmada:").contains("en el sub-paso 2.1");
        assertThat(r.get().accion()).isNotNull();
    }

    @Test
    @DisplayName("el Acta de Inicio en un contrato sin su sub-paso explica el proceso sin inventar un botón")
    void actaDeInicioEnUnContratoAntiguo() {
        List<EtapaResponse> antiguo = contratoAntiguoSinSubpasoDelActa();

        Optional<ChatResponse> r = interpretarEn("firma el acta de inicio", antiguo, List.of());
        assertThat(texto(r)).startsWith("Yo no puedo firmar «Acta de Inicio»")
                .contains("Este contrato es de antes del proceso actual");
        assertThat(r.get().accion()).isNull();
        assertThat(texto(interpretarEn("genera el acta de inicio", antiguo, List.of())))
                .startsWith("Yo no genero «Acta de Inicio»");
    }

    @Test
    @DisplayName("el sub-paso del acta ya completado se dice así, aunque pidan firmarla")
    void actaDeInicioYaCompletada() {
        assertThat(texto(interpretar("firma el acta de inicio")))
                .contains("El sub-paso 2.1, donde se cargan el acta firmada y la evidencia del envío, ya está completado.");
    }

    @Test
    @DisplayName("«firma el documento del paso N» va al documento de ese paso, o dice que no hay")
    void elDocumentoDeUnPaso() {
        assertThat(texto(interpretar("firma el documento del paso 4"))).contains("sub-paso 4.3");
        assertThat(texto(interpretar("firma el documento del paso 2")))
                .contains("El sub-paso 2.1, donde se cargan el acta firmada");
        List<EtapaResponse> soloElPaso2 = contratoAntiguoSinSubpasoDelActa().subList(0, 1);
        assertThat(texto(interpretarEn("firma el documento del paso 2", soloElPaso2, List.of())))
                .isEqualTo("En el paso 2 no se firma ningún documento formal.");
    }

    @Test
    @DisplayName("con todo firmado, «el documento» lleva a Documentos y marcar no tiene nada pendiente")
    void unContratoCerrado() {
        List<EtapaResponse> cerrado = contratoCerrado();

        Optional<ChatResponse> r = interpretarEn("abre el documento", cerrado, List.of());
        assertThat(texto(r)).startsWith("Los cuatro documentos formales que arma SICOT en este contrato ya están "
                + "firmados.");
        assertThat(r.get().accion()).isNotNull();
        assertThat(texto(interpretarEn("marca como completado", cerrado, List.of())))
                .isEqualTo("No le queda ningún sub-paso pendiente: todos están completados.");
        assertThat(texto(interpretarEn("abre el paso siguiente", cerrado, List.of())))
                .isEqualTo("No le queda ningún sub-paso pendiente: todos están completados.");
        assertThat(texto(interpretarEn("abre las fotos", cerrado, List.of())))
                .startsWith("Los sub-pasos de las fotos de la entrega (3.1 y 3.2) ya están completados.");
        assertThat(texto(interpretarEn("marca el paso 4", cerrado, List.of())))
                .startsWith("El paso 4: RECEPCIÓN ya está completo.");
        assertThat(texto(interpretarEn("abre el paso 5", cerrado, List.of()))).contains("ya está completo");
    }

    @Test
    @DisplayName("marcar y abrir un paso con pendientes los cuenta, sin marcar nada")
    void marcarYAbrirUnPasoConPendientes() {
        assertThat(texto(interpretar("marca el paso 3")))
                .startsWith("Yo no marco pasos:").contains("Al paso 3: INSPECCIÓN — Monitoreo y Ejecución le quedan pendientes");
        assertThat(texto(interpretar("abre el paso 3"))).contains("le quedan 3 sub-pasos pendientes");
        assertThat(texto(interpretar("abre el paso 4"))).contains("le queda 1 sub-paso pendiente");
        assertThat(texto(interpretar("marca como completado el 3.1"))).contains("ya está completado");
    }

    @Test
    @DisplayName("las fotos en un contrato sin 3.1 ni 3.2 no mandan a un sub-paso que no existe")
    void fotosSinSusSubpasos() {
        assertThat(texto(interpretarEn("sube las fotos", contratoAntiguoSinSubpasoDelActa(), List.of())))
                .startsWith("Este contrato no tiene registrados los sub-pasos 3.1 y 3.2");
    }

    @Test
    @DisplayName("cambiar los datos del contrato o el tema no lo hace el Copiloto")
    void cambiarLoQueNoEsDelCopiloto() {
        assertThat(texto(interpretar("cambia el valor del contrato"))).contains("los diligencia Gestión");
        assertThat(texto(interpretar("cambia el tema a oscuro"))).contains("se cambian en Configuración");
        assertThat(interpretar("cambia la fuente")).isEmpty();
    }

    @Test
    @DisplayName("sin etapas, o con una orden que no conoce, deja seguir la pregunta")
    void loQueNoEsUnaOrden() {
        assertThat(orden.interpretar("abre el paso 3", List.of(), List::of, Optional::empty)).isEmpty();
        assertThat(orden.interpretar("abre el paso 3", null, List::of, Optional::empty)).isEmpty();
        assertThat(interpretar("")).isEmpty();
        assertThat(interpretar("abre el paso 3 si ya cargué las fotos")).isEmpty();
        assertThat(interpretar("x".repeat(250))).isEmpty();
        assertThat(texto(interpretar("qué puedes hacer"))).isEqualTo(OrdenDelSupervisor.LO_QUE_HACE);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Cargar, cambiar y los documentos que el contrato no tiene (MDL-149)
    // ─────────────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("cargar el acta firmada o la evidencia del envío lleva al sub-paso del acta, sin cargar nada")
    void cargarElActaOLaEvidenciaDelEnvio() {
        Optional<ChatResponse> acta = interpretar("sube el acta firmada");
        assertThat(texto(acta)).startsWith("Yo no cargo archivos: en el sub-paso 2.1");
        assertThat(acta.get().accion().subpaso()).isEqualTo("2.1");

        assertThat(texto(interpretar("carga la evidencia del envío"))).startsWith("Yo no cargo archivos: en el sub-paso 2.1");
    }

    @Test
    @DisplayName("cargar otro archivo dice qué se carga en SICOT y qué se verifica fuera, sin botón")
    void cargarOtroArchivo() {
        Optional<ChatResponse> r = interpretar("sube la factura");
        assertThat(texto(r)).startsWith("En SICOT se cargan el Acta de Inicio firmada");
        assertThat(r.get().accion()).isNull();
    }

    @Test
    @DisplayName("cargar el acta en un contrato sin el sub-paso del acta no inventa un sub-paso")
    void cargarElActaSinSubpasoDelActa() {
        Optional<ChatResponse> r = interpretarEn("sube el acta firmada", contratoAntiguoSinSubpasoDelActa(), List.of());
        assertThat(r.map(ChatResponse::respuesta).orElse("")).doesNotContain("Yo no cargo archivos: en el sub-paso");
    }

    @Test
    @DisplayName("cambiar la contraseña o los datos del contrato dice quién y dónde, sin hacerlo")
    void cambiarLaContrasenaOLosDatos() {
        assertThat(texto(interpretar("cambia mi contraseña"))).startsWith("Yo no puedo cambiar su contraseña");
        assertThat(texto(interpretar("cambia el valor del contrato")))
                .startsWith("Yo no puedo modificar los datos del contrato");
    }

    @Test
    @DisplayName("el paso se puede nombrar con letras")
    void elPasoConLetras() {
        Optional<ChatResponse> r = interpretar("llévame al paso cuatro");
        assertThat(r).isPresent();
        assertThat(r.get().accion().tipo()).isEqualTo(TipoAccion.IR_A_PASO);
    }

    @Test
    @DisplayName("generar un documento de un sub-paso ya completado lo dice, y uno que el contrato no tiene también")
    void documentoCompletadoONoRegistrado() {
        assertThat(texto(interpretarEn("genera el informe de supervisión", contratoCerrado(), List.of())))
                .contains("ya está completado");
        assertThat(texto(interpretarEn("genera el acta de recibo", contratoAntiguoSinSubpasoDelActa(), List.of())))
                .contains("pero este contrato no lo tiene registrado");
    }

    private ChatResponse responder(String mensaje) {
        return orden.interpretar(mensaje, contratoEnElPaso3(), this::documentos, Optional::empty).orElseThrow();
    }

    /**
     * «Ya firmé el acta» llegaba sin tilde y sin «ya» como «firme el acta», una
     * orden, y el Copiloto contestaba que él no puede firmar (31-12-2026). Es
     * alguien contando lo que hizo: hay que decirle dónde se registra.
     */
    @ParameterizedTest(name = "«{0}» → {1}")
    @CsvSource({
            "Ya firmé el informe de supervisión, 3.4",
            "ya firme el informe de supervision, 3.4",
            "Listo ya cargué las fotos, 3.2",
            "ya las subí, 3.2",
            "ya comparé la ficha técnica, 3.3",
            "ya hice el 3.3, 3.3",
            "ya firmé el acta de recibo, 4.3",
            "ya he revisado todo, 3.2",
            "ya quedó firmada el acta, 4.3",
    })
    void loQueCuentaQueYaHizoNoEsUnaOrden(String mensaje, String subpaso) {
        ChatResponse r = responder(mensaje);

        assertThat(r.respuesta()).as(mensaje).contains("Falta que conste en SICOT").doesNotContain("Yo no");
        assertThat(r.accion().subpaso()).as(mensaje).isEqualTo(subpaso);
    }

    @Test
    void siYaConstaLoDiceYSenalaLoQueSigue() {
        ChatResponse r = responder("ya firmé el acta de inicio");

        assertThat(r.respuesta()).contains("Así consta en SICOT").contains("Lo que sigue es el 3.2");
        assertThat(r.accion().subpaso()).isEqualTo("3.2");
    }

    @Test
    void preguntarSiYaSeHizoNoEsContarlo() {
        assertThat(orden.interpretar("¿ya firmé el informe?", contratoEnElPaso3(), this::documentos, Optional::empty))
                .isEmpty();
    }

    @Test
    @DisplayName("«¿cómo corrijo el 3.1?» dice cómo se vuelve a abrir un sub-paso")
    void corregirUnSubpaso() {
        ChatResponse r = responder("¿cómo corrijo el 3.1?");

        assertThat(r.respuesta()).contains("pulse «Corregir»").contains("Abrir para corregir");
        assertThat(r.accion().subpaso()).isEqualTo("3.1");
    }
}
