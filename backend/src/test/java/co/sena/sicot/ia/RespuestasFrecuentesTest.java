package co.sena.sicot.ia;

import co.sena.sicot.dto.documento.DocumentoResponse;
import co.sena.sicot.dto.etapa.EtapaResponse;
import co.sena.sicot.dto.etapa.SubetapaResponse;
import co.sena.sicot.dto.ia.ChatResponse;
import co.sena.sicot.entity.enums.EstadoDocumento;
import co.sena.sicot.entity.enums.EstadoEtapa;
import co.sena.sicot.entity.enums.EstadoSubetapa;
import co.sena.sicot.entity.enums.TipoDocumento;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Las preguntas frecuentes que llegaban al modelo sin necesidad (ADR-023), y
 * las que tienen que seguir llegando: un caso concreto, una condición, algo que
 * la tabla no explica.
 */
class RespuestasFrecuentesTest {

    private static final ZoneId BOGOTA = ZoneId.of("America/Bogota");
    private final Clock reloj = Clock.fixed(LocalDate.of(2026, 10, 2).atStartOfDay(BOGOTA).plusHours(9).toInstant(),
            BOGOTA);
    private final RespuestasFrecuentes frecuentes = new RespuestasFrecuentes(reloj, new GuiaDelPasoActual());

    /** Con los nombres del proceso real (GcconP010Plantilla): el contrato va en el 3.3. */
    private static final List<EtapaResponse> ETAPAS = List.of(
            new EtapaResponse(1L, 1, "INICIO — Designación de la supervisión (GCCON-F-032)", EstadoEtapa.COMPLETADA,
                    100, List.of(sub(11L, "1.1", "Suscripción y publicación del contrato en SECOP II",
                            EstadoSubetapa.COMPLETADA))),
            new EtapaResponse(2L, 2, "INICIO — Acta de Inicio y arranque (GCCON-F-018)", EstadoEtapa.COMPLETADA, 100,
                    List.of(sub(21L, "2.1", "Firma y devolución del Acta de Inicio (GCCON-F-018)",
                                    EstadoSubetapa.COMPLETADA),
                            sub(24L, "2.4", "Contacto con el contratista y acuerdo de entregas",
                                    EstadoSubetapa.COMPLETADA))),
            new EtapaResponse(3L, 3, "INSPECCIÓN — Monitoreo y Ejecución", EstadoEtapa.EN_CURSO, 50, List.of(
                    sub(31L, "3.1", "Verificación física de la entrega en bodega", EstadoSubetapa.COMPLETADA),
                    sub(33L, "3.3", "Comparación cantidad/calidad vs. ficha técnica", EstadoSubetapa.PENDIENTE),
                    sub(34L, "3.4", "Firma del Informe de Supervisión (GCCON-F-031)", EstadoSubetapa.PENDIENTE))),
            new EtapaResponse(4L, 4, "RECEPCIÓN — Acta de Recibo a Satisfacción", EstadoEtapa.PENDIENTE, 0, List.of(
                    sub(43L, "4.3", "Firma del Acta de Recibo a Satisfacción (GIL-F-010)",
                            EstadoSubetapa.PENDIENTE))));

    private static SubetapaResponse sub(Long id, String codigo, String nombre, EstadoSubetapa estado) {
        return new SubetapaResponse(id, codigo, nombre, null, estado, "Supervisor");
    }

    private Optional<RespuestasFrecuentes.Frecuente> preguntar(String pregunta) {
        return frecuentes.responder(pregunta, ETAPAS, List::of);
    }

    // ─────────────────────────────────────────────────────────────────────
    // Conversación
    // ─────────────────────────────────────────────────────────────────────

    @ParameterizedTest(name = "«{0}» → {1}")
    @CsvSource(delimiter = '|', value = {
            "hola                     | SALUDO",
            "Buenos días              | SALUDO",
            "buenas tardes copiloto   | SALUDO",
            "¿Qué tal?                | SALUDO",
            "gracias                  | AGRADECIMIENTO",
            "Muchas gracias, eso era  | AGRADECIMIENTO",
            "ok                       | AGRADECIMIENTO",
            "listo                    | AGRADECIMIENTO",
            "perfecto, gracias!       | AGRADECIMIENTO",
            "De acuerdo               | AGRADECIMIENTO",
            "adiós                    | DESPEDIDA",
            "gracias, hasta luego     | DESPEDIDA",
            "¿quién eres?             | IDENTIDAD",
            "¿Eres una IA?            | IDENTIDAD",
            "copiloto, ¿quién eres?   | IDENTIDAD",
            "¿Cómo funciona el copiloto? | IDENTIDAD"})
    @DisplayName("la conversación pura se contesta sin modelo")
    void laConversacionPuraSeContestaSinModelo(String mensaje, RespuestasFrecuentes.Tema tema) {
        RespuestasFrecuentes.Frecuente f = frecuentes.conversacion(mensaje).orElseThrow();

        assertThat(f.tema()).isEqualTo(tema);
        assertThat(f.respuesta().fuente()).isEqualTo(ChatResponse.Fuente.SISTEMA);
    }

    @ParameterizedTest(name = "«{0}» no es solo conversación")
    @ValueSource(strings = {
            "hola, ¿en qué paso voy?",
            "gracias, pero el contratista no ha entregado",
            "ok, ¿y el valor?",
            "no",
            "si",
            "¿cómo va?",
            ""})
    @DisplayName("si el mensaje trae algo más que un saludo o un «gracias», no lo contesta la conversación")
    void loQueTraeAlgoMasNoEsConversacion(String mensaje) {
        assertThat(frecuentes.conversacion(mensaje)).isEmpty();
    }

    @Test
    @DisplayName("«¿quién eres?» dice que lo común va sin IA y lo concreto con el modelo local")
    void quienEresExplicaCuandoUsaLaIa() {
        String r = frecuentes.conversacion("¿quién eres?").orElseThrow().respuesta().respuesta();

        assertThat(r).startsWith("Soy el Copiloto de SICOT")
                .contains("sin inteligencia artificial")
                .contains("con el modelo de IA local")
                .contains("No firmo");
    }

    // ─────────────────────────────────────────────────────────────────────
    // Preguntas sobre el contrato
    // ─────────────────────────────────────────────────────────────────────

    @ParameterizedTest(name = "«{0}»")
    @ValueSource(strings = {"¿Qué porcentaje llevo?", "¿cuál es el porcentaje de avance?", "cuanto llevo?",
            "¿cómo va el avance?"})
    @DisplayName("el avance se calcula con los sub-pasos reales del contrato")
    void elAvanceSeCalculaConLosSubpasosReales(String pregunta) {
        RespuestasFrecuentes.Frecuente f = preguntar(pregunta).orElseThrow();

        assertThat(f.tema()).isEqualTo(RespuestasFrecuentes.Tema.AVANCE);
        assertThat(f.confianza()).isGreaterThanOrEqualTo(RespuestasFrecuentes.UMBRAL);
        assertThat(f.respuesta().respuesta())
                .startsWith("Lleva 4 de 7 sub-pasos completados: 57 % del proceso.")
                .contains("- Paso 3: INSPECCIÓN — Monitoreo y Ejecución — 1 de 3 sub-pasos (en curso)");
        assertThat(f.respuesta().accion().paso()).isEqualTo(3);
    }

    @Test
    @DisplayName("sin documentos, lo dice y nombra los que firma el supervisor y le faltan")
    void sinDocumentosDiceLosQueLeFaltanPorFirmar() {
        String r = preguntar("¿Qué documentos tengo?").orElseThrow().respuesta().respuesta();

        assertThat(r).startsWith("Este contrato todavía no tiene documentos en SICOT.")
                .contains("De los que firma usted, le faltan: Informe de Supervisión (GCCON-F-031) (sub-paso 3.4); "
                        + "Acta de Recibo a Satisfacción de Bienes (GIL-F-010) (sub-paso 4.3).");
    }

    @Test
    @DisplayName("con documentos, los lista con su fecha y no da por pendiente el que ya está firmado")
    void conDocumentosLosListaYDescartaLosFirmados() {
        Instant firma = LocalDate.of(2026, 9, 30).atTime(15, 0).atZone(BOGOTA).toInstant();
        DocumentoResponse informe = documento(34L, "GCCON-F-031", "Informe de Supervisión", TipoDocumento.PDF, firma);
        DocumentoResponse foto = documento(31L, null, null, TipoDocumento.IMAGEN, null);

        RespuestasFrecuentes.Frecuente f = frecuentes.responder("¿dónde están mis documentos?", ETAPAS,
                () -> List.of(informe, foto, foto)).orElseThrow();

        assertThat(f.respuesta().respuesta())
                .startsWith("En Documentos tiene 1 documento y 2 fotos de la entrega.")
                .contains("- Informe de Supervisión (GCCON-F-031) (sub-paso 3.4), firmado el 30/09/2026")
                .contains("le faltan: Acta de Recibo a Satisfacción de Bienes (GIL-F-010) (sub-paso 4.3).")
                .doesNotContain("le faltan: Informe de Supervisión");
        assertThat(f.respuesta().accion().tipo()).isEqualTo(ChatResponse.TipoAccion.MOSTRAR_DOCUMENTOS);
    }

    @Test
    @DisplayName("un documento cargado y sin firmar sale con la fecha en que se cargó (MDL-149)")
    void unDocumentoSinFirmarSaleConSuFechaDeCarga() {
        Instant subida = LocalDate.of(2026, 10, 1).atTime(10, 0).atZone(BOGOTA).toInstant();
        DocumentoResponse cargado = new DocumentoResponse(2L, 1L, 21L, null, null, null, "Acta de Inicio firmada",
                TipoDocumento.PDF, EstadoDocumento.PENDIENTE, 10L, false, null, null, null, null, "Alex", subida, null,
                null, null, null, null);

        String r = frecuentes.responder("¿qué documentos tengo?", ETAPAS, () -> List.of(cargado)).orElseThrow()
                .respuesta().respuesta();

        assertThat(r).contains("- Acta de Inicio firmada (sub-paso 2.1), del 01/10/2026");
    }

    @Test
    @DisplayName("un contrato sin sub-pasos registrados lo dice en vez de dar un porcentaje (MDL-149)")
    void unContratoSinSubpasosLoDice() {
        List<EtapaResponse> sinSubpasos = List.of(
                new EtapaResponse(1L, 1, "INICIO", EstadoEtapa.PENDIENTE, 0, List.of()));

        assertThat(frecuentes.responder("¿qué porcentaje llevo?", sinSubpasos, List::of).orElseThrow()
                .respuesta().respuesta())
                .isEqualTo("Este contrato todavía no tiene sub-pasos registrados en SICOT.");
    }

    @Test
    @DisplayName("el glosario reconoce el plural de un término y deja al modelo uno que no conoce (MDL-149)")
    void elGlosarioReconoceElPlural() {
        assertThat(preguntar("¿qué son los CDPs?")).hasValueSatisfying(f ->
                assertThat(f.respuesta().respuesta()).startsWith("CDP"));
        assertThat(preguntar("¿qué es el zirconio?")).isEmpty();
    }

    private static DocumentoResponse documento(Long subetapaId, String codigo, String nombreFormato, TipoDocumento tipo,
                                               Instant fechaFirma) {
        return new DocumentoResponse(1L, 1L, subetapaId, null, codigo, nombreFormato, "archivo", tipo,
                EstadoDocumento.APROBADO, 10L, false, fechaFirma == null ? null : "f1", fechaFirma, null, null,
                "Alex", fechaFirma, null, null, null, null, null);
    }

    @Test
    @DisplayName("la fecha y la hora salen del reloj de SICOT")
    void laFechaYLaHoraSalenDelReloj() {
        RespuestasFrecuentes.Frecuente f = preguntar("¿qué día es hoy?").orElseThrow();

        assertThat(f.tema()).isEqualTo(RespuestasFrecuentes.Tema.FECHA_Y_HORA);
        assertThat(f.respuesta().respuesta()).startsWith("Son las 9:00").endsWith("del viernes 2 de octubre de 2026.");
        assertThat(preguntar("¿Qué hora es?").orElseThrow().tema()).isEqualTo(RespuestasFrecuentes.Tema.FECHA_Y_HORA);
    }

    @Test
    @DisplayName("«¿cuántos pasos tiene el proceso?» lista los pasos con su estado en este contrato")
    void elProcesoListaLosPasosConSuEstado() {
        String r = preguntar("¿cuántos pasos tiene el proceso?").orElseThrow().respuesta().respuesta();

        assertThat(r).startsWith("El proceso de supervisión en SICOT tiene 4 pasos y 7 sub-pasos.")
                .contains("- Paso 3: INSPECCIÓN — Monitoreo y Ejecución (en curso)")
                .contains("- Paso 4: RECEPCIÓN — Acta de Recibo a Satisfacción (pendiente)");
    }

    @Test
    @DisplayName("«¿cómo registro las fechas de entrega?» explica el sub-paso donde se registran")
    void lasFechasDeEntregaSeExplicanConSuSubpaso() {
        ChatResponse r = preguntar("¿Cómo registro las fechas de entrega?").orElseThrow().respuesta();

        assertThat(r.respuesta()).startsWith("Sub-paso 2.4: Contacto con el contratista y acuerdo de entregas")
                .contains("«Fechas de entrega acordadas»");
        assertThat(r.accion().subpaso()).isEqualTo("2.4");
    }

    @Test
    @DisplayName("«¿qué hago hoy?» es lo que le falta, con la guía del paso")
    void queHagoHoyEsLoQueLeFalta() {
        RespuestasFrecuentes.Frecuente f = preguntar("¿qué hago hoy?").orElseThrow();

        assertThat(f.tema()).isEqualTo(RespuestasFrecuentes.Tema.QUE_HACER);
        assertThat(f.respuesta().respuesta()).startsWith("Está en el paso 3");
    }

    @ParameterizedTest(name = "«{0}» → {1}")
    @CsvSource(delimiter = '|', value = {
            "¿Qué es el RUT?                 | RUT (Registro Único Tributario): Registro de la DIAN",
            "¿qué es el NIT?                 | NIT (Número de Identificación Tributaria): Número con el que",
            "¿Qué significa CDP?             | CDP (certificado de disponibilidad presupuestal): Certificado",
            "que es el rp                    | CRP (Certificado de Registro Presupuestal), o RP: Registro",
            "¿Qué es la huella SHA-256?      | Huella SHA-256: Resumen criptográfico"})
    @DisplayName("«¿qué es…?» se contesta con la definición del glosario")
    void elGlosarioDaLaDefinicion(String pregunta, String inicio) {
        RespuestasFrecuentes.Frecuente f = preguntar(pregunta).orElseThrow();

        assertThat(f.tema()).isEqualTo(RespuestasFrecuentes.Tema.GLOSARIO);
        assertThat(f.respuesta().respuesta()).startsWith(inicio);
    }

    // ─────────────────────────────────────────────────────────────────────
    // Lo que sigue al modelo
    // ─────────────────────────────────────────────────────────────────────

    @ParameterizedTest(name = "«{0}» va al modelo")
    @ValueSource(strings = {
            // Una condición o una cifra: un caso concreto.
            "¿qué porcentaje llevo si el contratista entregó 50 sillas de 60?",
            "¿qué hago si el contratista no entrega a tiempo?",
            "el contratista entregó incompleto, ¿qué hago?",
            // Palabras que la tabla no explica: baja la confianza.
            "¿qué documentos tengo que pedirle al contratista para la recepción?",
            "¿cuál es el avance de la obra del contratista en la bodega?",
            "¿qué hago con un proveedor que no contesta?",
            // Un término que no está en el glosario.
            "¿qué es una licitación?",
            "¿qué riesgos ve en este contrato?"})
    @DisplayName("lo que pide criterio o la tabla no explica sigue al modelo")
    void loQuePideCriterioSigueAlModelo(String pregunta) {
        assertThat(preguntar(pregunta)).isEmpty();
    }

    @Test
    @DisplayName("la confianza es la parte de las palabras con contenido que explica el tema")
    void laConfianzaEsLaParteExplicada() {
        assertThat(RespuestasFrecuentes.confianza(List.of("porcentaje", "llevo"), java.util.Set.of("porcentaje",
                "llevo"))).isEqualTo(1.0);
        assertThat(RespuestasFrecuentes.confianza(List.of("avance", "obra", "contratista", "bodega"),
                java.util.Set.of("avance"))).isEqualTo(0.25);
        assertThat(RespuestasFrecuentes.confianza(List.of("registramos", "entrega"), java.util.Set.of("registr*",
                "entrega"))).isEqualTo(1.0);
    }
}
